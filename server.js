const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, randomInt, createHash, timingSafeEqual, scrypt: scryptCallback } = require('node:crypto');
const { promisify } = require('node:util');
const mysql = require('mysql2/promise');
const scrypt = promisify(scryptCallback);
const PASSWORD_BYTES = 64;

const ROOT = __dirname;

function loadEnv() {
  const file = path.join(ROOT, '.env');
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match && !Object.hasOwn(process.env, match[1])) {
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
}

loadEnv();

const PORT = Number(process.env.PORT || 4173);
const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'campusgo_eval',
  // Needed for local MySQL accounts using caching_sha2_password without TLS.
  // Use only with a trusted local MySQL server; production should use TLS.
  allowPublicKeyRetrieval: true,
  waitForConnections: true,
  connectionLimit: 5,
  decimalNumbers: true,
});

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.ico': 'image/x-icon',
};

function sendJson(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 8192) reject(new Error('Request body is too large'));
    });
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); }
      catch { reject(new Error('Request body must be valid JSON')); }
    });
    req.on('error', reject);
  });
}

const sha256 = (value) => createHash('sha256').update(value).digest('hex');
async function hashSecret(secret) {
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(secret, salt, PASSWORD_BYTES);
  return `scrypt$${salt}$${key.toString('hex')}`;
}
async function verifySecret(secret, stored) {
  const [scheme, salt, expectedHex] = String(stored || '').split('$');
  if (scheme !== 'scrypt' || !salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = await scrypt(secret, salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
function bearerToken(req) {
  const match = String(req.headers.authorization || '').match(/^Bearer\s+([\w-]{30,})$/i);
  return match ? match[1] : '';
}
async function getAuthenticatedUser(req) {
  const token = bearerToken(req);
  if (!token) return null;
  const [rows] = await pool.execute(
    `SELECT u.user_id AS id,u.full_name AS name,u.email,u.role,u.account_status
       FROM user_sessions s JOIN users u ON u.user_id=s.user_id
      WHERE s.token_hash=? AND s.revoked_at IS NULL AND s.expires_at>NOW() AND u.account_status='active' LIMIT 1`,
    [sha256(token)]
  );
  return rows[0] || null;
}
async function issueSession(userId) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  await pool.execute('INSERT INTO user_sessions(user_id,token_hash,expires_at) VALUES(?,?,?)', [userId, sha256(token), expiresAt]);
  return { token, expiresAt: expiresAt.toISOString() };
}
function publicUser(user) {
  return { id: user.id ?? user.user_id, name: user.name ?? user.full_name, email: user.email, role: user.role };
}

async function handleApi(req, res, url) {
  if (url.pathname === '/api/health' && req.method === 'GET') {
    try {
      await pool.query('SELECT 1');
      for (const table of ['students','categories','outlets','outlet_categories','menu_items','campus_places','saved_places','orders','order_items','order_status_history','users','user_sessions','verifications','password_resets','locations','user_addresses','partner_applications','partner_slots','products','cart_items','favorites','privacy_preferences','partner_deliveries','product_order_items','order_privacy','user_orders']) {
        await pool.query(`SELECT 1 FROM ${table} LIMIT 1`);
      }
      return sendJson(res, 200, { ok: true, database: 'connected', schema: 'ready' });
    } catch (error) {
      if (error.code === 'ER_NO_SUCH_TABLE') {
        return sendJson(res, 503, { ok: false, database: 'connected', schema: 'incomplete', message: 'Run database/campusgo.sql in MySQL Workbench.' });
      }
      // Include the driver code and sanitized message so local setup failures are diagnosable.
      // mysql2 connection errors do not include the configured password in these fields.
      return sendJson(res, 503, {
        ok: false,
        database: 'unavailable',
        code: error.code || 'MYSQL_CONNECTION_ERROR',
        message: error.message || 'Check that MySQL is running and the .env connection settings are correct.',
      });
    }
  }

  if (url.pathname === '/api/auth/register' && req.method === 'POST') {
    let data; try { data = await readJson(req); } catch (error) { return sendJson(res, 400, { message: error.message }); }
    const name = String(data.name || '').trim();
    const email = String(data.email || '').trim().toLowerCase();
    const password = String(data.password || '');
    const role = String(data.role || 'student');
    if (name.length < 2 || name.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || !['student','teacher','delivery'].includes(role)) {
      return sendJson(res, 400, { message: 'Enter a valid name and email, choose an account type, and use a password with at least 8 characters.' });
    }
    try {
      const passwordHash = await hashSecret(password);
      const [result] = await pool.execute('INSERT INTO users(full_name,email,password_hash,role) VALUES(?,?,?,?)', [name,email,passwordHash,role]);
      await pool.execute('INSERT INTO privacy_preferences(user_id) VALUES(?)', [result.insertId]);
      const session = await issueSession(result.insertId);
      return sendJson(res, 201, { user: { id: result.insertId,name,email,role }, ...session });
    } catch (error) {
      if (error.code === 'ER_DUP_ENTRY') return sendJson(res, 409, { message: 'An account with this email already exists. Sign in instead.' });
      console.error('Account registration failed:', error.message);
      return sendJson(res, 503, { message: 'Could not create the account. Check the MySQL connection and schema.' });
    }
  }

  if (url.pathname === '/api/auth/login' && req.method === 'POST') {
    let data; try { data = await readJson(req); } catch (error) { return sendJson(res, 400, { message: error.message }); }
    const email = String(data.email || '').trim().toLowerCase();
    const password = String(data.password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password) return sendJson(res, 400, { message: 'Enter your account email and password.' });
    try {
      const [rows] = await pool.execute('SELECT user_id AS id,full_name AS name,email,role,password_hash,account_status FROM users WHERE email=? LIMIT 1', [email]);
      if (!rows.length || rows[0].account_status !== 'active' || !(await verifySecret(password, rows[0].password_hash))) return sendJson(res, 401, { message: 'Email or password is incorrect.' });
      const user = publicUser(rows[0]); const session = await issueSession(rows[0].id);
      return sendJson(res, 200, { user, ...session });
    } catch (error) {
      console.error('Account sign-in failed:', error.message);
      return sendJson(res, 503, { message: 'Could not sign in. Check the MySQL connection and schema.' });
    }
  }

  if (url.pathname === '/api/auth/me' && req.method === 'GET') {
    try {
      const user = await getAuthenticatedUser(req);
      if (!user) return sendJson(res, 401, { message: 'Your session has expired. Sign in again.' });
      return sendJson(res, 200, { user: publicUser(user) });
    } catch (error) { console.error('Session lookup failed:', error.message); return sendJson(res, 503, { message: 'Could not validate this sign-in session.' }); }
  }

  if (url.pathname === '/api/auth/session' && req.method === 'DELETE') {
    const token = bearerToken(req);
    if (token) { try { await pool.execute('UPDATE user_sessions SET revoked_at=NOW() WHERE token_hash=? AND revoked_at IS NULL', [sha256(token)]); } catch (error) { console.warn('Could not revoke session:', error.message); } }
    return sendJson(res, 200, { ok: true });
  }

  if (url.pathname === '/api/password-reset/request' && req.method === 'POST') {
    let data; try { data = await readJson(req); } catch (error) { return sendJson(res, 400, { message: error.message }); }
    const email = String(data.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return sendJson(res, 400, { message: 'Enter a valid account email.' });
    try {
      const [users] = await pool.execute('SELECT user_id FROM users WHERE email=? AND account_status=\'active\' LIMIT 1', [email]);
      let debugCode;
      if (users.length) {
        const code = String(randomInt(0,1000000)).padStart(6,'0'); const salt = randomBytes(16).toString('hex');
        const otpHash = (await scrypt(code,salt,32)).toString('hex');
        await pool.execute('UPDATE password_resets SET used_at=NOW() WHERE user_id=? AND used_at IS NULL', [users[0].user_id]);
        await pool.execute('INSERT INTO password_resets(user_id,otp_salt,otp_hash,expires_at) VALUES(?,?,?,DATE_ADD(NOW(),INTERVAL 10 MINUTE))', [users[0].user_id,salt,otpHash]);
        if (process.env.NODE_ENV !== 'production') debugCode = code; // local evaluation preview; production requires email delivery.
      }
      return sendJson(res, 200, { message: 'If that account exists, a reset code has been issued.', ...(debugCode ? { debugCode } : {}) });
    } catch (error) { console.error('Password reset request failed:', error.message); return sendJson(res, 503, { message: 'Could not create a reset code. Check the database connection.' }); }
  }

  if (url.pathname === '/api/password-reset/verify' && req.method === 'POST') {
    let data; try { data = await readJson(req); } catch (error) { return sendJson(res, 400, { message: error.message }); }
    const email = String(data.email || '').trim().toLowerCase(), code = String(data.code || '');
    if (!/^\d{6}$/.test(code)) return sendJson(res, 400, { message: 'Enter the six-digit reset code.' });
    try {
      const [rows] = await pool.execute(`SELECT pr.reset_id,pr.user_id,pr.otp_salt,pr.otp_hash FROM password_resets pr JOIN users u ON u.user_id=pr.user_id WHERE u.email=? AND pr.used_at IS NULL AND pr.expires_at>NOW() AND pr.attempts<5 ORDER BY pr.reset_id DESC LIMIT 1`, [email]);
      if (!rows.length) return sendJson(res, 400, { message: 'The code expired or is no longer valid. Request a new one.' });
      const actual = await scrypt(code,rows[0].otp_salt,32);
      if (!timingSafeEqual(actual,Buffer.from(rows[0].otp_hash,'hex'))) {
        await pool.execute('UPDATE password_resets SET attempts=attempts+1 WHERE reset_id=?', [rows[0].reset_id]);
        return sendJson(res, 400, { message: 'That reset code is incorrect.' });
      }
      const resetToken = randomBytes(32).toString('base64url');
      await pool.execute('UPDATE password_resets SET reset_token_hash=? WHERE reset_id=?', [sha256(resetToken),rows[0].reset_id]);
      return sendJson(res, 200, { resetToken });
    } catch (error) { console.error('Password reset verification failed:', error.message); return sendJson(res, 503, { message: 'Could not verify the reset code.' }); }
  }

  if (url.pathname === '/api/password-reset/complete' && req.method === 'POST') {
    let data; try { data = await readJson(req); } catch (error) { return sendJson(res, 400, { message: error.message }); }
    const resetToken = String(data.resetToken || ''), password = String(data.password || '');
    if (resetToken.length < 30 || password.length < 8) return sendJson(res, 400, { message: 'Use a valid reset session and a password with at least 8 characters.' });
    try {
      const [rows] = await pool.execute('SELECT reset_id,user_id FROM password_resets WHERE reset_token_hash=? AND used_at IS NULL AND expires_at>NOW() LIMIT 1', [sha256(resetToken)]);
      if (!rows.length) return sendJson(res, 400, { message: 'This password reset session expired. Start again.' });
      const passwordHash = await hashSecret(password);
      await pool.execute('UPDATE users SET password_hash=? WHERE user_id=?', [passwordHash,rows[0].user_id]);
      await pool.execute('UPDATE password_resets SET used_at=NOW(),reset_token_hash=NULL WHERE reset_id=?', [rows[0].reset_id]);
      await pool.execute('UPDATE user_sessions SET revoked_at=NOW() WHERE user_id=? AND revoked_at IS NULL', [rows[0].user_id]);
      return sendJson(res, 200, { ok: true });
    } catch (error) { console.error('Password reset completion failed:', error.message); return sendJson(res, 503, { message: 'Could not update the password.' }); }
  }

  if (url.pathname === '/api/products' && req.method === 'GET') {
    const section = String(url.searchParams.get('section') || '');
    if (!['hostel','womens'].includes(section)) return sendJson(res, 400, { message: 'Choose the hostel or womens product section.' });
    try {
      if (section === 'womens') {
        const user = await getAuthenticatedUser(req);
        if (!user) return sendJson(res, 401, { message: 'Sign in again to access private products.' });
        const [[verification]] = await pool.execute('SELECT gender,verification_status FROM verifications WHERE user_id=?', [user.id]);
        if (!verification || verification.gender !== 'female' || verification.verification_status !== 'verified') return sendJson(res, 403, { message: 'This catalog is available to verified women students.' });
      }
      const [products] = await pool.execute('SELECT product_code AS id,section,category AS cat,name,tags,price,image_path AS img,icon_code AS icon,theme_tone AS tone,is_available AS available FROM products WHERE section=? AND is_available=TRUE ORDER BY product_id', [section]);
      return sendJson(res, 200, { products });
    } catch (error) { console.error('Product catalog read failed:', error.message); return sendJson(res, 503, { message: 'Could not load products from MySQL.' }); }
  }

  if (url.pathname === '/api/profile' && req.method === 'GET') {
    try {
      const user = await getAuthenticatedUser(req);
      if (!user) return sendJson(res, 401, { message: 'Sign in to load your database profile.' });
      const [[verification]] = await pool.execute('SELECT college_id AS collegeId,gender,verification_status AS status,verified_at AS verifiedAt FROM verifications WHERE user_id=?', [user.id]);
      const [addresses] = await pool.execute(`SELECT a.address_id AS id,l.lane,l.name,a.floor,a.room,a.label,a.notes,a.free_period AS freePeriod,a.is_default AS isDefault FROM user_addresses a JOIN locations l ON l.location_id=a.location_id WHERE a.user_id=? ORDER BY a.is_default DESC,a.address_id`, [user.id]);
      const [[privacy]] = await pool.execute('SELECT discreet,hide_history AS hideHistory,silent,trusted_contact AS trustedContact FROM privacy_preferences WHERE user_id=?', [user.id]);
      return sendJson(res, 200, { user,verification:verification || null,addresses,privacy:privacy || { discreet:true,hideHistory:true,silent:false,trustedContact:false } });
    } catch (error) { console.error('Profile read failed:', error.message); return sendJson(res, 503, { message: 'Could not load your profile from MySQL.' }); }
  }

  if (url.pathname === '/api/verification' && req.method === 'POST') {
    let data; try { data = await readJson(req); } catch (error) { return sendJson(res, 400, { message: error.message }); }
    const user = await getAuthenticatedUser(req);
    if (!user) return sendJson(res, 401, { message: 'Sign in again before verifying your college ID.' });
    const collegeId = String(data.collegeId || '').trim(), gender = String(data.gender || '');
    if (!/^[A-Za-z0-9/-]{5,30}$/.test(collegeId) || !['female','male','other','prefer_not_to_say'].includes(gender)) return sendJson(res, 400, { message: 'Enter a valid college ID and gender option.' });
    try {
      // Use mysql2's value-placeholder query protocol here rather than COM_STMT_EXECUTE.
      // Some local MySQL server/driver combinations reject this otherwise valid upsert
      // with ER_WRONG_ARGUMENTS when using execute(); placeholders still escape all values.
      await pool.query(`INSERT INTO verifications(user_id,college_id,gender,id_photo_path,verification_status,verified_at) VALUES(?,?,?,?,'verified',NOW()) ON DUPLICATE KEY UPDATE college_id=VALUES(college_id),gender=VALUES(gender),id_photo_path=VALUES(id_photo_path),verification_status='verified',verified_at=NOW()`, [user.id,collegeId,gender,String(data.idPhotoPath || '').slice(0,255) || null]);
      return sendJson(res, 200, { ok:true,status:'verified' });
    } catch (error) {
      console.error('Student verification save failed:', error.code || '', error.message);
      if (error.code === 'ER_DUP_ENTRY') return sendJson(res, 409, { code:error.code,message:'That college ID is already linked to another account.' });
      const detail = process.env.NODE_ENV === 'production' ? undefined : String(error.message || '').replace(/[\r\n]+/g,' ').slice(0,240);
      return sendJson(res, 503, { code:error.code || 'VERIFICATION_SAVE_FAILED',message:'Could not save your verification to MySQL.',...(detail ? {detail} : {}) });
    }
  }

  if (url.pathname === '/api/addresses' && req.method === 'GET') {
    const user = await getAuthenticatedUser(req);
    if (!user) return sendJson(res, 401, { message: 'Sign in to load saved campus addresses.' });
    try {
      const [addresses] = await pool.execute(`SELECT a.address_id AS id,l.lane,l.name,a.floor,a.room,a.label,a.notes,a.free_period AS freePeriod,a.is_default AS isDefault FROM user_addresses a JOIN locations l ON l.location_id=a.location_id WHERE a.user_id=? ORDER BY a.is_default DESC,a.address_id`, [user.id]);
      return sendJson(res, 200, { addresses });
    } catch (error) { console.error('Address list failed:', error.message); return sendJson(res, 503, { message: 'Could not load saved addresses.' }); }
  }

  if (url.pathname === '/api/addresses' && req.method === 'POST') {
    let data; try { data = await readJson(req); } catch (error) { return sendJson(res, 400, { message: error.message }); }
    const user = await getAuthenticatedUser(req);
    if (!user) return sendJson(res, 401, { message: 'Sign in to save a campus address.' });
    const lane = String(data.lane || ''), name = String(data.name || '').trim(), floor = String(data.floor || '').trim(), room = String(data.room || '').trim();
    const notes = String(data.notes || '').trim(), freePeriod = String(data.freePeriod || '').trim(), label = String(data.label || '').trim();
    if (!['hostel','dayscholar'].includes(lane) || !name || name.length > 120 || !floor || floor.length > 30 || !room || room.length > 30 || notes.length > 255 || freePeriod.length > 40 || label.length > 50) return sendJson(res, 400, { message: 'Check the campus location, floor, room, and optional notes.' });
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.execute('INSERT INTO locations(lane,name) VALUES(?,?) ON DUPLICATE KEY UPDATE is_active=TRUE', [lane,name]);
      const [[locationRow]] = await conn.execute('SELECT location_id FROM locations WHERE lane=? AND name=?', [lane,name]);
      if (data.isDefault !== false) await conn.execute('UPDATE user_addresses SET is_default=FALSE WHERE user_id=?', [user.id]);
      const [[existing]] = await conn.execute('SELECT address_id FROM user_addresses WHERE user_id=? AND location_id=? AND floor=? AND room=? LIMIT 1', [user.id,locationRow.location_id,floor,room]);
      let addressId;
      if (existing) {
        addressId = existing.address_id;
        await conn.execute('UPDATE user_addresses SET label=?,notes=?,free_period=?,is_default=? WHERE address_id=?', [label || null,notes || null,freePeriod || null,data.isDefault !== false,addressId]);
      } else {
        const [result] = await conn.execute('INSERT INTO user_addresses(user_id,location_id,floor,room,label,notes,free_period,is_default) VALUES(?,?,?,?,?,?,?,?)', [user.id,locationRow.location_id,floor,room,label || null,notes || null,freePeriod || null,data.isDefault !== false]);
        addressId = result.insertId;
      }
      await conn.commit();
      return sendJson(res, 201, { ok:true,addressId });
    } catch (error) { await conn.rollback(); console.error('Address save failed:', error.message); return sendJson(res, 503, { message: 'Could not save the campus address.' }); }
    finally { conn.release(); }
  }

  if (url.pathname === '/api/privacy-preferences' && (req.method === 'GET' || req.method === 'PATCH')) {
    const user = await getAuthenticatedUser(req);
    if (!user) return sendJson(res, 401, { message: 'Sign in to sync privacy preferences.' });
    try {
      if (req.method === 'PATCH') {
        let data; try { data = await readJson(req); } catch (error) { return sendJson(res, 400, { message: error.message }); }
        const allowed = ['discreet','hideHistory','silent','trustedContact'];
        if (Object.keys(data).some((key) => !allowed.includes(key) || typeof data[key] !== 'boolean')) return sendJson(res, 400, { message: 'Privacy preferences must be true or false.' });
        await pool.execute('INSERT INTO privacy_preferences(user_id,discreet,hide_history,silent,trusted_contact) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE discreet=VALUES(discreet),hide_history=VALUES(hide_history),silent=VALUES(silent),trusted_contact=VALUES(trusted_contact)', [user.id,data.discreet ?? true,data.hideHistory ?? true,data.silent ?? false,data.trustedContact ?? false]);
      }
      const [[preferences]] = await pool.execute('SELECT discreet,hide_history AS hideHistory,silent,trusted_contact AS trustedContact FROM privacy_preferences WHERE user_id=?', [user.id]);
      return sendJson(res, 200, { preferences:preferences || { discreet:true,hideHistory:true,silent:false,trustedContact:false } });
    } catch (error) { console.error('Privacy preferences request failed:', error.message); return sendJson(res, 503, { message: 'Could not sync privacy preferences.' }); }
  }

  if (url.pathname === '/api/favorites' && (req.method === 'GET' || req.method === 'POST')) {
    const user = await getAuthenticatedUser(req);
    if (!user) return sendJson(res, 401, { message: 'Sign in to save favorites.' });
    try {
      if (req.method === 'GET') {
        const [favorites] = await pool.execute(`SELECT o.outlet_code AS outletCode,p.product_code AS productCode,COALESCE(o.name,p.name) AS name FROM favorites f LEFT JOIN outlets o ON o.outlet_id=f.outlet_id LEFT JOIN products p ON p.product_id=f.product_id WHERE f.user_id=? ORDER BY f.created_at DESC`, [user.id]);
        return sendJson(res, 200, { favorites });
      }
      let data; try { data = await readJson(req); } catch (error) { return sendJson(res, 400, { message: error.message }); }
      const outletCode=String(data.outletCode || ''), productCode=String(data.productCode || '');
      if (Boolean(outletCode) === Boolean(productCode)) return sendJson(res, 400, { message: 'Choose one restaurant or product to favorite.' });
      const column=outletCode?'outlet_id':'product_id', table=outletCode?'outlets':'products', codeColumn=outletCode?'outlet_code':'product_code', code=outletCode||productCode;
      const [[target]] = await pool.execute(`SELECT ${outletCode?'outlet_id':'product_id'} AS id FROM ${table} WHERE ${codeColumn}=? LIMIT 1`, [code]);
      if (!target) return sendJson(res, 404, { message: 'That favorite could not be found.' });
      const [[existing]] = await pool.execute(`SELECT favorite_id FROM favorites WHERE user_id=? AND ${column}=? LIMIT 1`, [user.id,target.id]);
      if (existing) { await pool.execute('DELETE FROM favorites WHERE favorite_id=?', [existing.favorite_id]); return sendJson(res, 200, { saved:false }); }
      await pool.execute(`INSERT INTO favorites(user_id,${column}) VALUES(?,?)`, [user.id,target.id]);
      return sendJson(res, 200, { saved:true });
    } catch (error) { console.error('Favorites request failed:', error.message); return sendJson(res, 503, { message: 'Could not update favorites.' }); }
  }

  if (url.pathname === '/api/cart' && (req.method === 'GET' || req.method === 'DELETE')) {
    const user = await getAuthenticatedUser(req);
    if (!user) return sendJson(res, 401, { message: 'Sign in to sync your cart across devices.' });
    try {
      if (req.method === 'DELETE') { await pool.execute('DELETE FROM cart_items WHERE user_id=?', [user.id]); return sendJson(res, 200, { ok:true,items:[] }); }
      const [items] = await pool.execute(`SELECT ci.quantity AS qty,COALESCE(m.item_code,p.product_code) AS id,COALESCE(m.name,p.name) AS name,COALESCE(m.price,p.price) AS price,COALESCE(o.name,CASE p.section WHEN 'womens' THEN 'Women’s Essentials' ELSE 'Hostel Essentials' END) AS restaurant,COALESCE(m.is_available,p.is_available) AS available FROM cart_items ci LEFT JOIN menu_items m ON m.menu_item_id=ci.menu_item_id LEFT JOIN outlets o ON o.outlet_id=m.outlet_id LEFT JOIN products p ON p.product_id=ci.product_id WHERE ci.user_id=? ORDER BY ci.added_at`, [user.id]);
      return sendJson(res, 200, { items });
    } catch (error) { console.error('Cart read failed:', error.message); return sendJson(res, 503, { message: 'Could not load your saved cart.' }); }
  }

  if (url.pathname === '/api/cart/items' && (req.method === 'POST' || req.method === 'PATCH' || req.method === 'DELETE')) {
    let data; try { data = await readJson(req); } catch (error) { return sendJson(res, 400, { message: error.message }); }
    const user = await getAuthenticatedUser(req);
    if (!user) return sendJson(res, 401, { message: 'Sign in to save cart items.' });
    const code=String(data.itemCode || ''), isProduct=/^[hw]\d+$/i.test(code), isMenu=/^i\d+$/i.test(code);
    if (!isProduct && !isMenu) return sendJson(res, 400, { message: 'That cart item code is invalid.' });
    const quantity=Number(data.quantity ?? 1);
    if (req.method !== 'DELETE' && (!Number.isInteger(quantity) || quantity < 1 || quantity > 50)) return sendJson(res, 400, { message: 'Quantity must be between 1 and 50.' });
    const idColumn=isProduct?'product_id':'menu_item_id', codeTable=isProduct?'products':'menu_items', codeColumn=isProduct?'product_code':'item_code';
    try {
      const [[item]] = await pool.execute(`SELECT ${isProduct?'product_id':'menu_item_id'} AS id,is_available AS available FROM ${codeTable} WHERE ${codeColumn}=? LIMIT 1`, [code]);
      if (!item || !item.available) return sendJson(res, 409, { message: 'That item is currently unavailable.' });
      const [[cartRow]] = await pool.execute(`SELECT cart_item_id,quantity FROM cart_items WHERE user_id=? AND ${idColumn}=? LIMIT 1`, [user.id,item.id]);
      if (req.method === 'DELETE' || (req.method === 'PATCH' && quantity === 0)) {
        if (cartRow) await pool.execute('DELETE FROM cart_items WHERE cart_item_id=?', [cartRow.cart_item_id]);
      } else if (cartRow) {
        const next=req.method==='POST'?Math.min(50,cartRow.quantity+quantity):quantity;
        await pool.execute('UPDATE cart_items SET quantity=? WHERE cart_item_id=?', [next,cartRow.cart_item_id]);
      } else {
        await pool.execute(`INSERT INTO cart_items(user_id,${idColumn},quantity) VALUES(?,?,?)`, [user.id,item.id,quantity]);
      }
      return sendJson(res, 200, { ok:true });
    } catch (error) { console.error('Cart update failed:', error.message); return sendJson(res, 503, { message: 'Could not update the saved cart.' }); }
  }

  if (url.pathname === '/api/partner-applications' && (req.method === 'GET' || req.method === 'POST')) {
    const user = await getAuthenticatedUser(req);
    if (!user) return sendJson(res, 401, { message: 'Sign in to manage a partner application.' });
    if (req.method === 'GET') {
      try { const [applications] = await pool.execute('SELECT application_id AS id,college_id AS collegeId,phone,status,submitted_at AS submittedAt,reviewer_note AS reviewerNote FROM partner_applications WHERE user_id=? ORDER BY submitted_at DESC', [user.id]); return sendJson(res, 200, { applications }); }
      catch (error) { console.error('Partner application read failed:', error.message); return sendJson(res, 503, { message: 'Could not load partner applications.' }); }
    }
    let data; try { data = await readJson(req); } catch (error) { return sendJson(res, 400, { message: error.message }); }
    const collegeId=String(data.collegeId || '').trim(),phone=String(data.phone || '').trim(),photo=String(data.idPhotoPath || '').trim().slice(0,255),slots=[...new Set(Array.isArray(data.slots)?data.slots:[])];
    if (!/^[A-Za-z0-9/-]{5,30}$/.test(collegeId) || !/^[6-9]\d{9}$/.test(phone) || !photo || !slots.length || slots.some((slot)=>!['morning','lunch','afternoon','evening'].includes(slot))) return sendJson(res, 400, { message: 'Add a valid college ID, phone, ID image, and at least one availability slot.' });
    const conn=await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [result]=await conn.execute('INSERT INTO partner_applications(user_id,college_id,phone,id_photo_path) VALUES(?,?,?,?)', [user.id,collegeId,phone,photo]);
      for (const slot of slots) await conn.execute('INSERT INTO partner_slots(application_id,slot) VALUES(?,?)', [result.insertId,slot]);
      await conn.commit();
      return sendJson(res, 201, { ok:true,applicationId:result.insertId,status:'pending' });
    } catch (error) { await conn.rollback(); console.error('Partner application save failed:', error.message); return sendJson(res, error.code==='ER_DUP_ENTRY'?409:503, { message:error.code==='ER_DUP_ENTRY'?'A pending application already exists for this account.':'Could not save the partner application.' }); }
    finally { conn.release(); }
  }

  if (url.pathname === '/api/campus-places' && req.method === 'GET') {
    try {
      const [places] = await pool.execute(
        'SELECT place_code AS id,name,category,x_percent AS x,y_percent AS y FROM campus_places ORDER BY place_id'
      );
      return sendJson(res, 200, { places });
    } catch (error) {
      console.error('Campus place read failed:', error.message);
      return sendJson(res, 503, { message: 'Could not load campus places from MySQL.' });
    }
  }

  if (url.pathname === '/api/restaurants' && req.method === 'GET') {
    try {
      const [rows] = await pool.execute(
        `SELECT o.outlet_code AS id,o.name,o.description AS tags,
                COALESCE((SELECT JSON_ARRAYAGG(c.category_code) FROM outlet_categories oc JOIN categories c ON c.category_id=oc.category_id WHERE oc.outlet_id=o.outlet_id),JSON_ARRAY()) AS cat,o.rating,
                o.estimated_time AS time,o.is_vegetarian AS veg,o.theme_color AS color,o.image_path AS image,
                m.item_code AS itemId,m.name AS itemName,m.price,m.is_available AS available
         FROM outlets o LEFT JOIN menu_items m ON m.outlet_id=o.outlet_id
         WHERE o.is_open=TRUE ORDER BY o.outlet_id,m.menu_item_id`
      );
      const byId = new Map();
      for (const row of rows) {
        if (!byId.has(row.id)) byId.set(row.id, { id: row.id, name: row.name, tags: row.tags,
          cat: typeof row.cat === 'string' ? JSON.parse(row.cat) : row.cat, rating: Number(row.rating), time: row.time,
          veg: Boolean(row.veg), color: row.color, image: row.image, items: [] });
        if (row.itemId) byId.get(row.id).items.push({ id: row.itemId, name: row.itemName, price: Number(row.price), available: Boolean(row.available) });
      }
      return sendJson(res, 200, { restaurants: [...byId.values()] });
    } catch (error) {
      console.error('Restaurant read failed:', error.message);
      return sendJson(res, 503, { message: 'Could not load restaurants from MySQL. Run the database schema and check the server connection.' });
    }
  }

  const restaurantMatch = url.pathname.match(/^\/api\/restaurants\/([A-Za-z0-9_-]{1,30})$/);
  if (restaurantMatch && req.method === 'GET') {
    try {
      const [rows] = await pool.execute(
        `SELECT o.outlet_code AS id,o.name,o.description AS tags,
                COALESCE((SELECT JSON_ARRAYAGG(c.category_code) FROM outlet_categories oc JOIN categories c ON c.category_id=oc.category_id WHERE oc.outlet_id=o.outlet_id),JSON_ARRAY()) AS cat,o.rating,
                o.estimated_time AS time,o.is_vegetarian AS veg,o.theme_color AS color,o.image_path AS image,
                m.item_code AS itemId,m.name AS itemName,m.price,m.is_available AS available
         FROM outlets o LEFT JOIN menu_items m ON m.outlet_id=o.outlet_id WHERE o.outlet_code=? ORDER BY m.menu_item_id`,
        [restaurantMatch[1]]
      );
      if (!rows.length) return sendJson(res, 404, { message: 'Restaurant not found.' });
      const first = rows[0];
      return sendJson(res, 200, { restaurant: { id: first.id, name: first.name, tags: first.tags,
        cat: typeof first.cat === 'string' ? JSON.parse(first.cat) : first.cat, rating: Number(first.rating), time: first.time,
        veg: Boolean(first.veg), color: first.color, image: first.image,
        items: rows.filter((r) => r.itemId).map((r) => ({ id: r.itemId, name: r.itemName, price: Number(r.price), available: Boolean(r.available) })) } });
    } catch (error) {
      console.error('Menu read failed:', error.message);
      return sendJson(res, 503, { message: 'Could not load this menu from MySQL.' });
    }
  }

  if (url.pathname === '/api/orders' && req.method === 'POST') {
    let data;
    try { data = await readJson(req); }
    catch (error) { return sendJson(res, 400, { message: error.message }); }
    const authUser = await getAuthenticatedUser(req);
    if (bearerToken(req) && !authUser) return sendJson(res, 401, { message: 'Your sign-in session expired. Sign in again to place an order.' });
    const email = String(authUser?.email || data.email || '').trim().toLowerCase();
    const fullName = String(authUser?.name || data.name || 'CampusGo Student').trim().slice(0, 120);
    const phone = String(data.phone || '').trim();
    const room = String(data.room || '').trim();
    const instructions = String(data.instructions || '').trim();
    const payment = String(data.payment || '');
    const lines = Array.isArray(data.lines) ? data.lines : [];
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[6-9]\d{9}$/.test(phone) || room.length < 2 || room.length > 120 || instructions.length > 120 || !['upi','cod','wallet'].includes(payment) || !lines.length || lines.length > 50) {
      return sendJson(res, 400, { message: 'Check your email, delivery details, payment method, and cart items.' });
    }
    const cleanLines = [];
    for (const line of lines) {
      const quantity = Number(line.qty);
      if (!/^(?:i|h|w)\d+$/i.test(String(line.id)) || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
        return sendJson(res, 400, { message: 'One or more cart items are invalid.' });
      }
      cleanLines.push({ code: String(line.id), quantity, isProduct: /^[hw]/i.test(String(line.id)) });
    }
    let conn;
    try {
      conn = await pool.getConnection();
      await conn.beginTransaction();
      const [studentResult] = await conn.execute(
        `INSERT INTO students (full_name,email,phone) VALUES (?,?,?)
         ON DUPLICATE KEY UPDATE student_id=LAST_INSERT_ID(student_id),full_name=VALUES(full_name),phone=VALUES(phone)`,
        [fullName, email, phone]
      );
      const studentId = studentResult.insertId;
      const itemRows = [];
      for (const line of cleanLines) {
        const [found] = line.isProduct
          ? await conn.execute(`SELECT p.product_id,p.product_code AS item_code,p.name,p.price,CASE p.section WHEN 'womens' THEN 'Women’s Essentials' ELSE 'Hostel Essentials' END AS outlet_name,p.section FROM products p WHERE p.product_code=? AND p.is_available=TRUE FOR UPDATE`, [line.code])
          : await conn.execute(`SELECT m.menu_item_id,m.item_code,m.name,m.price,o.name AS outlet_name,NULL AS section FROM menu_items m JOIN outlets o ON o.outlet_id=m.outlet_id WHERE m.item_code=? AND m.is_available=TRUE AND o.is_open=TRUE FOR UPDATE`, [line.code]);
        if (!found.length) throw Object.assign(new Error(`The menu item ${line.code} is unavailable. Refresh the menu and try again.`), { statusCode: 409 });
        itemRows.push({ ...found[0], quantity: line.quantity, price: Number(found[0].price), isProduct:line.isProduct });
      }
      const deliveryFee = 15;
      let subtotal = 0;
      let total = deliveryFee;
      const orderCode = 'CG-' + randomBytes(6).toString('hex').toUpperCase();
      const [orderResult] = await conn.execute(
        `INSERT INTO orders (order_code,student_id,delivery_room,phone,instructions,payment_method,subtotal,delivery_fee,total)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [orderCode, studentId, room, phone, instructions || null, payment, subtotal, deliveryFee, total]
      );
      for (const item of itemRows) {
        if (item.isProduct) {
          await conn.execute('INSERT INTO product_order_items(order_id,product_id,product_code,item_name,unit_price,quantity,line_total) VALUES(?,?,?,?,?,?,?)', [orderResult.insertId,item.product_id,item.item_code,item.name,item.price,item.quantity,item.price*item.quantity]);
        } else {
          await conn.execute('CALL sp_add_order_item(?,?,?)', [orderResult.insertId, item.item_code, item.quantity]);
        }
      }
      if (authUser) await conn.execute('INSERT INTO user_orders(order_id,user_id) VALUES(?,?)', [orderResult.insertId,authUser.id]);
      await conn.execute('INSERT INTO partner_deliveries(order_id) VALUES(?)', [orderResult.insertId]);
      const discreet = Boolean(data.discreet) || itemRows.some((item)=>item.section==='womens');
      await conn.execute('INSERT INTO order_privacy(order_id,is_discreet) VALUES(?,?)', [orderResult.insertId,discreet]);
      const [[savedTotals]] = await conn.execute(
        'SELECT subtotal,delivery_fee AS deliveryFee,total FROM orders WHERE order_id=?', [orderResult.insertId]
      );
      subtotal = Number(savedTotals.subtotal);
      total = Number(savedTotals.total);
      await conn.commit();
      return sendJson(res, 201, { order: {
        id: orderCode, placedAt: new Date().toISOString(), userEmail: email,
        lines: itemRows.map((item) => ({ id: item.item_code, name: item.name, price: item.price, qty: item.quantity, restaurant: item.outlet_name })),
        subtotal, deliveryFee, total, room, phone, instructions, payment,
        restaurants: [...new Set(itemRows.map((item) => item.outlet_name))], status: 'placed',
      } });
    } catch (error) {
      if (conn) await conn.rollback();
      console.error('Order save failed:', error.message);
      return sendJson(res, error.statusCode || 503, { message: error.statusCode ? error.message : 'Could not save the order to MySQL. Check the database connection and schema.' });
    } finally { if (conn) conn.release(); }
  }

  if (url.pathname === '/api/orders' && req.method === 'GET') {
    const authUser = await getAuthenticatedUser(req);
    if (bearerToken(req) && !authUser) return sendJson(res, 401, { message: 'Your sign-in session expired. Sign in again to view orders.' });
    const email = String(authUser?.email || url.searchParams.get('email') || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return sendJson(res, 400, { message: 'A valid student email is required.' });
    try {
      const [orders] = await pool.execute(
        `SELECT o.order_code AS id,o.status,UNIX_TIMESTAMP(o.created_at)*1000 AS placedAt,
                s.email AS userEmail,o.delivery_room AS room,o.phone,o.instructions,o.payment_method AS payment,
                o.subtotal,o.delivery_fee AS deliveryFee,o.total
         FROM orders o JOIN students s ON s.student_id=o.student_id WHERE s.email=? ORDER BY o.created_at DESC`, [email]
      );
      for (const order of orders) {
        order.placedAt = Number(order.placedAt);
        [order.lines] = await pool.execute(
          `SELECT COALESCE(mi.item_code,CONCAT('item-',oi.order_item_id)) AS id,oi.item_name AS name,oi.unit_price AS price,oi.quantity AS qty,COALESCE(ot.name,'CampusGo Restaurant') AS restaurant
             FROM order_items oi LEFT JOIN menu_items mi ON mi.menu_item_id=oi.menu_item_id LEFT JOIN outlets ot ON ot.outlet_id=mi.outlet_id
            WHERE oi.order_id=(SELECT order_id FROM orders WHERE order_code=?)
           UNION ALL
           SELECT COALESCE(poi.product_code,CONCAT('product-',poi.product_order_item_id)) AS id,poi.item_name AS name,poi.unit_price AS price,poi.quantity AS qty,COALESCE(CASE p.section WHEN 'womens' THEN 'Women’s Essentials' WHEN 'hostel' THEN 'Hostel Essentials' END,'CampusGo Essentials') AS restaurant
             FROM product_order_items poi LEFT JOIN products p ON p.product_id=poi.product_id
            WHERE poi.order_id=(SELECT order_id FROM orders WHERE order_code=?)`, [order.id,order.id]
        );
        order.restaurants = [...new Set(order.lines.map((line) => line.restaurant).filter(Boolean))];
      }
      return sendJson(res, 200, { orders });
    } catch (error) {
      console.error('Order list failed:', error.message);
      return sendJson(res, 503, { message: 'Could not load orders from MySQL.' });
    }
  }

  if (url.pathname === '/api/order-status' && req.method === 'PATCH') {
    let data;
    try { data = await readJson(req); }
    catch (error) { return sendJson(res, 400, { message: error.message }); }
    const { orderCode, status } = data;
    const allowed = ['placed','accepted','preparing','ready','delivered','cancelled'];
    if (typeof orderCode !== 'string' || !allowed.includes(status)) return sendJson(res, 400, { message: 'Invalid order code or status.' });
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [orders] = await conn.execute('SELECT order_id,status FROM orders WHERE order_code=? FOR UPDATE', [orderCode]);
      if (!orders.length) { await conn.rollback(); return sendJson(res, 404, { message: 'Order not found.' }); }
      const authUser = await getAuthenticatedUser(req);
      if (bearerToken(req) && (!authUser || !(await conn.execute('SELECT 1 FROM user_orders WHERE order_id=? AND user_id=?', [orders[0].order_id,authUser.id]))[0].length)) { await conn.rollback(); return sendJson(res, 403, { message: 'You cannot update this order.' }); }
      await conn.execute('UPDATE orders SET status=? WHERE order_id=?', [status, orders[0].order_id]);
      await conn.commit();
      return sendJson(res, 200, { ok: true, status });
    } catch (error) {
      await conn.rollback();
      console.error('Order status update failed:', error.message);
      return sendJson(res, 503, { message: 'Could not update order status.' });
    } finally { conn.release(); }
  }

  if (url.pathname.startsWith('/api/tracking/')) {
    return sendJson(res, 410, { message: 'Live GPS was dropped. Use the campus route map prototype instead.' });
  }
  return sendJson(res, 404, { message: 'API route not found.' });
}

async function serveStatic(req, res, url) {
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); }
  catch { res.writeHead(400).end('Bad request'); return; }
  if (pathname === '/') pathname = '/home.html';
  const file = path.resolve(ROOT, '.' + pathname);
  if (!file.startsWith(ROOT + path.sep) || file === ROOT || file.split(path.sep).includes('node_modules') || file.split(path.sep).includes('.git') || path.basename(file) === '.env') {
    res.writeHead(403).end('Forbidden'); return;
  }
  fs.readFile(file, (error, content) => {
    if (error) { res.writeHead(error.code === 'ENOENT' ? 404 : 500).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    return await serveStatic(req, res, url);
  } catch (error) {
    console.error('Request failed:', error.message);
    if (!res.headersSent) sendJson(res, 500, { message: 'The server could not complete this request. Check its terminal output.' });
    else res.end();
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`CampusGo is running at http://localhost:${PORT}`);
});

async function shutdown() {
  server.close();
  await pool.end();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

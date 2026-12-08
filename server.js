const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const mysql = require('mysql2/promise');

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
const ACCESS_CODE = process.env.TRACKING_ACCESS_CODE || '';
const pool = mysql.createPool({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'campusgo',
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

function validCoordinate(value, min, max) {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

async function handleApi(req, res, url) {
  if (url.pathname === '/api/health' && req.method === 'GET') {
    try {
      await pool.query('SELECT 1');
      for (const table of ['students','outlets','menu_items','orders','order_items','order_status_history','driver_locations']) {
        await pool.query(`SELECT 1 FROM ${table} LIMIT 1`);
      }
      return sendJson(res, 200, { ok: true, database: 'connected', schema: 'ready', trackingCodeConfigured: Boolean(ACCESS_CODE) });
    } catch (error) {
      if (error.code === 'ER_NO_SUCH_TABLE') {
        return sendJson(res, 503, { ok: false, database: 'connected', schema: 'incomplete', message: 'Run database/live-tracking.sql in MySQL Workbench.' });
      }
      return sendJson(res, 503, { ok: false, database: 'unavailable', message: 'Check that MySQL is running and the .env connection settings are correct.' });
    }
  }

  if (url.pathname === '/api/restaurants' && req.method === 'GET') {
    try {
      const [rows] = await pool.execute(
        `SELECT o.outlet_code AS id,o.name,o.description AS tags,o.categories AS cat,o.rating,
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
        `SELECT o.outlet_code AS id,o.name,o.description AS tags,o.categories AS cat,o.rating,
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
    const email = String(data.email || '').trim().toLowerCase();
    const fullName = String(data.name || 'CampusGo Student').trim().slice(0, 120);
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
      if (!/^i\d+$/.test(String(line.id)) || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
        return sendJson(res, 400, { message: 'One or more cart items are invalid.' });
      }
      cleanLines.push({ code: String(line.id), quantity });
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
        const [found] = await conn.execute(
          `SELECT m.menu_item_id,m.item_code,m.name,m.price,o.name AS outlet_name
           FROM menu_items m JOIN outlets o ON o.outlet_id=m.outlet_id
           WHERE m.item_code=? AND m.is_available=TRUE AND o.is_open=TRUE FOR UPDATE`, [line.code]
        );
        if (!found.length) throw Object.assign(new Error(`The menu item ${line.code} is unavailable. Refresh the menu and try again.`), { statusCode: 409 });
        itemRows.push({ ...found[0], quantity: line.quantity, price: Number(found[0].price) });
      }
      const subtotal = Number(itemRows.reduce((sum, item) => sum + item.price * item.quantity, 0).toFixed(2));
      const deliveryFee = 15;
      const total = Number((subtotal + deliveryFee).toFixed(2));
      const orderCode = 'CG-' + randomBytes(6).toString('hex').toUpperCase();
      const [orderResult] = await conn.execute(
        `INSERT INTO orders (order_code,student_id,delivery_room,phone,instructions,payment_method,subtotal,delivery_fee,total)
         VALUES (?,?,?,?,?,?,?,?,?)`,
        [orderCode, studentId, room, phone, instructions || null, payment, subtotal, deliveryFee, total]
      );
      for (const item of itemRows) {
        await conn.execute(
          'INSERT INTO order_items (order_id,menu_item_id,item_name,unit_price,quantity,line_total) VALUES (?,?,?,?,?,?)',
          [orderResult.insertId, item.menu_item_id, item.name, item.price, item.quantity, Number((item.price * item.quantity).toFixed(2))]
        );
      }
      await conn.execute('INSERT INTO order_status_history (order_id,status,note) VALUES (?,\'placed\',?)', [orderResult.insertId, 'Order submitted by customer']);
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
    const email = String(url.searchParams.get('email') || '').trim().toLowerCase();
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
          `SELECT oi.menu_item_id AS id,oi.item_name AS name,oi.unit_price AS price,oi.quantity AS qty,ot.name AS restaurant
           FROM order_items oi LEFT JOIN menu_items mi ON mi.menu_item_id=oi.menu_item_id
           LEFT JOIN outlets ot ON ot.outlet_id=mi.outlet_id WHERE oi.order_id=(SELECT order_id FROM orders WHERE order_code=?)`, [order.id]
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
      await conn.execute('UPDATE orders SET status=? WHERE order_id=?', [status, orders[0].order_id]);
      await conn.execute('INSERT INTO order_status_history (order_id,status,note) VALUES (?,?,?)', [orders[0].order_id, status, 'Status updated in demo']);
      await conn.commit();
      return sendJson(res, 200, { ok: true, status });
    } catch (error) {
      await conn.rollback();
      console.error('Order status update failed:', error.message);
      return sendJson(res, 503, { message: 'Could not update order status.' });
    } finally { conn.release(); }
  }

  const match = url.pathname.match(/^\/api\/tracking\/([A-Za-z0-9_-]{1,80})$/);
  if (!match || !['GET', 'POST'].includes(req.method)) {
    return sendJson(res, 404, { message: 'API route not found.' });
  }
  if (!ACCESS_CODE || req.headers['x-tracking-code'] !== ACCESS_CODE) {
    return sendJson(res, 401, { message: 'Enter the tracking demo code on this device.' });
  }
  const orderId = match[1];

  if (req.method === 'GET') {
    try {
      const [rows] = await pool.execute(
        `SELECT o.order_code AS orderId,dl.origin_latitude AS originLatitude,dl.origin_longitude AS originLongitude,
                dl.latitude,dl.longitude,dl.accuracy_m AS accuracy,dl.speed_mps AS speed,dl.heading_deg AS heading,
                dl.is_sharing AS isSharing,dl.updated_at AS updatedAt
         FROM orders o LEFT JOIN driver_locations dl ON dl.order_id=o.order_id WHERE o.order_code=?`, [orderId]
      );
      return rows.length
        ? sendJson(res, 200, { location: rows[0] })
        : sendJson(res, 200, { location: null });
    } catch (error) {
      console.error('Location read failed:', error.message);
      return sendJson(res, 503, { message: 'Could not read location from MySQL.' });
    }
  }

  let data;
  try { data = await readJson(req); }
  catch (error) { return sendJson(res, 400, { message: error.message }); }

  const sharing = data.isSharing !== false;
  if (sharing && (!validCoordinate(data.latitude, -90, 90) || !validCoordinate(data.longitude, -180, 180))) {
    return sendJson(res, 400, { message: 'Latitude or longitude is invalid.' });
  }
  if ((data.originLatitude != null || data.originLongitude != null) &&
      (!validCoordinate(data.originLatitude, -90, 90) || !validCoordinate(data.originLongitude, -180, 180))) {
    return sendJson(res, 400, { message: 'The starting GPS coordinates are invalid.' });
  }

  const nullableNumber = (value) => Number.isFinite(value) ? value : null;
  try {
    const [orders] = await pool.execute('SELECT order_id FROM orders WHERE order_code=?', [orderId]);
    if (!orders.length) return sendJson(res, 404, { message: 'Order not found.' });
    await pool.execute(
      `INSERT INTO driver_locations (order_id, origin_latitude, origin_longitude, latitude, longitude, accuracy_m, speed_mps, heading_deg, is_sharing)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         origin_latitude = VALUES(origin_latitude),
         origin_longitude = VALUES(origin_longitude),
         latitude = COALESCE(VALUES(latitude), latitude),
         longitude = COALESCE(VALUES(longitude), longitude),
         accuracy_m = COALESCE(VALUES(accuracy_m), accuracy_m),
         speed_mps = COALESCE(VALUES(speed_mps), speed_mps),
         heading_deg = COALESCE(VALUES(heading_deg), heading_deg),
         is_sharing = VALUES(is_sharing), updated_at = CURRENT_TIMESTAMP(3)`,
      [orders[0].order_id, nullableNumber(data.originLatitude), nullableNumber(data.originLongitude), nullableNumber(data.latitude),
        nullableNumber(data.longitude), nullableNumber(data.accuracy), nullableNumber(data.speed), nullableNumber(data.heading), sharing]
    );
    return sendJson(res, 200, { ok: true });
  } catch (error) {
    console.error('Location write failed:', error.message);
    return sendJson(res, 503, { message: 'Could not save location to MySQL.' });
  }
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
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname.startsWith('/api/')) return handleApi(req, res, url);
  return serveStatic(req, res, url);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`CampusGo is running at http://localhost:${PORT}`);
  console.log('For phone GPS, open the HTTPS tunnel URL on the phone.');
});

async function shutdown() {
  server.close();
  await pool.end();
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

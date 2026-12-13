/* ==========================================================================
   CampusGo — womens-essentials.html page logic
   Access to this page is gated by verified gender (set during college-ID
   verification), NOT guessed from the roll number itself — roll number
   formats vary too much between colleges to be a reliable signal.
   ========================================================================== */

(() => {
  if (!CampusGo.requireStep('home')) return; // must be signed in + onboarded

  const session = CampusGo.getSession();
  document.getElementById('navAvatar').textContent = (session?.name || 'S').trim()[0].toUpperCase();

  const weLocked = document.getElementById('weLocked');
  const weContent = document.getElementById('weContent');
  const onboarding = CampusGo.getOnboarding();

  if (!CampusGo.canAccessWomensEssentials()) {
    // Tailor the message: unverified vs. verified-but-not-eligible
    if (!onboarding.idVerified) {
      document.getElementById('lockedTitle').textContent = 'Verify your college ID first';
      document.getElementById('lockedMsg').textContent =
        'Women\u2019s Essentials unlocks once your college ID is verified.';
    } else {
      document.getElementById('lockedTitle').textContent = 'This is a private space';
      document.getElementById('lockedMsg').textContent =
        'Women\u2019s Essentials is a private ordering space reserved for verified women students.';
    }
    weLocked.style.display = 'flex';
    weContent.style.display = 'none';
    return;
  }

  weLocked.style.display = 'none';
  weContent.style.display = 'flex';

  /* ---------------- Demo product data ---------------- */
  let PRODUCTS = [
    { id: 'w1', name: 'Ultra-Thin Sanitary Pads (Pack of 20)', cat: 'period', price: 145,
      tags: 'Period Care · Regular flow', icon: 'fa-droplet', tone: 'rose' },
    { id: 'w2', name: 'Organic Cotton Tampons (Pack of 16)', cat: 'period', price: 190,
      tags: 'Period Care · Applicator-free', icon: 'fa-spa', tone: 'lilac' },
    { id: 'w3', name: 'Reusable Menstrual Cup', cat: 'period', price: 399,
      tags: 'Period Care · Eco-friendly', icon: 'fa-leaf', tone: 'mint' },
    { id: 'w4', name: 'Menstrual Cramp Relief Patches', cat: 'wellness', price: 120,
      tags: 'Wellness · Heat patch, 4-pack', icon: 'fa-heart-pulse', tone: 'peach' },
    { id: 'w5', name: 'pH-Balanced Intimate Wash', cat: 'hygiene', price: 175,
      tags: 'Hygiene · 150ml', icon: 'fa-pump-soap', tone: 'blue' },
    { id: 'w6', name: 'Flushable Intimate Wipes', cat: 'hygiene', price: 99,
      tags: 'Hygiene · Pack of 30', icon: 'fa-hand-sparkles', tone: 'mint' },
    { id: 'w7', name: 'Personal Safety Alarm Keychain', cat: 'safety', price: 249,
      tags: 'Safety · 130dB siren', icon: 'fa-shield-heart', tone: 'lilac' },
    { id: 'w8', name: 'Calming Herbal Tea (Cramp Relief)', cat: 'wellness', price: 160,
      tags: 'Wellness · 20 sachets', icon: 'fa-mug-hot', tone: 'peach' },
  ];

  const grid = document.getElementById('weGrid');
  const resultCount = document.getElementById('weResultCount');
  let activeCat = 'all';
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g,(ch)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));

  function render() {
    const list = activeCat === 'all' ? PRODUCTS : PRODUCTS.filter((p) => p.cat === activeCat);
    resultCount.textContent = `${list.length} item${list.length === 1 ? '' : 's'}`;
    grid.innerHTML = list.map((p) => `
      <div class="r-card">
        <div class="we-cover we-cover-${escapeHtml(p.tone)}">
          ${p.img ? `<img src="${escapeHtml(p.img)}" alt="${escapeHtml(p.name)}" loading="lazy">` : ''}
          <span class="we-product-icon" role="img" aria-label="Illustration: ${escapeHtml(p.name)}"><i class="fa-solid ${escapeHtml(p.icon)}"></i></span>
        </div>
        <div class="we-body">
          <div class="we-name">${escapeHtml(p.name)}</div>
          <div class="we-tags">${escapeHtml(p.tags)}</div>
          <div class="we-foot">
            <span class="we-price">₹${Number(p.price).toFixed(0)}</span>
            <button class="we-add-btn" data-add="${escapeHtml(p.id)}">Add</button>
          </div>
        </div>
      </div>
    `).join('');
  }

  document.getElementById('weCategoryScroll').addEventListener('click', (e) => {
    const chip = e.target.closest('.category-chip');
    if (!chip) return;
    document.querySelectorAll('#weCategoryScroll .category-chip').forEach((c) => c.classList.remove('is-active'));
    chip.classList.add('is-active');
    activeCat = chip.dataset.cat;
    render();
  });

  grid.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-add]');
    if (!btn) return;
    const product = PRODUCTS.find((p) => p.id === btn.dataset.add);
    CampusGo.addToCart({id:product.id,name:product.name,price:Number(product.price),restaurant:'Women’s Essentials'});
    CampusGo.toast(`Added to cart — will ship as "Personal Care Order"`, 'success');
  });

  render();
  if (session?.token) CampusGo.apiRequest('/api/products?section=womens').then(({products})=>{if(Array.isArray(products)){PRODUCTS=products;render();}}).catch((error)=>CampusGo.toast(error.message || 'Could not sync the private catalog with MySQL.','error',5000));

  /* ---------------- Privacy toggles (persisted per-device) ---------------- */
  const TOGGLE_KEY = 'cg_we_privacy_prefs';
  const defaults = { discreet: true, hideHistory: true, silent: false, trustedContact: false };
  const prefs = CampusGo.getJSON(TOGGLE_KEY, defaults);

  const map = {
    toggleDiscreet: 'discreet',
    toggleHideHistory: 'hideHistory',
    toggleSilent: 'silent',
    toggleTrustedContact: 'trustedContact',
  };

  Object.entries(map).forEach(([elId, key]) => {
    const el = document.getElementById(elId);
    el.checked = Boolean(prefs[key]);
    el.addEventListener('change', () => {
      prefs[key] = el.checked;
      CampusGo.setJSON(TOGGLE_KEY, prefs);
      if (session?.token) CampusGo.apiRequest('/api/privacy-preferences',{method:'PATCH',body:JSON.stringify(prefs)}).catch((error)=>console.info('Privacy preference database sync failed:',error.message));
      CampusGo.toast(el.checked ? 'Preference enabled' : 'Preference disabled', 'info', 1600);
    });
  });
  if (session?.token) CampusGo.apiRequest('/api/privacy-preferences').then(({preferences})=>{
    if (!preferences) return;
    Object.assign(prefs,preferences);CampusGo.setJSON(TOGGLE_KEY,prefs);
    Object.entries(map).forEach(([elId,key])=>{document.getElementById(elId).checked=Boolean(prefs[key]);});
  }).catch((error)=>console.info('Using this device privacy preferences:',error.message));
})();

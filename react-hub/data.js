/* ==========================================================================
   data.js — fake backend (async API) + order-status logic
   Every API function returns a Promise and takes time, like a real fetch(),
   so the React UI has to handle loading and error states properly.
   ========================================================================== */
(function () {
  const CG = (window.CG = window.CG || {});
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  async function api(path, options) {
    let response;
    try {
      const headers = { 'Content-Type': 'application/json', ...(options && options.headers) };
      const session = typeof CampusGo !== 'undefined' ? CampusGo.getSession() : null;
      if (session?.token) headers.Authorization = 'Bearer ' + session.token;
      response = await fetch(path, { ...options, headers });
    } catch (cause) {
      const message = location.protocol === 'file:'
        ? 'Open CampusGo through http://localhost:4173/home.html. Opening the file directly cannot reach the CampusGo API.'
        : 'Cannot reach the CampusGo server. In D:\\SKSK-main, run npm start and open http://localhost:4173/home.html.';
      const error = new Error(message); error.cause = cause; error.code = 'SERVER_UNREACHABLE'; throw error;
    }
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(body.message || 'The server could not complete that request.');
      error.status = response.status; error.code = body.code || 'API_ERROR'; throw error;
    }
    return body;
  }

  const RAW = [
    { id: 'r1', name: 'Bev Cafe', tags: 'Cafe · Snacks · Drinks', cat: ['cafe'], rating: 4.5, time: '18-22 min', veg: true, color: '#0F6E52', image: 'assets/outlets/bev-cafe.jpg',
      items: [{ id: 'i1', name: 'Haldiram Takatak', price: 25 }, { id: 'i2', name: 'Fun Flip Puff', price: 30 }, { id: 'i3', name: 'Mazza', price: 40 }] },
    { id: 'r2', name: 'Speedy Chow', tags: 'Chinese · Fast Food · Veg', cat: ['veg', 'fastfood'], rating: 4.5, time: '20-25 min', veg: true, color: '#D6483B', image: 'assets/outlets/speedy-chow.jpg',
      items: [{ id: 'i4', name: 'Veg Manchurian Dry', price: 189.52 }, { id: 'i5', name: 'Shanghai Veg Spring Roll', price: 133.33 }, { id: 'i6', name: 'Veg Manchurian Fried Rice', price: 284 }] },
    { id: 'r3', name: 'House of Kulcha', tags: 'North Indian · Kulcha', cat: ['veg'], rating: 4.6, time: '12-16 min', veg: true, color: '#8A5A0F', image: 'assets/outlets/house-of-kulcha.jpg',
      items: [{ id: 'i7', name: 'Aloo Kulcha', price: 130 }, { id: 'i8', name: 'Gobhi Matar Kulcha', price: 170 }, { id: 'i9', name: 'Aloo Chur Chur Kulcha', price: 160 }] },
    { id: 'r4', name: 'Golzza', tags: 'Indian Snacks · Chaat', cat: ['veg', 'fastfood'], rating: 4.6, time: '15-20 min', veg: true, color: '#C7841F', image: 'assets/outlets/golzza.jpg',
      items: [{ id: 'i10', name: 'Chaat Platter', price: 149 }, { id: 'i11', name: 'Tikki Chaat', price: 89 }, { id: 'i12', name: 'Palak Patta Chaat', price: 99 }] },
    { id: 'r5', name: 'Blue Tokai', tags: 'Coffee · Sandwiches', cat: ['cafe'], rating: 4.7, time: '18-22 min', veg: true, color: '#1E8E5A', image: 'assets/outlets/blue-tokai.jpg',
      items: [{ id: 'i13', name: 'Latte', price: 99 }, { id: 'i14', name: 'Cascara & Hibiscus', price: 122 }, { id: 'i15', name: 'Tomato Stracciatella Sandwich', price: 370 }] },
    { id: 'r6', name: 'South Circle', tags: 'South Indian · Vegetarian', cat: ['veg'], rating: 4.2, time: '25-30 min', veg: true, color: '#9C2F26', image: 'assets/outlets/south-circle.jpg',
      items: [{ id: 'i16', name: 'Idly with Chutney', price: 75.24 }, { id: 'i17', name: 'Masala Dosa', price: 103.81 }, { id: 'i18', name: 'Mix Veg Uttapam', price: 151.43 }] },
    { id: 'r7', name: 'Basil', tags: 'Cafe · Waffles · Drinks', cat: ['cafe'], rating: 4.5, time: '10-14 min', veg: true, color: '#2E6FBB', image: 'assets/outlets/basil.jpg',
      items: [{ id: 'i19', name: 'Nutella Waffle', price: 120 }, { id: 'i20', name: 'Oreo Milkshake', price: 100 }, { id: 'i21', name: 'Iced Americano', price: 80 }] },
    { id: 'r8', name: 'The Cakerie', tags: 'Cakes · Desserts', cat: ['bakery', 'veg'], rating: 4.1, time: '20-24 min', veg: true, color: '#0B5340', image: 'assets/outlets/the-cakerie.jpg',
      items: [{ id: 'i22', name: 'Biscoff Cake Half Kg', price: 560 }, { id: 'i23', name: 'Chocolate Praline One Kg', price: 1046.67 }, { id: 'i24', name: 'Red Velvet Half Kg', price: 503.81 }] },
    { id: 'r9', name: 'Panjaab 13', tags: 'North Indian · Punjabi', cat: ['veg'], rating: 4.1, time: '20-24 min', veg: true, color: '#0B5340', image: 'assets/outlets/panjaab-13.jpg',
      items: [{ id: 'i25', name: 'Gravy with 2 Butter Naan', price: 132.38 }, { id: 'i26', name: 'Paneer Tikka Makhani', price: 122.86 }, { id: 'i27', name: 'Rajma Masala (200 g)', price: 79 }] },
    { id: 'r10', name: 'Dohful', tags: 'Cookies · Cafe', cat: ['bakery', 'cafe', 'veg'], rating: 4.1, time: '20-24 min', veg: true, color: '#0B5340', image: 'assets/outlets/dohful.jpg',
      items: [{ id: 'i28', name: 'Choco Brownie Cookie', price: 75 }, { id: 'i29', name: 'Cappuccino', price: 100 }, { id: 'i30', name: 'Hot Chocolate', price: 180 }] },
    { id: 'r11', name: 'The Healthy Wave', tags: 'Healthy Food · Salads · Bowls', cat: ['healthy', 'veg'], rating: 4.1, time: '20-24 min', veg: true, color: '#0B5340', image: 'assets/outlets/healthy-wave.jpg',
      items: [{ id: 'i31', name: 'Toasted Paneer Salad', price: 144 }, { id: 'i32', name: 'Rice Bowl', price: 144 }, { id: 'i33', name: 'Aloo Tikki Wrap', price: 99 }] },
    { id: 'r12', name: 'China Box', tags: 'Chinese · Fast Food', cat: ['fastfood'], rating: 4.1, time: '20-24 min', veg: false, color: '#0B5340', image: 'assets/outlets/china-box.jpg',
      items: [{ id: 'i34', name: 'Chicken Fried Rice', price: 130 }, { id: 'i35', name: 'White Sauce Pasta', price: 150 }, { id: 'i36', name: 'Spring Rolls', price: 90 }] },
  ];

  // Items the kitchen has run out of -> drives the "Sold out" state
  const SOLD_OUT = new Set(['i6', 'i12', 'i17', 'i21']);
  const RESTAURANTS = RAW.map((r) => ({ ...r, items: r.items.map((it) => ({ ...it, available: !SOLD_OUT.has(it.id) })) }));

  async function fetchRestaurants() {
    await delay(200);
    return (await api('/api/restaurants')).restaurants;
  }
  async function fetchRestaurant(id) {
    await delay(100);
    return (await api('/api/restaurants/' + encodeURIComponent(id))).restaurant;
  }
  async function placeOrderRequest(values) {
    return (await api('/api/orders', { method: 'POST', body: JSON.stringify(values) })).order;
  }
  async function fetchOrders(email) {
    return (await api('/api/orders?email=' + encodeURIComponent(email))).orders;
  }
  async function fetchProducts(section) { return (await api('/api/products?section=' + encodeURIComponent(section))).products; }
  async function fetchProfile() { return api('/api/profile'); }
  async function fetchCart() { return api('/api/cart'); }
  async function addCartItem(itemCode) { return api('/api/cart/items',{method:'POST',body:JSON.stringify({itemCode,quantity:1})}); }
  async function setCartItem(itemCode,quantity) {
    if (quantity <= 0) return api('/api/cart/items',{method:'DELETE',body:JSON.stringify({itemCode})});
    return api('/api/cart/items',{method:'PATCH',body:JSON.stringify({itemCode,quantity})});
  }
  async function clearCart() { return api('/api/cart',{method:'DELETE'}); }
  async function fetchFavorites() { return (await api('/api/favorites')).favorites; }
  async function toggleFavorite(outletCode) { return api('/api/favorites',{method:'POST',body:JSON.stringify({outletCode})}); }
  async function savePrivacyPreferences(preferences) { return api('/api/privacy-preferences',{method:'PATCH',body:JSON.stringify(preferences)}); }
  async function fetchPartnerApplications() { return (await api('/api/partner-applications')).applications; }
  async function updateOrderStatus(orderCode, status) {
    return (await api('/api/order-status', { method: 'PATCH', body: JSON.stringify({ orderCode, status }) }));
  }

  /* The timeline starts from the database placed_at timestamp and is accelerated for the prototype.
     Advanced statuses written to MySQL take precedence over the demo timeline. */
  const DEMO_SPEED = 12;
  const PREP_MINUTES = 12;
  const TOTAL_MINUTES = 20;
  const STAGES = [
    { key: 'placed',    short: 'Placed',    label: 'Order placed',               at: 0 },
    { key: 'accepted',  short: 'Accepted',  label: 'Accepted by the restaurant', at: 1 },
    { key: 'preparing', short: 'Preparing', label: 'Being prepared',             at: 3 },
    { key: 'ready',     short: 'Ready',     label: 'Ready for pickup',           at: 12 },
    { key: 'on_the_way',short: 'On the way',label: 'On the way',                 at: 13 },
    { key: 'delivered', short: 'Delivered', label: 'Delivered',                  at: 20 },
  ];
  function getOrderProgress(order, now) {
    if (order.status === 'cancelled') {
      return { stageIndex: -1, stage: { key: 'cancelled', short: 'Cancelled', label: 'Order cancelled' }, delivered: false, cancelled: true, deliveryProgress: 0, minutesLeft: 0, secondsLeft: 0 };
    }
    const simMin = Math.max(0, ((now - order.placedAt) / 60000) * DEMO_SPEED);
    let stageIndex = 0;
    STAGES.forEach((s, i) => { if (simMin >= s.at) stageIndex = i; });
    // Use an explicitly stored database status when it has advanced beyond the initial value;
    // otherwise keep the accelerated demo timeline for a self-contained prototype.
    const storedStage = STAGES.findIndex((s) => s.key === order.status);
    if (order.status && order.status !== 'placed' && storedStage >= 0) stageIndex = storedStage;
    // delivery leg: partner pickup at minute 12 and arrival at minute 20 -> 0..1
    const delivered = stageIndex === STAGES.length - 1;
    const deliveryProgress = delivered ? 1 : Math.min(1, Math.max(0, (simMin - PREP_MINUTES) / (TOTAL_MINUTES - PREP_MINUTES)));
    return {
      stageIndex, stage: STAGES[stageIndex], delivered,
      deliveryProgress, minutesLeft: Math.max(0, Math.ceil(TOTAL_MINUTES - simMin)),
      secondsLeft: delivered ? 0 : Math.max(0, Math.ceil((TOTAL_MINUTES - simMin) * 60 / DEMO_SPEED)),
    };
  }

  const PAYMENT_METHODS = [['upi', 'UPI'], ['cod', 'Cash on delivery'], ['wallet', 'CampusGo wallet']];

  CG.api = { fetchRestaurants, fetchRestaurant, placeOrderRequest, fetchOrders, updateOrderStatus, fetchProducts, fetchProfile, fetchCart, addCartItem, setCartItem, clearCart, fetchFavorites, toggleFavorite, savePrivacyPreferences, fetchPartnerApplications };
  CG.orders = { STAGES, PREP_MINUTES, DEMO_SPEED, getOrderProgress };
  CG.PAYMENT_METHODS = PAYMENT_METHODS;
})();

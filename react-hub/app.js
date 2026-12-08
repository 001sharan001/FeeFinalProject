/* ==========================================================================
   app.js — the PAGES (restaurants, restaurant menu, my orders, order tracking)
   and the app entry point that mounts React into <div id="root">.
   ========================================================================== */
(function () {
  const CG = (window.CG = window.CG || {});
  const html = htm.bind(React.createElement);
  const { useState, useMemo, useEffect, useRef, Fragment } = React;
  const S = CG.state;
  const { FormField, LoadingBlock, ErrorBlock, QtyControl, RestaurantCard, Navbar, CartFab, CartDrawer, OrderStepper, DeliveryMap, PartnerCard } = CG.ui;

  const CATEGORIES = [
    ['all', 'fa-border-all', 'All'], ['veg', 'fa-leaf', 'Veg'], ['nonveg', 'fa-drumstick-bite', 'Non-Veg'],
    ['cafe', 'fa-mug-saucer', 'Cafe'], ['bakery', 'fa-bread-slice', 'Bakery'],
    ['healthy', 'fa-carrot', 'Healthy'], ['fastfood', 'fa-burger', 'Fast Food'],
  ];

  function useDriverLocation(orderId) {
    const [feed, setFeed] = useState({ location: null, error: '', checked: false });
    useEffect(() => {
      let active = true;
      let pending = false;
      const refresh = async () => {
        const code = localStorage.getItem('cg_tracking_code');
        if (!code) {
          if (active) setFeed({ location: null, error: '', checked: true });
          return;
        }
        if (pending) return;
        pending = true;
        try {
          const response = await fetch('/api/tracking/' + encodeURIComponent(orderId), {
            cache: 'no-store', headers: { 'X-Tracking-Code': code },
          });
          const payload = await response.json();
          if (!response.ok) throw new Error(payload.message || 'Could not read driver location.');
          if (active) setFeed({ location: payload.location, error: '', checked: true });
        } catch (error) {
          if (active) setFeed({ location: null, error: error.message || 'Tracking server is unavailable.', checked: true });
        } finally { pending = false; }
      };
      refresh();
      const timer = window.setInterval(refresh, 3000);
      return () => { active = false; window.clearInterval(timer); };
    }, [orderId]);
    return feed;
  }

  function straightLineMeters(lat1, lon1, lat2, lon2) {
    const rad = (degrees) => degrees * Math.PI / 180;
    const dLat = rad(lat2 - lat1);
    const dLon = rad(lon2 - lon1);
    const rawA = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
    const a = Math.max(0, Math.min(1, rawA));
    return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function GpsCoordinateMap({ gps }) {
    const originLat = Number(gps.originLatitude);
    const originLon = Number(gps.originLongitude);
    const currentLat = Number(gps.latitude);
    const currentLon = Number(gps.longitude);
    const north = (currentLat - originLat) * 111320;
    const east = (currentLon - originLon) * 111320 * Math.cos(originLat * Math.PI / 180);
    const distance = straightLineMeters(originLat, originLon, currentLat, currentLon);
    const scale = 205 / Math.max(200, Math.ceil(distance * 1.25 / 50) * 50);
    const x = Math.max(72, Math.min(628, 350 + east * scale));
    const y = Math.max(62, Math.min(438, 250 - north * scale));
    const ringStep = Math.max(50, Math.ceil(distance / 2 / 50) * 50);
    const textStyle = { fontFamily: 'Inter, sans-serif', fontWeight: 700, textAnchor: 'middle' };
    return html`
      <div className="map-box">
        <svg viewBox="0 0 700 500" aria-label="Driver GPS position relative to the starting point">
          <rect width="700" height="500" fill="#EAF2EC" />
          <path d="M0 125 H700 M0 250 H700 M0 375 H700 M175 0 V500 M350 0 V500 M525 0 V500" stroke="#d5e2d8" strokeWidth="1" />
          <circle cx="350" cy="250" r=${ringStep * scale} fill="none" stroke="#b8cbbd" strokeDasharray="5 6" />
          <circle cx="350" cy="250" r=${ringStep * 2 * scale} fill="none" stroke="#b8cbbd" strokeDasharray="5 6" />
          <text x="350" y="${250 - ringStep * scale - 7}" fontSize="10" fill="#66766d" ...${textStyle}>${ringStep} m</text>
          <text x="350" y="${250 - ringStep * 2 * scale - 7}" fontSize="10" fill="#66766d" ...${textStyle}>${ringStep * 2} m</text>
          <line x1="350" y1="250" x2=${x} y2=${y} stroke="#248f70" strokeWidth="4" strokeLinecap="round" />
          <circle cx="350" cy="250" r="10" fill="#e85d75" stroke="#fff" strokeWidth="3" />
          <text x="350" y="278" fontSize="11" fill="#8d3143" ...${textStyle}>START</text>
          <circle cx=${x} cy=${y} r="17" fill="#159a73" opacity="0.18" />
          <circle cx=${x} cy=${y} r="10" fill="#159a73" stroke="#fff" strokeWidth="3" />
          <path d="M628 76 L638 98 L628 93 L618 98 Z" fill="#263d33" />
          <text x="628" y="68" fontSize="12" fill="#263d33" ...${textStyle}>N</text>
          <rect x="18" y="18" width="196" height="32" rx="16" fill="#ffffff" opacity="0.9" />
          <text x="116" y="39" fontSize="12" fill="#263d33" ...${textStyle}>${Math.round(distance)} m from start</text>
        </svg>
        <div className="map-legend">
          <span><i className="dot" style=${{ background: '#E85D75' }}></i>Start</span>
          <span><i className="dot" style=${{ background: '#159A73' }}></i>Driver GPS</span>
          <span>North is up · illustrative grid</span>
        </div>
      </div>`;
  }

  function RestaurantsPage() {
    const { user } = S.useAuth();
    // LOCAL state: UI-only concerns of this page
    const [category, setCategory] = useState('all');
    const [search, setSearch] = useState('');
    const [budget, setBudget] = useState('0');
    const [simulateFailure, setSimulateFailure] = useState(false);

    // ASYNC state: data / loading / error from one hook
    const { data: restaurants, loading, error, reload } =
      S.useAsync(() => CG.api.fetchRestaurants({ simulateFailure }), [simulateFailure]);

    // DERIVED state: computed during render, never stored
    const visible = useMemo(() => {
      const q = search.trim().toLowerCase();
      const max = Number(budget);
      return (restaurants || []).filter((r) =>
        (category === 'all' || r.cat.includes(category)) &&
        (!max || r.items.some((i) => i.available && i.price <= max)) &&
        (!q || r.name.toLowerCase().includes(q) || r.tags.toLowerCase().includes(q) || r.items.some((i) => i.name.toLowerCase().includes(q))));
    }, [restaurants, category, search, budget]);

    return html`
      <${Fragment}>
        <section className="welcome-band">
          <div style=${{ position: 'relative', zIndex: 1 }}>
            <p className="eyebrow" style=${{ color: 'var(--accent)', marginBottom: 4 }}>Order from campus restaurants</p>
            <h1 style=${{ fontSize: '1.7rem' }}>Hi ${(user.name || 'Student').split(' ')[0]}, what are you craving?</h1>
          </div>
        </section>

        <label className="dev-strip">
          <input type="checkbox" checked=${simulateFailure} onChange=${(e) => setSimulateFailure(e.target.checked)} />
          Simulate network failure (demo of the error state)
        </label>

        <div className="category-scroll">
          ${CATEGORIES.map(([key, icon, label]) => html`
            <button key=${key} className=${'category-chip' + (category === key ? ' is-active' : '')} onClick=${() => setCategory(key)}>
              <i className=${'fa-solid ' + icon}></i>${label}
            </button>`)}
        </div>

        <div className="filter-row">
          <div className="search-row" style=${{ flex: 1, minWidth: 220 }}>
            <i className="fa-solid fa-magnifying-glass"></i>
            <input className="input" placeholder="Search restaurants, dishes, cuisines…" value=${search} onChange=${(e) => setSearch(e.target.value)} />
          </div>
          <${FormField} as="select" label="Budget" name="budget" value=${budget} onChange=${(e) => setBudget(e.target.value)}>
            <option value="0">Any price</option>
            <option value="60">Items under ₹60</option>
            <option value="100">Items under ₹100</option>
            <option value="150">Items under ₹150</option>
          <//>
        </div>

        ${loading && html`<${LoadingBlock} label="Loading restaurants…" />`}
        ${error && html`<${ErrorBlock} message=${error} onRetry=${reload} />`}
        ${!loading && !error && (visible.length === 0
          ? html`<div className="empty-state"><i className="fa-solid fa-utensils"></i><p>No restaurants match your filters.</p></div>`
          : html`<div className="grid-restaurants">${visible.map((r) => html`<${RestaurantCard} key=${r.id} restaurant=${r} />`)}</div>`)}
      <//>`;
  }

  function RestaurantPage({ id }) {
    const { data: r, loading, error, reload } = S.useAsync(() => CG.api.fetchRestaurant(id), [id]);
    const [maxPrice, setMaxPrice] = useState('0');
    const [hideSoldOut, setHideSoldOut] = useState(false);
    const back = html`<a href="#/restaurants" className="back-link"><i className="fa-solid fa-arrow-left"></i> All restaurants</a>`;

    if (loading) return html`<${LoadingBlock} label="Loading menu…" />`;
    if (error) return html`<${Fragment}>${back}<${ErrorBlock} message=${error} onRetry=${reload} /><//>`;

    const max = Number(maxPrice);
    const items = r.items.filter((i) => (!max || i.price <= max) && (!hideSoldOut || i.available));

    return html`
      <${Fragment}>
        ${back}
        <section className="welcome-band" style=${{ background: `linear-gradient(135deg, ${r.color}, ${r.color}cc)` }}>
          <div style=${{ position: 'relative', zIndex: 1 }}>
            <h1 style=${{ fontSize: '1.7rem' }}>${r.name}</h1>
            <p style=${{ opacity: 0.9, marginTop: 4 }}>${r.tags}</p>
            <p style=${{ marginTop: 10, fontSize: '0.88rem' }}>
              <i className="fa-solid fa-star"></i> ${r.rating} · <i className="fa-regular fa-clock"></i> ${r.time} · ${r.veg ? 'Pure veg' : 'Veg & non-veg'}
            </p>
          </div>
        </section>

        <div className="filter-row">
          <${FormField} as="select" label="Price" name="maxPrice" value=${maxPrice} onChange=${(e) => setMaxPrice(e.target.value)}>
            <option value="0">Any price</option>
            <option value="60">Under ₹60</option>
            <option value="100">Under ₹100</option>
            <option value="150">Under ₹150</option>
          <//>
          <label className="dev-strip" style=${{ marginBottom: 22 }}>
            <input type="checkbox" checked=${hideSoldOut} onChange=${(e) => setHideSoldOut(e.target.checked)} /> Hide sold-out items
          </label>
        </div>

        ${items.length === 0
          ? html`<div className="empty-state"><i className="fa-solid fa-utensils"></i><p>No items match these filters.</p></div>`
          : html`<div className="card" style=${{ padding: '6px 20px' }}>
              ${items.map((it) => html`
                <div className="menu-item-row" key=${it.id}>
                  <div className="menu-item-info">
                    <strong style=${{ opacity: it.available ? 1 : 0.55 }}>${it.name}${!it.available && html`<span className="sold-out-tag">Sold out</span>`}</strong>
                    <span>₹${it.price}</span>
                  </div>
                  <${QtyControl} item=${it} restaurant=${r.name} />
                </div>`)}
            </div>`}
      <//>`;
  }

  function OrdersPage() {
    const { user } = S.useAuth();
    const { data: orders = [], loading, error, reload } = S.useAsync(() => CG.api.fetchOrders(user.email), [user.email]);
    const now = S.useNow(1000);

    return html`
      <${Fragment}>
        <h1 style=${{ fontSize: '1.5rem' }}>My orders</h1>
        ${loading && html`<${LoadingBlock} label="Loading your orders from MySQL…" />`}
        ${error && html`<${ErrorBlock} message=${error} onRetry=${reload} />`}
        ${!loading && !error && orders.length === 0
          ? html`<div className="empty-state"><i className="fa-solid fa-receipt"></i>
              <p style=${{ marginBottom: 14 }}>You haven't placed any orders yet.</p>
              <a href="#/restaurants" className="btn btn-primary btn-sm">Browse restaurants</a></div>`
          : !loading && !error && html`<div>${orders.map((o) => {
              const p = CG.orders.getOrderProgress(o, now);
              return html`
                <a key=${o.id} href=${'#/order/' + o.id} className="card order-row">
                  <div>
                    <strong style=${{ fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}>#${o.id}</strong>
                    <div className="muted" style=${{ fontSize: '0.82rem', marginTop: 4 }}>
                      ${o.restaurants.join(', ')} · ${o.lines.reduce((n, l) => n + l.qty, 0)} items · ₹${o.total}
                    </div>
                    <div className="muted" style=${{ fontSize: '0.74rem', marginTop: 2 }}>${new Date(o.placedAt).toLocaleString()}</div>
                  </div>
                  <span className=${'status-chip' + (p.delivered ? ' is-done' : '')}>
                    <i className=${'fa-solid ' + (p.delivered ? 'fa-check' : 'fa-clock')}></i> ${p.stage.label}
                  </span>
                </a>`;
            })}</div>`}
      <//>`;
  }

  /* ORDER TRACKING: stages still use the demo order clock; when available, driver GPS moves the route marker. */
  function OrderTracking({ order }) {
    const { showToast } = S.useToast();
    const fastForward = S.useOrdersStore((s) => s.fastForward);
    const now = S.useNow(1000);                               // re-render every second -> live countdown
    const p = CG.orders.getOrderProgress(order, now);
    const T = CG.orders;
    const gpsFeed = useDriverLocation(order.id);
    const [trackingCode, setTrackingCode] = useState(() => localStorage.getItem('cg_tracking_code') || '');
    const gps = gpsFeed.location;
    const gpsAge = gps?.updatedAt ? now - new Date(gps.updatedAt).getTime() : Infinity;
    const gpsIsFresh = Boolean(gps?.isSharing && gpsAge < 30000);
    const gpsHasCoordinates = Boolean(gps && gps.latitude != null && gps.longitude != null &&
      Number.isFinite(Number(gps.latitude)) && Number.isFinite(Number(gps.longitude)));
    const hasGpsPoints = Boolean(gpsHasCoordinates && gps.originLatitude != null && gps.originLongitude != null &&
      Number.isFinite(Number(gps.originLatitude)) && Number.isFinite(Number(gps.originLongitude)));
    const gpsDistanceFromStart = hasGpsPoints
      ? straightLineMeters(Number(gps.originLatitude), Number(gps.originLongitude), Number(gps.latitude), Number(gps.longitude))
      : null;
    const gpsProgress = gpsDistanceFromStart == null ? null : Math.max(0, Math.min(1, gpsDistanceFromStart / T.TOTAL_DISTANCE_M));
    const payLabel = (CG.PAYMENT_METHODS.find(([v]) => v === order.payment) || [])[1] || order.payment;
    const distanceLeft = gpsDistanceFromStart == null
      ? Math.round(T.TOTAL_DISTANCE_M * (1 - p.deliveryProgress))
      : Math.max(0, Math.round(T.TOTAL_DISTANCE_M - gpsDistanceFromStart));
    const onRoute = p.stageIndex >= 3;                        // partner has picked the order up
    const etaText = p.delivered ? 'Arrived' : (onRoute && p.minutesLeft <= 1 ? 'Arriving now' : p.minutesLeft + ' min away');

    // EFFECT: one-time notification when the order flips to "delivered" while this page is open
    const wasDelivered = useRef(p.delivered);
    useEffect(() => {
      if (p.delivered && !wasDelivered.current) showToast('Your order has arrived at ' + order.room + '!', 'success');
      wasDelivered.current = p.delivered;
    }, [p.delivered]);

    const box = { background: 'var(--bg-sunken)', borderRadius: 'var(--r-md)', padding: 14, textAlign: 'center' };
    const big = { fontFamily: 'var(--font-mono)', fontSize: '1.45rem', fontWeight: 700 };

    return html`
      <${Fragment}>
        <a href="#/orders" className="back-link"><i className="fa-solid fa-arrow-left"></i> My orders</a>
        <div style=${{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h1 style=${{ fontSize: '1.5rem' }}>${p.delivered ? 'Order delivered' : 'Your order is on its way'}</h1>
            <span className="muted" style=${{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }}>Order #${order.id} · ${new Date(order.placedAt).toLocaleTimeString()}</span>
          </div>
          <span className=${'status-chip' + (p.delivered ? ' is-done' : '')}>${p.stage.label}</span>
        </div>

        <div className="card" style=${{ padding: '26px 20px 8px' }}><${OrderStepper} progress=${p} /></div>

        <div className="order-grid">
          <div className="card map-card">
            <div className="map-card-head">
              <strong><i className="fa-solid fa-route" style=${{ color: 'var(--primary)', marginRight: 6 }}></i>${gpsProgress != null ? 'Driver GPS · local view' : 'Campus route preview'}</strong>
              <span className="eta-pill"><i className=${'fa-solid ' + (gpsIsFresh ? 'fa-satellite-dish' : 'fa-clock')}></i> ${gpsIsFresh ? 'GPS live · demo ETA ' + etaText : etaText}</span>
            </div>
            ${gpsProgress != null
              ? html`<${GpsCoordinateMap} gps=${gps} />`
              : html`<${DeliveryMap} progress=${mapProgress} delivered=${p.delivered} />`}
            <div style=${{ padding: '10px 20px 0', fontSize: '0.78rem' }}>
              ${gps
                ? html`<div>
                    <strong>${gpsIsFresh ? 'Driver GPS connected' : gps.isSharing ? 'GPS signal is stale' : 'Driver stopped sharing'}</strong>
                    <span className="muted"> · ${gpsHasCoordinates ? Number(gps.latitude).toFixed(6) + ', ' + Number(gps.longitude).toFixed(6) : 'No GPS fix yet'}${gps.accuracy == null ? '' : ' · accuracy ±' + Math.round(Number(gps.accuracy)) + ' m'}</span>
                    ${gpsProgress != null && html`<div className="muted" style=${{ marginTop: 3 }}>This plots GPS direction and distance from the sharing start; the grid does not show campus roads.</div>`}
                  </div>`
                : html`<span className="muted">${gpsFeed.error || (gpsFeed.checked ? 'Enter the demo code below to connect driver GPS.' : 'Checking driver GPS…')}</span>`}
              <div style=${{ display: 'flex', alignItems: 'end', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                <div style=${{ flex: '1 1 190px' }}>
                  <${FormField} label="GPS demo code" name="gpsCode" type="password" placeholder="Code shared by driver" value=${trackingCode} onChange=${(event) => setTrackingCode(event.target.value)} />
                </div>
                <button className="btn btn-ghost btn-sm" onClick=${() => {
                  const code = trackingCode.trim();
                  if (!code) { showToast('Enter the same demo code on both devices.', 'info'); return; }
                  localStorage.setItem('cg_tracking_code', code);
                  showToast('Connecting to driver GPS…', 'success');
                }}>Connect GPS</button>
                <a className="btn btn-ghost btn-sm" href=${'gps-tracking.html?order=' + encodeURIComponent(order.id)}>GPS details</a>
              </div>
            </div>
            <div className="map-card-foot">
              <span className="muted">
                ${!onRoute ? 'Illustrative route and ETA. Open live GPS to view updates from the driver’s phone.'
                  : p.delivered ? 'Demo delivery stage reached. Open live GPS for the driver’s latest coordinates.' : 'Illustrative route preview. Open live GPS for the driver’s latest coordinates.'}
              </span>
              <div style=${{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <a className="btn btn-ghost btn-sm" href=${'gps-tracking.html?order=' + encodeURIComponent(order.id)}>
                  <i className="fa-solid fa-location-crosshairs"></i> Open live GPS
                </a>
                <button className="btn btn-accent btn-sm" onClick=${() => { fastForward(order.id, T.PREP_MINUTES); showToast('Demo: order is ready, watch the delivery!', 'info'); }}>
                  <i className="fa-solid fa-forward"></i> Preview approach
                </button>
              </div>
            </div>
          </div>

          <div style=${{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div className="card" style=${{ padding: 20, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div style=${box}><div style=${{ ...big, color: 'var(--primary)' }}>${p.delivered ? 0 : p.minutesLeft} min</div><div className="muted" style=${{ fontSize: '0.7rem' }}>Demo ETA</div></div>
              <div style=${box}><div style=${big}>${gpsDistanceFromStart != null ? distanceLeft : p.delivered ? 0 : distanceLeft} m</div><div className="muted" style=${{ fontSize: '0.7rem' }}>${gpsDistanceFromStart != null ? 'Sample route left' : 'Demo distance'}</div></div>
            </div>

            ${onRoute
              ? html`<${PartnerCard} />`
              : html`<div className="card" style=${{ padding: 18, fontSize: '0.85rem' }}>
                  <i className="fa-solid fa-user-clock" style=${{ color: 'var(--primary)', marginRight: 8 }}></i>
                  A student partner is assigned when your order is ready. Est. prep time: <strong>${T.PREP_MINUTES} min</strong>.
                </div>`}

            <div className="card" style=${{ padding: '18px 20px' }}>
              <h3 style=${{ fontSize: '0.95rem', marginBottom: 8 }}>Order summary</h3>
              ${order.lines.map((l) => html`<div className="cart-summary-row" key=${l.id} style=${{ padding: '4px 0' }}><span>${l.name} × ${l.qty}</span><span>₹${l.price * l.qty}</span></div>`)}
              <div className="cart-summary-row" style=${{ padding: '4px 0' }}><span>Delivery fee</span><span>₹${order.deliveryFee}</span></div>
              <div className="cart-summary-row total" style=${{ padding: '8px 0 0' }}><span>Total</span><span>₹${order.total}</span></div>
              <hr style=${{ border: 0, borderTop: '1px dashed var(--border)', margin: '12px 0' }} />
              <div style=${{ fontSize: '0.82rem', display: 'grid', gap: 4 }}>
                <span><i className="fa-solid fa-location-dot"></i> ${order.room}</span>
                <span><i className="fa-solid fa-phone"></i> ${order.phone}</span>
                <span><i className="fa-solid fa-wallet"></i> ${payLabel}</span>
                ${order.instructions && html`<span><i className="fa-solid fa-note-sticky"></i> ${order.instructions}</span>`}
              </div>
            </div>
          </div>
        </div>
      <//>`;
  }

  // Route #/order/:id
  function OrderPage({ id }) {
    const { user } = S.useAuth();
    const { data: orders = [], loading, error, reload } = S.useAsync(() => CG.api.fetchOrders(user.email), [user.email]);
    const order = orders.find((o) => o.id === id);
    if (loading) return html`<${LoadingBlock} label="Loading order from MySQL…" />`;
    if (error) return html`<${ErrorBlock} message=${error} onRetry=${reload} />`;
    if (!order) {
      return html`<div className="empty-state"><i className="fa-solid fa-circle-question"></i>
        <p style=${{ marginBottom: 14 }}>We couldn't find that order.</p>
        <a href="#/orders" className="btn btn-primary btn-sm">Back to my orders</a></div>`;
    }
    return html`<${OrderTracking} order=${order} />`;
  }

  // Route #/track -> tracks your most recent order. With no orders, offers a one-click demo order.
  function TrackLatestPage() {
    const { user } = S.useAuth();
    const { showToast } = S.useToast();
    const { data: orders = [], loading, error, reload } = S.useAsync(() => CG.api.fetchOrders(user.email), [user.email]);
    const latest = orders[0]; // newest first from MySQL

    if (loading) return html`<${LoadingBlock} label="Loading your latest order…" />`;
    if (error) return html`<${ErrorBlock} message=${error} onRetry=${reload} />`;

    if (latest) return html`<${OrderTracking} order=${latest} />`;

    const createDemoOrder = async () => {
      const lines = [
        { id: 'i4', name: 'Veg Manchurian Dry', price: 189.52, qty: 1, restaurant: 'Speedy Chow' },
        { id: 'i13', name: 'Latte', price: 99, qty: 1, restaurant: 'Blue Tokai' },
      ];
      try {
        const order = await CG.api.placeOrderRequest({ email: user.email, name: user.name, room: 'Block C · Room 214', phone: '9876543210', instructions: '', payment: 'upi', lines });
        location.hash = '#/order/' + order.id;
      } catch (err) { showToast(err.message || 'Could not create the demo order.', 'error'); }
    };
    return html`
      <div className="empty-state">
        <i className="fa-solid fa-location-crosshairs"></i>
        <p style=${{ marginBottom: 14 }}>No order to track yet. Place an order, or try a demo order.</p>
        <div style=${{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <a href="#/restaurants" className="btn btn-ghost btn-sm">Browse restaurants</a>
          <button className="btn btn-primary btn-sm" onClick=${createDemoOrder}>Start a demo order</button>
        </div>
      </div>`;
  }

  function App() {
    const { route } = S.useHashRoute();
    let page;
    if (route.name === 'restaurant') page = html`<${RestaurantPage} key=${route.id} id=${route.id} />`;
    else if (route.name === 'orders') page = html`<${OrdersPage} />`;
    else if (route.name === 'order') page = html`<${OrderPage} id=${route.id} />`;
    else if (route.name === 'track') page = html`<${TrackLatestPage} />`;
    else page = html`<${RestaurantsPage} />`;

    return html`
      <${Fragment}>
        <${Navbar} route=${route} />
        <main className="wrap page-main">${page}</main>
        <${CartFab} />
        <${CartDrawer} />
      <//>`;
  }

  // ENTRY POINT: the providers wrap the app, so any component inside can use useAuth/useTheme/useToast
  if (window.CAMPUSGO_HOME_ALLOWED !== false) {
    ReactDOM.createRoot(document.getElementById('root')).render(
      html`<${S.ThemeProvider}><${S.ToastProvider}><${S.AuthProvider}><${App} /><//><//><//>`
    );
  }
})();

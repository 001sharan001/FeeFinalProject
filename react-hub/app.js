/* ==========================================================================
   app.js — the PAGES (restaurants, restaurant menu, my orders, order tracking)
   and the app entry point that mounts React into <div id="root">.
   ========================================================================== */
(function () {
  const CG = (window.CG = window.CG || {});
  const html = htm.bind(React.createElement);
  const { useState, useMemo, useEffect, useRef, Fragment } = React;
  const S = CG.state;
  const { FormField, LoadingBlock, ErrorBlock, QtyControl, RestaurantCard, Navbar, CartFab, CartDrawer, OrderStepper, DeliveryMap, ProfileDetails } = CG.ui;

  const CATEGORIES = [
    ['all', 'fa-border-all', 'All'], ['veg', 'fa-leaf', 'Veg'], ['nonveg', 'fa-drumstick-bite', 'Non-Veg'],
    ['cafe', 'fa-mug-saucer', 'Cafe'], ['bakery', 'fa-bread-slice', 'Bakery'],
    ['healthy', 'fa-carrot', 'Healthy'], ['fastfood', 'fa-burger', 'Fast Food'],
  ];

  class RouteErrorBoundary extends React.Component {
    constructor(props) { super(props); this.state = { error: '' }; }
    static getDerivedStateFromError(error) { return { error: error?.message || 'The page could not be rendered.' }; }
    componentDidCatch(error) { console.error('CampusGo route render failed:', error); }
    render() {
      if (this.state.error) return html`
        <section className="card route-error" role="alert">
          <i className="fa-solid fa-triangle-exclamation"></i>
          <div><strong>CampusGo hit a display error.</strong><p>${this.state.error}</p><button className="btn btn-primary btn-sm" onClick=${() => location.reload()}>Reload CampusGo</button></div>
        </section>`;
      return this.props.children;
    }
  }

  function RestaurantsPage() {
    const { user } = S.useAuth();
    const { showToast } = S.useToast();
    // LOCAL state: UI-only concerns of this page
    const [category, setCategory] = useState('all');
    const [search, setSearch] = useState('');
    const [budget, setBudget] = useState('0');
    const [favoriteCodes, setFavoriteCodes] = useState(() => CampusGo.getJSON('cg_favorite_outlets', []));

    // ASYNC state: data / loading / error from one hook
    const { data: restaurants, loading, error, reload } =
      S.useAsync(() => CG.api.fetchRestaurants(), []);

    // DERIVED state: computed during render, never stored
    const visible = useMemo(() => {
      const q = search.trim().toLowerCase();
      const max = Number(budget);
      return (restaurants || []).filter((r) =>
        (category === 'all' || r.cat.includes(category)) &&
        (!max || r.items.some((i) => i.available && i.price <= max)) &&
        (!q || r.name.toLowerCase().includes(q) || r.tags.toLowerCase().includes(q) || r.items.some((i) => i.name.toLowerCase().includes(q))));
    }, [restaurants, category, search, budget]);

    useEffect(() => {
      if (!user.token) return;
      let active=true;
      CG.api.fetchFavorites().then((rows)=>{if(active){const codes=rows.map((row)=>row.outletCode).filter(Boolean);setFavoriteCodes(codes);CampusGo.setJSON('cg_favorite_outlets',codes);}}).catch((error)=>console.info('Using this device favorites:',error.message));
      return ()=>{active=false;};
    },[user.id,user.token]);

    const toggleFavorite = async (code) => {
      const has=favoriteCodes.includes(code);
      const next=has?favoriteCodes.filter((id)=>id!==code):[...favoriteCodes,code];
      setFavoriteCodes(next);CampusGo.setJSON('cg_favorite_outlets',next);
      if(user.token){
        try{const result=await CG.api.toggleFavorite(code);const settled=result.saved?[...new Set([...favoriteCodes,code])]:favoriteCodes.filter((id)=>id!==code);setFavoriteCodes(settled);CampusGo.setJSON('cg_favorite_outlets',settled);}
        catch(error){setFavoriteCodes(favoriteCodes);CampusGo.setJSON('cg_favorite_outlets',favoriteCodes);showToast(error.message || 'Could not sync this favorite.','error');}
      }
    };

    return html`
      <${Fragment}>
        <section className="welcome-band">
          <div style=${{ position: 'relative', zIndex: 1 }}>
            <p className="eyebrow" style=${{ color: 'var(--accent)', marginBottom: 4 }}>Order from campus restaurants</p>
            <h1 style=${{ fontSize: '1.7rem' }}>Hi ${(user.name || 'Student').split(' ')[0]}, what are you craving?</h1>
          </div>
        </section>

        <div className="category-scroll">
          ${CATEGORIES.map(([key, icon, label]) => html`
            <button key=${key} className=${'category-chip' + (category === key ? ' is-active' : '')} onClick=${() => setCategory(key)}>
              <i className=${'fa-solid ' + icon}></i>${label}
            </button>`)}
        </div>

        <div className="filter-row browse-filters">
          <div className="search-row" style=${{ flex: 1, minWidth: 220 }}>
            <i className="fa-solid fa-magnifying-glass"></i>
            <input className="input" aria-label="Search restaurants, dishes, and cuisines" placeholder="Search restaurants, dishes, cuisines…" value=${search} onChange=${(e) => setSearch(e.target.value)} />
          </div>
          <${FormField} as="select" label="Budget" name="budget" value=${budget} onChange=${(e) => setBudget(e.target.value)}>
            <option value="0">Any price</option>
            <option value="60">Items under ₹60</option>
            <option value="100">Items under ₹100</option>
            <option value="150">Items under ₹150</option>
          <//>
          <div className="browse-result-count">${loading ? 'Loading…' : `${visible.length} ${visible.length === 1 ? 'place' : 'places'}`}</div>
          ${(category !== 'all' || search || budget !== '0') && html`<button className="btn btn-ghost btn-sm" onClick=${() => { setCategory('all'); setSearch(''); setBudget('0'); }}>Clear filters</button>`}
        </div>

        ${loading && html`<${LoadingBlock} label="Loading restaurants…" />`}
        ${error && html`<${ErrorBlock} message=${error} onRetry=${reload} />`}
        ${!loading && !error && (visible.length === 0
          ? html`<div className="empty-state"><i className="fa-solid fa-utensils"></i><p>No restaurants match your filters.</p></div>`
          : html`<div className="grid-restaurants">${visible.map((r) => html`<${RestaurantCard} key=${r.id} restaurant=${r} isFavorite=${favoriteCodes.includes(r.id)} onFavoriteChange=${toggleFavorite} />`)}</div>`)}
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
        <section className="welcome-band menu-welcome" style=${{ background: `linear-gradient(115deg, ${r.color}f2, ${r.color}88), url('${r.image || ''}') center 45% / cover` }}>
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
          : html`<div className="menu-item-grid">
              ${items.map((it) => html`
                <article className="card menu-item-row" key=${it.id}>
                  <div className="menu-item-art" aria-hidden="true"><i className=${'fa-solid ' + (/coffee|latte|tea|cappuccino/i.test(it.name) ? 'fa-mug-hot' : /cake|cookie|waffle|brownie|dessert/i.test(it.name) ? 'fa-cookie-bite' : /salad|healthy|paneer/i.test(it.name) ? 'fa-leaf' : /rice|noodle|pasta|manchurian|bowl/i.test(it.name) ? 'fa-bowl-food' : 'fa-burger')}></i></div>
                  <div className="menu-item-info">
                    <strong style=${{ opacity: it.available ? 1 : 0.55 }}>${it.name}</strong>
                    <span className="menu-item-price">₹${Number(it.price).toFixed(0)} ${!it.available && html`<span className="sold-out-tag">Sold out</span>`}</span>
                  </div>
                  <${QtyControl} item=${it} restaurant=${r.name} />
                </article>`)}
            </div>`}
      <//>`;
  }

  function OrdersPage() {
    const { user } = S.useAuth();
    const { data, loading, error, reload } = S.useAsync(() => CG.api.fetchOrders(user.email), [user.email]);
    const orders = Array.isArray(data) ? data : [];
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
                  <span className=${'status-chip' + (p.delivered ? ' is-done' : '') + (p.cancelled ? ' is-cancelled' : '')}>
                    <i className=${'fa-solid ' + (p.delivered ? 'fa-check' : 'fa-clock')}></i> ${p.stage.label}
                  </span>
                </a>`;
            })}</div>`}
      <//>`;
  }

  function ProfilePage() {
    const { user, signOut } = S.useAuth();
    const { data: databaseProfile } = S.useAsync(() => user.token ? CG.api.fetchProfile() : Promise.resolve(null), [user.id,user.token]);
    const { data: partnerApplications } = S.useAsync(() => user.token && user.role === 'delivery' ? CG.api.fetchPartnerApplications() : Promise.resolve([]), [user.id,user.token,user.role]);
    const onboarding = typeof CampusGo !== 'undefined' ? CampusGo.getOnboarding() : {};
    const displayUser = databaseProfile?.user || user;
    const isHostel = onboarding.lane === 'hostel' && onboarding.hostel;
    const isDayScholar = onboarding.lane === 'dayscholar' && onboarding.dayscholar;
    const campus = isHostel ? onboarding.hostel : isDayScholar ? onboarding.dayscholar : {};
    const personalRows = [
      ['fa-user', 'Full name', displayUser.name],
      ['fa-envelope', 'Email address', displayUser.email],
      ['fa-id-badge', 'Account type', (displayUser.role || 'student').replace(/^./, (letter) => letter.toUpperCase())],
      ['fa-shield-halved', 'College ID verification', databaseProfile?.verification?.status === 'verified' || onboarding.idVerified ? 'Verified' : 'Not verified'],
      ['fa-address-card', 'College ID', databaseProfile?.verification?.collegeId || onboarding.collegeId || displayUser.collegeId || 'Not added'],
      ...((databaseProfile?.verification?.gender || onboarding.gender) ? [['fa-venus-mars', 'Gender', (databaseProfile?.verification?.gender || onboarding.gender)[0].toUpperCase() + (databaseProfile?.verification?.gender || onboarding.gender).slice(1)]] : []),
    ];
    const campusRows = [
      ['fa-graduation-cap', 'Campus status', isHostel ? 'Hosteller' : isDayScholar ? 'Day scholar' : 'Not set'],
      ['fa-building', isHostel ? 'Hostel' : 'Building / block', campus.name || campus.block],
      ['fa-stairs', 'Floor', campus.floor],
      ['fa-door-open', isHostel ? 'Room' : 'Room / classroom', campus.room],
      ...(isHostel && campus.notes ? [['fa-note-sticky', 'Delivery notes', campus.notes]] : []),
      ...(isDayScholar && campus.freePeriod ? [['fa-clock', 'Free period', campus.freePeriod]] : []),
      ['fa-calendar-check', 'Signed in', user.signedInAt ? new Date(user.signedInAt).toLocaleString() : 'Current session'],
    ];
    const savedAddresses = databaseProfile?.addresses?.length ? databaseProfile.addresses : [
      ...(isHostel ? [{lane:'hostel',name:campus.name,floor:campus.floor,room:campus.room,notes:campus.notes,isDefault:true}] : []),
      ...(isDayScholar ? [{lane:'dayscholar',name:campus.block,floor:campus.floor,room:campus.room,freePeriod:campus.freePeriod,isDefault:true}] : []),
    ];
    const privacy = databaseProfile?.privacy || CampusGo.getJSON('cg_we_privacy_prefs',{discreet:true,hideHistory:true,silent:false,trustedContact:false});

    return html`
      <${Fragment}>
        <div className="profile-page-heading"><span className="eyebrow">YOUR ACCOUNT</span><h1>My profile</h1><p className="muted">Your saved account and campus delivery details.</p></div>
        <section className="card profile-summary">
          <div className="profile-large-avatar">${(user.name || 'S').trim()[0].toUpperCase()}</div>
          <div className="profile-summary-copy"><h2>${user.name || 'Student'}</h2><p>${user.email}</p><span className="status-chip ${onboarding.idVerified ? 'is-done' : ''}"><i className="fa-solid ${onboarding.idVerified ? 'fa-circle-check' : 'fa-user'}"></i> ${onboarding.idVerified ? 'Verified student' : 'Account active'}</span></div>
        </section>
        <div className="profile-grid">
          <section className="card profile-section"><div className="profile-section-heading"><i className="fa-solid fa-address-card"></i><h2>Personal details</h2></div>${personalRows.map(([icon,label,value]) => html`<${ProfileDetails} key=${label} icon=${icon} label=${label} value=${value} />`)}</section>
          <section className="card profile-section"><div className="profile-section-heading"><i className="fa-solid fa-location-dot"></i><h2>Campus & delivery</h2></div>${campusRows.map(([icon,label,value]) => html`<${ProfileDetails} key=${label} icon=${icon} label=${label} value=${value} />`)}</section>
        </div>
        <section className="card profile-section"><div className="profile-section-heading"><i className="fa-solid fa-bookmark"></i><h2>Saved places & privacy</h2></div>
          ${savedAddresses.length ? savedAddresses.map((address,index)=>html`<div className="profile-saved-address" key=${'address-'+index}><strong>${address.name || 'Campus location'} ${address.isDefault ? html`<span className="profile-default-tag">Default</span>` : ''}</strong><span>${address.lane === 'hostel' ? 'Hostel' : 'Day scholar'} · Floor ${address.floor || '—'} · Room ${address.room || '—'}</span>${address.notes && html`<small>Delivery note: ${address.notes}</small>`}</div>`) : html`<p className="muted">No saved delivery addresses yet.</p>`}
          <div className="profile-privacy-grid"><span><i className="fa-solid fa-eye-slash"></i> Discreet orders <b>${privacy.discreet ? 'On' : 'Off'}</b></span><span><i className="fa-solid fa-clock-rotate-left"></i> Hide order history <b>${privacy.hideHistory ? 'On' : 'Off'}</b></span><span><i className="fa-solid fa-bell-slash"></i> Silent mode <b>${privacy.silent ? 'On' : 'Off'}</b></span><span><i className="fa-solid fa-user-shield"></i> Trusted contact <b>${privacy.trustedContact ? 'On' : 'Off'}</b></span></div>
        </section>
        ${displayUser.role === 'delivery' && partnerApplications?.length ? html`<section className="card profile-section"><div className="profile-section-heading"><i className="fa-solid fa-motorcycle"></i><h2>Partner applications</h2></div>${partnerApplications.map((application)=>html`<div className="profile-detail-row" key=${application.id}><span className="profile-detail-icon"><i className="fa-solid fa-clipboard-check"></i></span><span className="profile-detail-copy"><small>Submitted ${new Date(application.submittedAt).toLocaleDateString()}</small><strong>${application.status[0].toUpperCase()+application.status.slice(1)} · ${application.collegeId}</strong></span></div>`)}</section>` : ''}
        <section className="card profile-signout"><div><h2>Sign out</h2><p className="muted">You’ll return to the CampusGo sign-in page.</p></div><button className="btn btn-danger" onClick=${signOut}><i className="fa-solid fa-right-from-bracket"></i> Sign out</button></section>
      <//>`;
  }

  /* ORDER TRACKING: delivery progress is illustrative; use the campus route planner for the map prototype. */
  function OrderTracking({ order }) {
    const { showToast } = S.useToast();
    const now = S.useNow(1000);                               // re-render every second -> live countdown
    const [cancelDialog, setCancelDialog] = useState(false);
    const [cancelBusy, setCancelBusy] = useState(false);
    const [cancelError, setCancelError] = useState('');
    const [cancelled, setCancelled] = useState(order.status === 'cancelled');
    const [replayToken, setReplayToken] = useState(0);
    const p = CG.orders.getOrderProgress(cancelled ? { ...order, status: 'cancelled' } : order, now);
    const payLabel = (CG.PAYMENT_METHODS.find(([v]) => v === order.payment) || [])[1] || order.payment;
    const etaText = p.delivered ? 'Delivered' : p.cancelled ? 'Cancelled' : `${Math.floor(p.secondsLeft / 60)}:${String(p.secondsLeft % 60).padStart(2, '0')} remaining`;
    const arrivalTime = p.delivered ? 'Arrived' : p.cancelled ? 'Cancelled' : new Date(Date.now() + p.secondsLeft * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const startPlace = 'Central Food Area';
    const onboarding = typeof CampusGo !== 'undefined' ? CampusGo.getOnboarding() : {};
    const roomText = [order.room, onboarding.hostel?.name, onboarding.dayscholar?.block, onboarding.lane].filter(Boolean).join(' ');
    const mapDestination = /girl|women/i.test(roomText) ? 'Girls Hostels'
      : /boy|men/i.test(roomText) ? 'Boys Hostels'
      : /sport/i.test(roomText) ? 'Sports Arena'
      : /academic|class|lecture|library|day.?scholar/i.test(roomText) ? 'Central Academic Cluster'
      : /hostel/i.test(roomText) ? 'Boys Hostels'
      : 'Central Academic Cluster';

    // EFFECT: one-time notification when the order flips to "delivered" while this page is open
    const wasDelivered = useRef(p.delivered);
    useEffect(() => {
      if (p.delivered && !wasDelivered.current) showToast('Your order has arrived at ' + order.room + '!', 'success');
      wasDelivered.current = p.delivered;
    }, [p.delivered]);

    const box = { background: 'var(--bg-sunken)', borderRadius: 'var(--r-md)', padding: 14, textAlign: 'center' };
    const big = { fontFamily: 'var(--font-mono)', fontSize: '1.45rem', fontWeight: 700 };
    const cancelOrder = async () => {
      setCancelBusy(true); setCancelError('');
      try {
        await CG.api.updateOrderStatus(order.id, 'cancelled');
        setCancelled(true); setCancelDialog(false);
        showToast('Order cancelled', 'success');
      } catch (error) {
        setCancelError(error.message || 'Could not cancel this order. Please try again.');
      } finally { setCancelBusy(false); }
    };

    return html`
      <${Fragment}>
        <a href="#/orders" className="back-link"><i className="fa-solid fa-arrow-left"></i> My orders</a>
        <div style=${{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h1 style=${{ fontSize: '1.5rem' }}>Track your order</h1>
            <span className="muted" style=${{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem' }}>Order #${order.id} · ${new Date(order.placedAt).toLocaleTimeString()}</span>
          </div>
          <div className="track-head-actions">
            <span className=${'status-chip' + (p.delivered ? ' is-done' : '') + (p.cancelled ? ' is-cancelled' : '')}>${p.stage.label}</span>
            ${!p.delivered && !p.cancelled && html`<button className="btn btn-ghost btn-sm cancel-order-button" onClick=${() => setCancelDialog(true)}><i className="fa-solid fa-xmark"></i> Cancel order</button>`}
          </div>
        </div>

        ${cancelDialog && html`<div className="cancel-dialog-backdrop" role="presentation"><section className="card cancel-dialog" role="alertdialog" aria-modal="true" aria-labelledby="cancelTitle" aria-describedby="cancelMessage">
          <div className="cancel-warning-icon"><i className="fa-solid fa-triangle-exclamation"></i></div>
          <h2 id="cancelTitle">Cancel this order?</h2>
          <p id="cancelMessage">Are you sure you want to cancel order <strong>#${order.id}</strong>? This action cannot be undone.</p>
          ${cancelError && html`<div className="form-error-banner">${cancelError}</div>`}
          <div className="cancel-dialog-actions"><button className="btn btn-ghost" disabled=${cancelBusy} onClick=${() => setCancelDialog(false)}>Keep order</button><button className="btn btn-danger" disabled=${cancelBusy} onClick=${cancelOrder}>${cancelBusy ? 'Cancelling…' : 'Yes, cancel order'}</button></div>
        </section></div>`}

        <div className="card order-status-card">
          <div className="order-status-heading"><strong>Order status</strong><span className="muted">Updates on the demo timeline</span></div>
          <${OrderStepper} progress=${p} />
        </div>

        <div className="order-grid">
          <div className="card map-card">
            <div className="map-card-head">
              <strong><i className="fa-solid fa-route" style=${{ color: 'var(--primary)', marginRight: 6 }}></i>Chitkara campus map</strong>
              <div style=${{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                ${!p.cancelled && html`<button className="btn btn-ghost btn-sm" onClick=${() => setReplayToken((token) => token + 1)} title="Replay the courier route animation"><i className="fa-solid fa-rotate-right"></i> Replay demo</button>`}
                <span className="eta-pill"><i className="fa-solid fa-clock"></i> ${etaText}</span>
              </div>
            </div>
              <${DeliveryMap} start=${startPlace} destination=${mapDestination} tracking=${!p.cancelled} progress=${p.deliveryProgress} replayToken=${replayToken} />
            <div className="map-card-foot">
              <span className="muted">Route follows the approximate shortest mapped walkway from the food area to the nearest landmark for your delivery block. This is not GPS navigation.</span>
            </div>
          </div>

          <div style=${{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div className="card arrival-card">
              <div className="arrival-icon"><i className="fa-solid fa-clock"></i></div>
              <div className="arrival-copy">
                <span className="muted">Estimated arrival</span>
                <strong>${arrivalTime}</strong>
                <small>${p.delivered ? 'Your order has been delivered.' : p.cancelled ? 'Tracking stopped because the order was cancelled.' : 'Estimated from the order placed time · demo timeline, not GPS'}</small>
              </div>
              <span className="status-chip ${p.delivered ? 'is-done' : ''} ${p.cancelled ? 'is-cancelled' : ''}">${p.stage.label}</span>
            </div>
            ${!p.cancelled && html`<div className="card" style=${{ padding: 20 }}><div style=${box}><div style=${{ ...big, color: 'var(--primary)' }}>${p.delivered ? '0:00' : `${Math.floor(p.secondsLeft / 60)}:${String(p.secondsLeft % 60).padStart(2, '0')}`}</div><div className="muted" style=${{ fontSize: '0.7rem' }}>Time remaining · starts at order placement</div></div></div>`}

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
    const { data, loading, error, reload } = S.useAsync(() => CG.api.fetchOrders(user.email), [user.email]);
    const orders = Array.isArray(data) ? data : [];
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
    const { data, loading, error, reload } = S.useAsync(() => CG.api.fetchOrders(user.email), [user.email]);
    const orders = Array.isArray(data) ? data : [];
    const latest = orders[0]; // newest first from MySQL

    if (loading) return html`<${LoadingBlock} label="Loading your latest order…" />`;
    if (error) return html`<${ErrorBlock} message=${error} onRetry=${reload} />`;

    if (latest) return html`<${OrderTracking} order=${latest} />`;

    return html`
      <${Fragment}>
        <section className="card no-active-order">
          <div className="arrival-icon"><i className="fa-solid fa-location-crosshairs"></i></div>
          <div><h1>No order to track yet</h1><p>Your delivery room or block comes from checkout. The ETA starts after your order is placed; the courier marker starts moving when the order is on the way.</p><a href="#/restaurants" className="btn btn-primary btn-sm">Browse food</a></div>
        </section>
        <div className="card map-card">
          <div className="map-card-head"><strong><i className="fa-solid fa-map-location-dot" style=${{ color: 'var(--primary)', marginRight: 6 }}></i>Chitkara campus map</strong><span className="muted">Route planner · no active timer</span></div>
          <${DeliveryMap} start="" destination="" tracking=${false} progress=${0} />
          <div className="map-card-foot"><span className="muted">The route is an approximate shortest path across mapped campus walkways. It is a prototype and does not use GPS.</span></div>
        </div>
      <//>`;
  }

  function App() {
    const { route } = S.useHashRoute();
    const { user } = S.useAuth();
    useEffect(() => {
      if (!user?.token) return;
      let active = true;
      CG.api.fetchCart().then(({items}) => {
        if (!active) return;
        const localItems = S.useCartStore.getState().items || {};
        if (items.length) {
          S.useCartStore.setState({ items:Object.fromEntries(items.map((item)=>[item.id,item])) });
        } else {
          Object.values(localItems).forEach((item)=>CG.api.setCartItem(item.id,item.qty).catch((error)=>console.warn('Could not migrate local cart:',error.message)));
        }
      }).catch((error)=>console.info('Keeping this device cart while database sync is unavailable:',error.message));
      return () => { active=false; };
    }, [user?.id,user?.token]);
    useEffect(() => {
      document.body.classList.toggle('hub-subpage', route.name !== 'restaurants');
    }, [route.name]);
    let page;
    if (route.name === 'restaurant') page = html`<${RestaurantPage} key=${route.id} id=${route.id} />`;
    else if (route.name === 'orders') page = html`<${OrdersPage} />`;
    else if (route.name === 'profile') page = html`<${ProfilePage} />`;
    else if (route.name === 'order') page = html`<${OrderPage} id=${route.id} />`;
    else if (route.name === 'track') page = html`<${TrackLatestPage} />`;
    else page = html`<${RestaurantsPage} />`;

    return html`
      <${Fragment}>
        <${Navbar} route=${route} />
        <main className="wrap page-main"><${RouteErrorBoundary} key=${route.name + ':' + (route.id || '')}>${page}<//></main>
        <${CartFab} />
        <${CartDrawer} />
      <//>`;
  }

  // ENTRY POINT: the providers wrap the app, so any component inside can use useAuth/useTheme/useToast
  if (window.CAMPUSGO_HOME_ALLOWED !== false) {
    ReactDOM.createRoot(document.getElementById('root')).render(
      html`<${RouteErrorBoundary}><${S.ThemeProvider}><${S.ToastProvider}><${S.AuthProvider}><${App} /><//><//><//><//>`
    );
  }
})();

/* ==========================================================================
   ui.js — reusable React COMPONENTS (written with htm: JSX-like template strings,
   so no build step / Babel is needed)
   ========================================================================== */
(function () {
  const CG = (window.CG = window.CG || {});
  const html = htm.bind(React.createElement);
  const { useState, Fragment } = React;
  const S = CG.state;

  /* REUSABLE input: label + control + icon + password toggle + error message.
     Used for every text field, <select> and <textarea>; extra props (value, onChange, ...) are forwarded. */
  function FormField({ label, name, type = 'text', icon, error, as = 'input', children, ...rest }) {
    const [showPw, setShowPw] = useState(false);
    const isPassword = type === 'password';
    const id = 'field-' + name;
    const cls = (as === 'select' ? 'select' : 'input') + (error ? ' has-error' : '');
    const control =
      as === 'select'   ? html`<select id=${id} name=${name} className=${cls} aria-invalid=${Boolean(error)} ...${rest}>${children}</select>`
      : as === 'textarea' ? html`<textarea id=${id} name=${name} className=${cls} rows="2" aria-invalid=${Boolean(error)} style=${{ resize: 'vertical' }} ...${rest}></textarea>`
      : html`<input id=${id} name=${name} className=${cls} aria-invalid=${Boolean(error)} type=${isPassword && showPw ? 'text' : type} ...${rest} />`;
    return html`
      <div className="field">
        <label htmlFor=${id}>${label}</label>
        ${icon || isPassword
          ? html`<div className="input-icon-wrap">
              ${icon && html`<i className=${'fa-solid ' + icon}></i>`}
              ${control}
              ${isPassword && html`<button type="button" className="toggle-visibility" onClick=${() => setShowPw((s) => !s)}>
                <i className=${'fa-solid ' + (showPw ? 'fa-eye-slash' : 'fa-eye')}></i></button>`}
            </div>`
          : control}
        <div className="field-error">${error && html`<${Fragment}><i className="fa-solid fa-triangle-exclamation"></i> ${error}<//>`}</div>
      </div>`;
  }

  /* The 2 non-happy states of any async request */
  function LoadingBlock({ label = 'Loading…' }) {
    return html`<div className="empty-state" role="status"><div className="spinner spinner-dark"></div><p>${label}</p></div>`;
  }
  function ErrorBlock({ message, onRetry }) {
    return html`
      <div className="empty-state" role="alert">
        <i className="fa-solid fa-triangle-exclamation" style=${{ color: 'var(--danger)' }}></i>
        <p style=${{ marginBottom: 14 }}>${message}</p>
        ${onRetry && html`<button className="btn btn-primary btn-sm" onClick=${onRetry}><i className="fa-solid fa-rotate-right"></i> Try again</button>`}
      </div>`;
  }

  /* Add button / quantity stepper. Subscribes ONLY to this item's quantity (store selector),
     so changing one row doesn't re-render the others. */
  function QtyControl({ item, restaurant }) {
    const qty = S.useCartStore((s) => (s.items[item.id] ? s.items[item.id].qty : 0));
    const add = S.useCartStore((s) => s.add);
    const decrement = S.useCartStore((s) => s.decrement);
    if (!item.available && qty === 0) return html`<button className="btn btn-ghost btn-sm" disabled>Sold out</button>`;
    if (qty === 0) return html`<button className="btn btn-primary btn-sm" onClick=${() => add({ ...item, restaurant })}>Add</button>`;
    return html`
      <div className="qty-stepper">
        <button aria-label=${'Remove one ' + item.name} onClick=${() => decrement(item.id)}>−</button>
        <span>${qty}</span>
        <button aria-label=${'Add one ' + item.name} disabled=${!item.available} onClick=${() => add({ ...item, restaurant })}>+</button>
      </div>`;
  }

  function RestaurantCard({ restaurant: r, isFavorite = false, onFavoriteChange = () => {} }) {
    return html`
      <div className="r-card">
        <div className="r-cover" style=${{ background: `linear-gradient(135deg, ${r.color}, ${r.color}cc)` }}>
          ${r.image && html`<img src=${r.image} alt=${r.name} loading="lazy" onError=${(e) => { e.currentTarget.style.display = 'none'; }} />`}
          <span className="r-cover-shade"></span>
          <span className=${'r-badge ' + (r.veg ? 'veg' : 'non-veg')} style=${{ position: 'relative', zIndex: 1 }}>
            <i className=${'fa-solid ' + (r.veg ? 'fa-leaf' : 'fa-drumstick-bite')}></i> ${r.veg ? 'Veg' : 'Non-Veg'}
          </span>
          <button className=${'r-fav-btn' + (isFavorite ? ' is-active' : '')} style=${{ position: 'relative', zIndex: 1 }} aria-label=${(isFavorite ? 'Remove ' : 'Add ') + r.name + ' ' + 'from favorites'} aria-pressed=${isFavorite} onClick=${() => onFavoriteChange(r.id)}>
            <i className="fa-solid fa-heart"></i>
          </button>
        </div>
        <div className="r-body">
          <div className="r-name">${r.name}</div>
          <div className="r-tags">${r.tags}</div>
          <div className="r-meta-row">
            <span className="r-rating"><i className="fa-solid fa-star"></i> ${r.rating}</span>
            <span className="r-time"><i className="fa-regular fa-clock"></i> ${r.time}</span>
          </div>
          <a href=${'#/restaurant/' + r.id} className="r-card-cta">View menu <i className="fa-solid fa-arrow-right"></i></a>
        </div>
      </div>`;
  }

  function Navbar({ route }) {
    if (window.CAMPUSGO_EMBEDDED_HOME && route.name === 'restaurants') return null;
    const { user } = S.useAuth();
    const { theme, toggleTheme } = S.useTheme();
    const link = (to, active, icon, text) =>
      html`<a href=${to} className=${'nav-link' + (active ? ' is-active' : '')}><i className=${'fa-solid ' + icon}></i> ${text}</a>`;
    return html`
      <nav className="app-nav">
        <div className="wrap">
          <a href="home.html" className="brand"><span className="brand-badge">CG</span>CampusGo</a>
          <div className="app-nav-links">
            ${link('#/restaurants', route.name === 'restaurants' || route.name === 'restaurant', 'fa-utensils', 'Restaurants')}
            ${link('#/orders', route.name === 'orders' || route.name === 'order', 'fa-receipt', 'My Orders')}
            ${link('#/track', route.name === 'track', 'fa-location-crosshairs', 'Track Order')}
          </div>
          <div className="nav-right">
            <button className="nav-icon-btn" aria-label="Toggle dark mode" onClick=${toggleTheme}>
              <i className=${'fa-solid ' + (theme === 'dark' ? 'fa-sun' : 'fa-moon')}></i>
            </button>
            <a href="#/profile" className="avatar profile-avatar-link" title="View your profile" aria-label=${'View profile for ' + user.name}>${(user.name || 'S').trim()[0].toUpperCase()}</a>
          </div>
        </div>
      </nav>`;
  }

  function ProfileDetails({ icon, label, value }) {
    return html`<div className="profile-detail-row"><span className="profile-detail-icon"><i className=${'fa-solid ' + icon}></i></span><span className="profile-detail-copy"><small>${label}</small><strong>${value || 'Not provided'}</strong></span></div>`;
  }

  /* Floating cart button + slide-out drawer with the CHECKOUT FORM */
  function CartFab() {
    const openCart = S.useCartStore((s) => s.openCart);
    const { count, total } = S.useCartTotals();
    return html`
      <button aria-label=${`Open cart, ${count} items, ₹${total}`} className=${'cart-fab' + (count > 0 ? ' is-visible' : '')} onClick=${openCart}>
        <i className="fa-solid fa-bag-shopping"></i>
        <span>${count} ${count === 1 ? 'item' : 'items'}</span><span>·</span><span>₹${total}</span>
      </button>`;
  }

  function CartDrawer() {
    const isOpen = S.useCartStore((s) => s.isOpen);
    const closeCart = S.useCartStore((s) => s.closeCart);
    const add = S.useCartStore((s) => s.add);
    const decrement = S.useCartStore((s) => s.decrement);
    const clear = S.useCartStore((s) => s.clear);
    const addOrder = S.useOrdersStore((s) => s.addOrder);
    const { lines, count, subtotal, deliveryFee, total } = S.useCartTotals();
    const { user } = S.useAuth();
    const { showToast } = S.useToast();
    const onboarding = typeof CampusGo !== 'undefined' ? CampusGo.getOnboarding() : {};
    const savedDeliveryRoom = onboarding.lane === 'hostel' && onboarding.hostel
      ? `${onboarding.hostel.name} · Room ${onboarding.hostel.room}`
      : onboarding.lane === 'dayscholar' && onboarding.dayscholar
        ? `${onboarding.dayscholar.block} · Room ${onboarding.dayscholar.room}`
        : '';

    // Async state for "Place order": idle -> loading -> success | error
    const [placing, setPlacing] = useState(false);
    const [orderError, setOrderError] = useState('');

    const { rules } = S;
    const { handleSubmit, getFieldProps, reset } = S.useForm(
      { room: savedDeliveryRoom, phone: '', instructions: '', payment: 'upi' },
      {
        room: [rules.required('Enter your room / block'), rules.minLen(2)],
        phone: [rules.required('Enter your phone number'), rules.pattern(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number')],
        instructions: [rules.maxLen(120)],
        payment: [rules.required('Choose a payment method')],
      }
    );

    const placeOrder = async (values) => {
      setPlacing(true); setOrderError('');
      try {
        const order = await CG.api.placeOrderRequest({ ...values, email: user.email, name: user.name, lines });
        addOrder(order);
        clear(); reset(); closeCart();
        showToast('Order ' + order.id + ' placed!', 'success');
        location.hash = '#/order/' + order.id;
      } catch (err) {
        setOrderError(err.message || 'Could not place order. Try again.');
      } finally {
        setPlacing(false);
      }
    };

    return html`
      <${Fragment}>
        <div className=${'cart-drawer-overlay' + (isOpen ? ' is-open' : '')} onClick=${closeCart}></div>
        <aside className=${'cart-drawer' + (isOpen ? ' is-open' : '')} aria-label="Your cart">
          <div className="cart-drawer-head">
            <div><h3>Your cart</h3><span className="muted cart-count-label">${count} ${count === 1 ? 'item' : 'items'} · ₹${total}</span></div>
              <button type="button" className="nav-icon-btn" aria-label="Close cart" onClick=${closeCart}><i className="fa-solid fa-xmark"></i></button>
          </div>
          <div className="cart-drawer-body">
            ${lines.length === 0
              ? html`<div className="empty-state"><i className="fa-solid fa-bag-shopping"></i><p>Your cart is empty.</p></div>`
              : lines.map((l) => html`
                  <div className="cart-line" key=${l.id}>
                    <div className="cart-line-info"><strong>${l.name}</strong><span>${l.restaurant} · ₹${l.price}</span></div>
                    <div className="qty-stepper">
                      <button aria-label=${'Remove one ' + l.name} onClick=${() => decrement(l.id)}>−</button><span>${l.qty}</span><button aria-label=${'Add one ' + l.name} onClick=${() => add(l)}>+</button>
                    </div>
                  </div>`)}
          </div>
          ${lines.length > 0 && html`
            <form className="cart-drawer-foot" onSubmit=${handleSubmit(placeOrder)} noValidate>
              <div className="checkout-section-label"><strong>Delivery details</strong><span>Campus delivery · about 20 min</span></div>
              <${FormField} label="Delivery location (hostel / block · room)" name="room" icon="fa-location-dot" placeholder="e.g. Aravali Hostel · Room 123" ...${getFieldProps('room')} />
              <${FormField} label="Mobile number" name="phone" icon="fa-phone" type="tel" placeholder="10-digit number" ...${getFieldProps('phone')} />
              <${FormField} as="textarea" label="Delivery instructions (optional)" name="instructions" placeholder="e.g. Call on arrival" ...${getFieldProps('instructions')} />
              <${FormField} as="select" label="Payment method" name="payment" ...${getFieldProps('payment')}>
                ${CG.PAYMENT_METHODS.map(([value, text]) => html`<option key=${value} value=${value}>${text}</option>`)}
              <//>
              <div className="checkout-section-label"><strong>Payment summary</strong><span>Review before placing your order</span></div>
              <div className="cart-summary-row"><span>Subtotal</span><span>₹${subtotal}</span></div>
              <div className="cart-summary-row"><span>Delivery fee</span><span>₹${deliveryFee}</span></div>
              <div className="cart-summary-row total"><span>Total</span><span>₹${total}</span></div>
              ${orderError && html`<div className="form-error-banner"><i className="fa-solid fa-circle-exclamation"></i> ${orderError}</div>`}
              <button type="submit" className="btn btn-primary btn-block" disabled=${placing}>
                ${placing ? html`<${Fragment}><span className="spinner"></span> Placing order…<//>` : 'Place order'}
              </button>
            </form>`}
        </aside>
      <//>`;
  }

  /* Status stepper — built on the shared .route-rail CSS used by the vanilla onboarding pages */
  function OrderStepper({ progress }) {
    if (progress.cancelled) return html`<div className="cancelled-stepper"><i className="fa-solid fa-ban"></i><span>This order was cancelled.</span></div>`;
    const { STAGES } = CG.orders;
    return html`
      <div className="route-rail order-rail">
        ${STAGES.map((s, i) => {
          const done = i < progress.stageIndex || (progress.delivered && i === progress.stageIndex);
          const active = i === progress.stageIndex && !progress.delivered;
          return html`
            <${Fragment} key=${s.key}>
              <div className=${'route-step' + (done ? ' is-done' : '') + (active ? ' is-active' : '')}>
                <div className="route-node">${done ? html`<i className="fa-solid fa-check" style=${{ fontSize: '0.7rem' }}></i>` : i + 1}</div>
                <span className="route-label">${s.short}</span>
              </div>
              ${i < STAGES.length - 1 && html`<div className="route-line" style=${{ '--fill': i < progress.stageIndex ? '100%' : '0%' }}></div>`}
            <//>`;
        })}
      </div>`;
  }


  /* ---------- Interactive Chitkara campus route-map embed ---------- */
  function DeliveryMap({ destination = '', start = 'Central Food Area', tracking = false, progress = 0, replayToken = 0 }) {
    const theme = document.documentElement.getAttribute('data-theme') || 'light';
    const frameRef = React.useRef(null);
    const src = 'campus-route-map.html?embed=1&theme=' + encodeURIComponent(theme)
      + '&mapVersion=road-network-v2'
      + '&tracking=' + (tracking ? '1' : '0')
      + '&replay=' + encodeURIComponent(replayToken)
      + '&from=' + encodeURIComponent(start || '')
      + '&destination=' + encodeURIComponent(destination || '');
    const sendProgress = () => {
      if (replayToken) return;
      frameRef.current?.contentWindow?.postMessage({ type: 'campusgo:tracking-progress', progress }, location.origin);
    };
    React.useEffect(sendProgress, [progress, tracking, destination, start]);
    return html`<iframe ref=${frameRef} src=${src} onLoad=${sendProgress} className="campus-map-frame" title="Interactive Chitkara campus route map" loading="lazy"></iframe>`;
  }

  CG.ui = { FormField, LoadingBlock, ErrorBlock, QtyControl, RestaurantCard, Navbar, CartFab, CartDrawer, OrderStepper, DeliveryMap, ProfileDetails };
})();

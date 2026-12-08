# CampusGo — React section and live GPS

The React order hub is mounted directly at `home.html`. `react-hub.html` remains as a compatibility
redirect for old bookmarks and links.

## React setup
1. Copy `react-hub.html`, the `react-hub/` folder and the `vendor/` folder into the project root
   (the same folder that has `style.css`, `index.html`, `home.html`).
2. Sign in on `index.html` as usual; Home opens the React order hub directly.
   For the original simulated tracker, VS Code Live Server or a static server is enough.
3. To enable MySQL-backed GPS tracking, use the Node setup in [README-LIVE-TRACKING.md](README-LIVE-TRACKING.md).

## How React works here without npm
- `vendor/` has local copies of React, ReactDOM, htm (JSX-like template strings) and Zustand,
  so the React interface has no build step. The live GPS backend is the part that uses Node.js and MySQL.
- Files load in order: data.js -> state.js -> ui.js -> app.js, each adds to `window.CG`.

## Topic -> file
| Topic | Where |
|---|---|
| Context API | `state.js`: AuthProvider, ThemeProvider, ToastProvider (+ useAuth/useTheme/useToast) |
| Global vs local state | Global: Context + Zustand stores. Local: useState in pages/cards (filters, favourite, menu filters) |
| State architecture / derived state | `useCartTotals`, `useMemo` filters in `app.js`, order status computed in `data.js` |
| Zustand | `state.js`: useCartStore, useOrdersStore (persist middleware -> localStorage) |
| Async state, loading/error | `state.js` useAsync + `ui.js` LoadingBlock/ErrorBlock + `data.js` fake API |
| Mini project: shopping cart | `ui.js` QtyControl, CartFab, CartDrawer |
| Form handling + validation | `state.js` useForm + rules, used by the checkout form in `ui.js` |
| Reusable input components | `ui.js` FormField (input, select, textarea, password toggle) |
| Simulated order tracking | `ui.js` DeliveryMap + PartnerCard, `app.js` OrderTracking, `data.js` getOrderProgress |
| Real driver GPS demo | `gps-tracking.js` phone sharing, `server.js` API, MySQL `driver_locations`, and `app.js` polling/local coordinate view |
| Effects / cleanup | useNow (setInterval), useHashRoute (hashchange listener), useAsync (cancel flag) |

## Limits to mention
- Cart, login, and order history still use localStorage and are not shared between devices.
- Order stage and ETA are simulated from elapsed time (12x speed: about 100 seconds for a full order).
- Driver GPS is shared through the optional Node/MySQL service; the driver's browser must stay open and use HTTPS.
- Login is the existing vanilla login; the React page just reads its `cg_session`.

## Live tracking: how it works (for the viva)
- The order stepper and demo ETA still derive from `placedAt`. `getOrderProgress(order, now)` returns the simulated stage and delivery progress.
- With a demo code, `useDriverLocation` sends a GET request every three seconds to the Node API; the API reads the latest row for that order from MySQL.
- On the driver's phone, `navigator.geolocation.watchPosition()` reads GPS after permission. `gps-tracking.js` posts the location to the Node API; a heartbeat keeps a stationary driver from appearing offline.
- The React page plots latitude/longitude movement relative to the driver's first point on a simple local SVG grid. It uses a small local conversion to north/east meters, so no mapping library or Maps API is required. It is not a road map.
- `useNow(1000)` keeps the demo ETA fresh; GPS data itself updates about every three seconds on the customer page.
- "Preview approach" calls the store action `fastForward`, which moves `placedAt` so the order is "Ready" and the delivery leg plays.
- A `useEffect` fires a toast once when the order flips to delivered.
- `#/track` opens your latest order; if you have none it offers a one-click demo order.

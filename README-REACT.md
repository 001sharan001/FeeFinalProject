# CampusGo React order hub

The React order hub is mounted in `home.html`; `react-hub.html` remains a compatibility page. The interface uses local React/ReactDOM/htm/Zustand builds from `vendor/`, so it needs no front-end build command.

## React and database connection

React already reads and writes through the Node API. The path is:

```text
React -> fetch('/api/...') -> server.js -> mysql2 -> MySQL
```

`react-hub/data.js` wraps requests for outlets, menus, orders and checkout. `server.js` owns the MySQL pool and uses parameterized SQL. See [README-DATABASE.md](README-DATABASE.md) for Workbench setup, the `.env` values, and a small `fetch` example. Do not put MySQL credentials in browser code.

## Main React topics

| Topic | Where |
|---|---|
| Context API | `react-hub/state.js`: AuthProvider, ThemeProvider, ToastProvider |
| Global and local state | Zustand cart/order stores and component `useState` |
| Derived state | `useCartTotals`, filters, simulated order progress |
| Async states | `useAsync`, `LoadingBlock`, `ErrorBlock`, and `CG.api` calls |
| Shopping cart | `react-hub/ui.js`: `QtyControl`, `CartFab`, `CartDrawer` |
| Form validation | `useForm` and rules in `react-hub/state.js` |
| Simulated order tracking | `DeliveryMap`, `OrderStepper`, `getOrderProgress` |
| Campus route map | `campus-route-map.html`; MySQL landmarks through `/api/campus-places` |
| Effects and cleanup | `useNow`, `useHashRoute`, and `useAsync` |

The order ETA/status animation is simulated. Live driver GPS is not part of the project; the campus route map is a diagram-based prototype.

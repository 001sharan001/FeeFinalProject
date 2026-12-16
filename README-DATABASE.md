# CampusGo MySQL setup and React connection

CampusGo uses MySQL for accounts, verification, campus addresses, restaurants, essentials products, carts, favorites, partner applications, orders, receipts, privacy settings, and campus-map landmarks. The evaluation database is named `campusgo_eval` so it can be installed beside an older `campusgo` database without deleting it. The scripts target MySQL 8.0.16 or newer (for enforced `CHECK` constraints); `INTERSECT` and `EXCEPT` examples need MySQL 8.0.31 or newer.

For teammates, download the [CampusGo setup guide PDF](output/pdf/CampusGo_Teammate_Setup.pdf).

## Load everything into MySQL

1. Start MySQL Server and open MySQL Workbench.
2. Open [`database/campusgo.sql`](database/campusgo.sql), then use **File → Run SQL Script** or select all and execute. It creates the original food-ordering tables and the added account, product, cart, partner, address, and privacy modules, plus sample catalog data, campus-map points, views, a function, procedures, and triggers. The seed rows are safe to rerun.
3. Open [`database/dbms-use-cases.sql`](database/dbms-use-cases.sql) and run each numbered example separately to learn the queries and collect your evaluation outputs.
4. Run `CALL sp_place_demo_order('DBMS Demo Student','dbms-demo@example.edu','9876543210','Boys Hostels','upi','i4',2);` to test the stored order procedure. It returns the generated order code and totals.
5. Run `SELECT * FROM v_order_receipts ORDER BY created_at DESC;`, then `CALL sp_report_outlet_menu_counts();` to inspect the receipt and cursor report.

If your MySQL server is older than 8.0.16, update it before running the script because older versions may parse but not enforce `CHECK` constraints. The project database is intentionally named `campusgo_eval`; the script does not drop or overwrite an existing `campusgo` database.

## Connect the Node API to MySQL

The React browser app must not connect straight to MySQL. A browser would expose the database host, username and password to every visitor. CampusGo already has the correct shape:

```text
React page (browser)  --fetch('/api/...')-->  Node server.js  --mysql2-->  MySQL
```

The React API wrappers are in `react-hub/data.js`; the Node routes and MySQL connection pool are in `server.js`. The server reads `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME` from a local `.env` file. API statements use parameter placeholders (`?`) for user-provided values. Checkout creates the student/order in one transaction and calls `sp_add_order_item`; the MySQL triggers maintain totals and status history.

### Local connection steps

In MySQL Workbench, create a limited local app account (choose your own password):

```sql
CREATE USER IF NOT EXISTS 'campusgo_app'@'localhost' IDENTIFIED BY 'choose-a-strong-local-password';
GRANT SELECT, INSERT, UPDATE, DELETE, EXECUTE ON campusgo_eval.* TO 'campusgo_app'@'localhost';
CREATE USER IF NOT EXISTS 'campusgo_app'@'127.0.0.1' IDENTIFIED BY 'choose-a-strong-local-password';
GRANT SELECT, INSERT, UPDATE, DELETE, EXECUTE ON campusgo_eval.* TO 'campusgo_app'@'127.0.0.1';
```

In PowerShell from the project root, copy the template and set the same password:

```powershell
Copy-Item .env.example .env
notepad .env
```

Keep `.env` private; it is ignored by Git. Set `DB_PASSWORD` to the password you chose above and confirm `DB_NAME=campusgo_eval`. Then start the Node API and website:

```powershell
npm install
npm start
```

Open `http://localhost:4173/api/health`. A healthy connection returns `ok: true` and `schema: "ready"`. Then visit `http://localhost:4173/home.html`. The campus map reads landmark coordinates from `GET /api/campus-places` and falls back to its built-in prototype list if the database is not ready.

### Teammates and shared data

Every teammate needs Node.js, MySQL Server, and a local `.env`; never commit or share your `.env` or MySQL password. To run independently, each teammate imports `database/campusgo.sql` into their own MySQL and uses their own app-account password. Their databases and app data will be separate.

For everyone to see the same records, one machine or hosted MySQL service must stay online as the shared database. The teammate running the Node API sets `DB_HOST` to the MySQL server address and creates a limited MySQL account that is allowed to connect from that API machine. Other teammates run the website/API and point their own `.env` at that server, or they access the API server URL directly. Do not expose MySQL port 3306 to the public internet; use a trusted private network/VPN or a secured hosted database, and keep the API and its credentials on the trusted server. A shared database is not created by pushing the repository to GitHub.

### React request example

For example, `react-hub/data.js` loads restaurant/menu data like this:

```js
const response = await fetch('/api/restaurants');
if (!response.ok) throw new Error('Could not load outlets');
const { restaurants } = await response.json();
```

That URL is same-origin with the page. Node receives it, runs a parameterized query with `mysql2`, and returns JSON. Checkout follows the same path with `POST /api/orders`; React sends item codes and quantities, while the server retrieves authoritative prices from MySQL. Never put a MySQL password in React code, HTML, or a `VITE_`/browser environment variable.

## Tables and relationships

- `students` stores a unique email and contact details.
- `outlets` stores restaurant details; `categories` and `outlet_categories` represent normalized many-to-many tags.
- `menu_items` belongs to one outlet and uses a unique item code.
- `orders` belongs to one student and can reference a campus place.
- `order_items` stores one purchased line and the item-name/price snapshot for the receipt.
- `order_status_history` stores each status transition.
- `campus_places` stores named map points as x/y percentages on the guide illustration; `saved_places` is the student/place junction table for DBMS relationship examples.
- Account and cross-device features are described in [`DBMS-EVALUATION-GUIDE.md`](DBMS-EVALUATION-GUIDE.md): `users`, sessions, verification/reset records, saved addresses, partner applications/slots, products, cart, favorites, privacy settings, delivery assignments, and product order snapshots.

The ER model and normalization rationale are in [DBMS-EVALUATION-GUIDE.md](DBMS-EVALUATION-GUIDE.md). The full schema and procedural SQL are in `database/campusgo.sql`.

## What to explain in the viva

- **Why separate `orders` and `order_items`?** One order has several lines; the child table avoids repeating order facts and the purchase snapshot preserves historical prices.
- **Why normalize outlet categories?** A category applies to many outlets and an outlet can have multiple categories; the junction table models that many-to-many relation without storing a JSON list.
- **What does the checkout transaction do?** It creates/updates a student, creates an order, adds its lines through a procedure, and commits together; the exception handler rolls back failures.
- **What do the triggers do?** Order-line triggers adjust subtotal/total by the changed line amount. Order triggers automatically append status-history events.
- **How does React reach MySQL?** React calls same-origin Node API routes with `fetch`; only Node has database credentials and runs SQL.
- **What is still a demo?** Password reset codes are surfaced only in local development; no email provider is configured. ID verification is a prototype and does not upload or review the ID document. Payment labels are not payment processing. The route map is a prototype, not GPS or a road-routing service.

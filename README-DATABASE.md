# CampusGo database setup and DBMS viva notes

CampusGo now uses MySQL for its React restaurant list, outlet menus, checkout, order history, and the latest driver GPS point. The browser still keeps the current cart and sign-in demo session in localStorage. The demo sign-in is not server authentication; the backend uses the signed-in email only to associate evaluation orders.

## Tables and relationships

- `students` stores the student's name, email and phone. Email is unique.
- `outlets` stores each food outlet and its display details.
- `menu_items` stores outlet menu items. Each item has a foreign key to one outlet.
- `orders` stores delivery details, payment choice, status and order totals. Each order belongs to one student.
- `order_items` stores the items and quantities in each order. Unit price and item name are copied as a receipt snapshot, so historic orders stay correct if a menu changes.
- `order_status_history` stores each status event and its time.
- `driver_locations` stores the latest GPS point for an order. It has one row per order, linked by a foreign key; this demo does not keep every GPS point as a route history.

Relationship summary: one outlet has many menu items; one student has many orders; one order has many order items and status events; one order has at most one current driver location. Foreign keys protect these relationships. Indexes support email lookup, student order history, outlet menus, order status, and order detail queries.

## Setup in MySQL Workbench

1. Start the local MySQL Server and open Workbench.
2. Open `database/live-tracking.sql`, select the full script, and execute it. It creates the `campusgo` database, seven tables, and the 12 sample outlets and 36 menu items. It is safe to re-run: the seed rows update by their unique codes instead of duplicating them.
3. If you already ran the older GPS-only schema, its `driver_locations.order_id` column was text. To migrate that old demo table, first execute `DROP TABLE campusgo.driver_locations;` in Workbench, then run the new full script. This clears only saved demo GPS points; orders and menu are retained.
4. Create an app-specific local MySQL account (choose your own password):

```sql
CREATE USER IF NOT EXISTS 'campusgo_app'@'127.0.0.1' IDENTIFIED BY 'choose-a-password';
GRANT SELECT, INSERT, UPDATE, DELETE ON campusgo.* TO 'campusgo_app'@'127.0.0.1';
```

5. In the project folder, create `.env` from `.env.example` and set that account password. `.env` is ignored by Git. Keep the MySQL password private.
6. Run `npm install`, then `npm run start`. Open `http://localhost:4173/api/health`; it should return `"database":"connected"` and `"schema":"ready"`. Open the site at `http://localhost:4173/home.html` so the pages and API share the same server origin.

For a phone GPS demo, open an HTTPS tunnel to port 4173 on both devices. Do not expose MySQL port 3306 to the internet. The driver browser needs to remain open and allow location permission.

## Queries to demonstrate in the DBMS evaluation

```sql
USE campusgo;

-- 1. Show all normalized outlet and menu records with a JOIN.
SELECT o.name AS outlet, m.name AS item, m.price, m.is_available
FROM outlets o
JOIN menu_items m ON m.outlet_id = o.outlet_id
ORDER BY o.name, m.name;

-- 2. Count items offered by each outlet.
SELECT o.name AS outlet, COUNT(m.menu_item_id) AS item_count
FROM outlets o
LEFT JOIN menu_items m ON m.outlet_id = o.outlet_id
GROUP BY o.outlet_id, o.name
ORDER BY item_count DESC;

-- 3. Review orders and totals.
SELECT order_code, status, subtotal, delivery_fee, total, created_at
FROM orders ORDER BY created_at DESC;

-- 4. Display one order's receipt (replace the sample order code).
SELECT o.order_code, s.full_name, oi.item_name, oi.quantity,
       oi.unit_price, oi.line_total, o.total
FROM orders o
JOIN students s ON s.student_id = o.student_id
JOIN order_items oi ON oi.order_id = o.order_id
WHERE o.order_code = 'CG-1234567890';

-- 5. Aggregate orders by status.
SELECT status, COUNT(*) AS order_count, SUM(total) AS order_value
FROM orders GROUP BY status;

-- 6. Show the status timeline for one order.
SELECT o.order_code, h.status, h.note, h.changed_at
FROM order_status_history h
JOIN orders o ON o.order_id = h.order_id
WHERE o.order_code = 'CG-1234567890'
ORDER BY h.changed_at;

-- 7. Inspect the latest driver GPS fix for an order.
SELECT o.order_code, d.latitude, d.longitude, d.accuracy_m,
       d.is_sharing, d.updated_at
FROM driver_locations d JOIN orders o ON o.order_id = d.order_id;
```

## How the React app uses MySQL

React calls same-origin `/api/...` endpoints using `fetch`. Node.js runs the local HTTP server and uses the `mysql2` package to query MySQL with parameterized statements. Outlet browsing and menu pages read database rows. Checkout sends item codes and quantities; the server checks availability and takes prices from MySQL instead of trusting browser prices. It inserts the student if needed, creates the order and order items, and records the first status event in one transaction. If any insert fails, the transaction rolls back. Order history and order tracking reload from MySQL. GPS writes the latest position to the order's `driver_locations` row.

## Viva explanation

**Why MySQL?** CampusGo has structured records and clear relationships. A relational database is suitable for linking students, orders, menu items and delivery locations while preserving consistency with primary and foreign keys.

**Why separate `orders` and `order_items`?** One order can include multiple products. Storing each product as a separate row avoids repeating order fields and makes totals, quantities and joins easier to query.

**Why copy the item name and unit price into `order_items`?** They form a purchase snapshot. If the outlet later changes its menu, an old receipt still shows the name and price that applied when the student ordered.

**What does a transaction do here?** It groups student lookup/creation, order insertion, line insertion and initial history insertion into one unit. Commit saves them together; rollback prevents a partial order.

**What is parameterized SQL?** Values are passed separately from the query text using placeholders (`?`). This avoids building SQL by concatenating user input and helps prevent SQL injection.

**What is not production-ready?** Sign-in is still a frontend demo, not verified by the server; demo order queries are associated by email. Payment methods are labels only, not payment processing. The demo stores only the latest GPS fix, and the shared GPS code is not per-user authorization. Those are clear future steps rather than claims of completed production features.

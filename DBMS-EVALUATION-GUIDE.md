# CampusGo DBMS Project Evaluation Guide

Use this as a study and planning guide. The evaluation notice says work submitted directly from AI without significant personal contribution receives zero. Run the SQL yourself, understand it, capture your own outputs, and write your report in your own words.

## Evaluation requirements from the notice

The evaluation is 50 marks: presentation and file (10), plus project work and viva (40). The rubric gives 5 marks for the case study, 10 for the ER diagram, 10 for ER-to-relational mapping and normalization, and 15 for implemented use cases and procedural SQL. The report needs a title page, contents, introduction, ER diagram, schema, and use cases with problem statements, SQL, and screenshots/output. Follow the supplied format: Times New Roman; 16 pt bold headings; 14 pt bold subheadings; 12 pt justified paragraphs; 1.5 line spacing; numbered figures/tables with centered 10 pt captions.

## Case study: CampusGo

CampusGo is a campus food ordering prototype. Students browse outlets and menu items, place orders for delivery to a hostel or campus landmark, and review itemized receipts and status history. The system keeps the outlet catalog normalized, preserves item name and price snapshots on old order lines, and stores diagram positions for an interactive campus route prototype. The map positions are percentages on an illustration, not GPS.

### ER diagram

```mermaid
erDiagram
    STUDENTS ||--o{ ORDERS : places
    STUDENTS ||--o{ SAVED_PLACES : saves
    CAMPUS_PLACES ||--o{ SAVED_PLACES : bookmarked_as
    CAMPUS_PLACES o|--o{ ORDERS : destination
    OUTLETS ||--o{ MENU_ITEMS : offers
    OUTLETS ||--o{ OUTLET_CATEGORIES : classified_by
    CATEGORIES ||--o{ OUTLET_CATEGORIES : classifies
    ORDERS ||--|{ ORDER_ITEMS : contains
    MENU_ITEMS o|--o{ ORDER_ITEMS : appears_on
    ORDERS ||--o{ ORDER_STATUS_HISTORY : records
```

One outlet can have many menu items. Outlets and categories have a many-to-many relationship, resolved by `outlet_categories`. One student can place many orders and save many campus places; `saved_places` connects students to places without repeating student/place details. An order contains one or more line items and can have many status events. A menu item can appear in many order lines; the menu foreign key can become null if a catalog item is removed, while the receipt snapshot remains.

### Added website feature modules

The runnable website schema also includes user accounts and the supporting feature areas from the alternate schema. These are added as compatible modules so the existing food-ordering backend keeps its table names and procedures:

```mermaid
erDiagram
    USERS ||--o{ USER_SESSIONS : signs_in
    USERS ||--o| VERIFICATIONS : verifies
    USERS ||--o{ USER_ADDRESSES : saves
    LOCATIONS ||--o{ USER_ADDRESSES : describes
    USERS ||--o{ PASSWORD_RESETS : resets
    USERS ||--o{ PARTNER_APPLICATIONS : applies
    PARTNER_APPLICATIONS ||--o{ PARTNER_SLOTS : selects
    USERS ||--o{ CART_ITEMS : owns
    PRODUCTS o|--o{ CART_ITEMS : added_as
    MENU_ITEMS o|--o{ CART_ITEMS : added_as
    USERS ||--o{ FAVORITES : saves
    OUTLETS o|--o{ FAVORITES : restaurant
    PRODUCTS o|--o{ FAVORITES : product
    USERS ||--o| PRIVACY_PREFERENCES : configures
    USERS ||--o{ USER_ORDERS : linked_order
    ORDERS ||--o| USER_ORDERS : belongs_to
    ORDERS ||--o| PARTNER_DELIVERIES : delivery
    ORDERS ||--o| ORDER_PRIVACY : privacy
    ORDERS ||--o{ PRODUCT_ORDER_ITEMS : contains
    PRODUCTS o|--o{ PRODUCT_ORDER_ITEMS : purchased
```

The shopping cart uses a nullable menu-item/product pair with a check constraint that exactly one target is present. Product order lines preserve the product name and price at checkout, like restaurant order lines. `users` handles sign-in and roles; `students` remains the order-owner table used by the original procedural SQL, and `user_orders` links a signed-in account to its receipts. This bridge lets older order reports and procedures continue working while the website gains account-scoped features.

| Added module | Main relations | What it supports |
|---|---|---|
| Accounts and recovery | `users`, `user_sessions`, `password_resets` | Role-based accounts, revocable sessions, expiring reset-code hashes |
| Student verification | `verifications` | College ID, gender, and verification status |
| Campus delivery addresses | `locations`, `user_addresses` | Reusable hostel or day-scholar delivery destinations |
| Delivery partner onboarding | `partner_applications`, `partner_slots`, `partner_deliveries` | Partner applications, availability, order assignment state |
| Essentials catalog | `products`, `product_order_items` | Hostel and women’s product catalogs and purchase-time receipt snapshots |
| Shopping features | `cart_items`, `favorites` | Database-backed cart lines and saved outlets/products |
| Privacy settings | `privacy_preferences`, `order_privacy` | User privacy controls and discreet order receipts |
| Reports | `v_user_dashboard`, `v_user_cart_totals`, `v_product_catalog`, `v_partner_application_summary`, `v_order_status_timeline`, `v_complete_order_receipts` | Profile, cart, catalog, partner, timeline, and combined-receipt queries |

## ER to relational model

| Relation | Primary key | Foreign keys / constraints |
|---|---|---|
| `students` | `student_id` | unique email |
| `categories` | `category_id` | unique `category_code` and name |
| `outlets` | `outlet_id` | unique `outlet_code`; rating between 0 and 5 |
| `outlet_categories` | (`outlet_id`, `category_id`) | FKs to outlets and categories |
| `menu_items` | `menu_item_id` | `outlet_id` FK; unique `item_code`; nonnegative price |
| `campus_places` | `place_id` | unique `place_code`; x/y percentages constrained to 0–100 |
| `saved_places` | (`student_id`, `place_id`) | FKs to students and campus places |
| `orders` | `order_id` | unique order code; student and optional campus place FKs; status/payment domains |
| `order_items` | `order_item_id` | order and optional menu-item FKs; positive quantity; price/line-total check |
| `order_status_history` | `status_history_id` | order FK and status domain |

## Normalization and functional dependencies

- **1NF:** Each menu item, category, order line, and status event is a row. Categories are not packed into a JSON or comma-separated column.
- **2NF:** `outlet_categories` and `saved_places` use composite keys and have no non-key facts that depend on only part of a key.
- **3NF:** Outlet details live in `outlets`, category labels in `categories`, and item facts in `menu_items`. A category label is not copied onto every outlet; student contact details are not repeated in every order.
- Example dependencies: `outlet_id → outlet_code, name, rating, is_open`; `menu_item_id → outlet_id, name, price, is_available`; `order_id → order_code, student_id, status`; `student_id → full_name, email, phone`.
- `order_items.item_name` and `unit_price` intentionally snapshot the purchase-time values, so receipts remain accurate after a menu edit. They are historical facts, not live copies of the current menu.

## Use cases to explain

1. **Browse outlets and menus:** find open, highly rated outlets; join them to available menu items.
2. **Place an order:** `sp_place_demo_order` starts a transaction, identifies/creates a student, inserts the order, and calls `sp_add_order_item`.
3. **Validate an order line:** `sp_add_order_item` checks quantity, item availability and outlet status, then reads price from MySQL rather than trusting a browser price.
4. **Maintain totals and status history:** order-item triggers adjust subtotal and total; order triggers automatically write status history.
5. **Report inventory:** a cursor procedure counts menu items per outlet and returns a report result set.
6. **Show receipts and totals:** `v_order_receipts` joins student, order, and order-item snapshots; `fn_order_total` returns an order total.
7. **Plan a prototype campus route:** query campus-place diagram percentages and use the interactive map; these coordinates are not GPS.

## MySQL procedural SQL to demonstrate

| Topic | Included implementation |
|---|---|
| Procedure with input parameters | `sp_place_demo_order`, `sp_add_order_item` |
| Variables and control flow | local variables, `IF`, and loop labels in procedures |
| Cursor and handler | `sp_report_outlet_menu_counts` cursor with `NOT FOUND` handler |
| Exception handling | `SIGNAL SQLSTATE` for invalid items/quantity; `EXIT HANDLER` with rollback and `RESIGNAL` |
| Function | `fn_order_total(order_id)` |
| Triggers | auto-maintain order totals and order-status history |
| Transactions / ACID | demo order commits all rows together; exception rolls it back |
| Views | `v_order_receipts` |
| Keys, checks, indexes | PK/FK/unique/check constraints and secondary indexes in the schema |
| DCL | example `GRANT`/`REVOKE` statements in the use-case sheet |

## Load the database and gather your own evidence

1. Start MySQL Server and open MySQL Workbench.
2. Run [`database/campusgo.sql`](database/campusgo.sql). It creates the clean `campusgo_eval` database, the original ordering schema, added website feature modules, sample catalogs, campus landmarks, reporting views, procedures, function, and triggers.
3. Run [`database/dbms-use-cases.sql`](database/dbms-use-cases.sql) a section at a time. Capture the query and result grid for the cases you choose.
4. Run `CALL sp_place_demo_order('DBMS Demo Student','dbms-demo@example.edu','9876543210','Boys Hostels','upi','i4',2);` to create a reproducible order using the real stored procedure. Capture its result, then query `v_order_receipts` and `order_status_history`.
5. Run `CALL sp_report_outlet_menu_counts();` and explain how the cursor fetches each outlet row and how the `NOT FOUND` handler stops the loop.
6. Run a transaction rollback and confirm the test update was undone. Use only demo names, emails, and phone numbers in screenshots.
7. In the report, number and caption each figure/table and explain what the result demonstrates in your own words.

The query sheet includes filtering, projection, ordering, inner/left/right joins, a MySQL full-outer-join equivalent, grouping, `HAVING`, nested queries, views, metadata, indexes, temporary-table DDL/DML, cursor/function/procedure/trigger use, and DCL examples. MySQL added `INTERSECT` and `EXCEPT` in version 8.0.31; the file marks those optional examples accordingly.

## Viva sequence

Explain the case study, then entities/cardinalities, then the relational mapping and one 3NF choice. Demonstrate a join, the order procedure, the trigger-maintained total/history, the cursor report, and a rollback. Be ready to identify which parts you designed/changed and explain each statement without reading it line by line. If you are working in a group, agree who will explain each section and accurately describe each person's contribution.

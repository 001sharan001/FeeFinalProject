-- CampusGo DBMS evaluation queries for MySQL 8.0.
-- Run campusgo.sql first. Run each block separately and capture your own outputs.
USE campusgo_eval;

-- 1. Selection + projection + ordering: open, high-rated outlets.
SELECT outlet_code,name,rating,estimated_time
FROM outlets
WHERE is_open=TRUE AND rating>=4.2
ORDER BY rating DESC,name;

-- 2. INNER JOIN: menu with outlet names.
SELECT o.name AS outlet,m.name AS item,m.price,m.is_available
FROM outlets o INNER JOIN menu_items m ON m.outlet_id=o.outlet_id
ORDER BY o.name,m.name;

-- 3. LEFT JOIN + aggregate: count menu items for every outlet.
SELECT o.name AS outlet,COUNT(m.menu_item_id) AS item_count
FROM outlets o LEFT JOIN menu_items m ON m.outlet_id=o.outlet_id
GROUP BY o.outlet_id,o.name
HAVING COUNT(m.menu_item_id)>=2
ORDER BY item_count DESC,o.name;

-- 4. RIGHT JOIN: keep all menu rows when viewing from the menu side.
SELECT o.name AS outlet,m.name AS item
FROM outlets o RIGHT JOIN menu_items m ON m.outlet_id=o.outlet_id
ORDER BY o.name,m.name;

-- 5. FULL OUTER JOIN equivalent for MySQL (left join plus unmatched right rows).
SELECT o.name AS outlet,m.name AS item
FROM outlets o LEFT JOIN menu_items m ON m.outlet_id=o.outlet_id
UNION ALL
SELECT o.name AS outlet,m.name AS item
FROM outlets o RIGHT JOIN menu_items m ON m.outlet_id=o.outlet_id
WHERE o.outlet_id IS NULL;

-- 6. Normalized many-to-many category relation.
SELECT c.name AS category,o.name AS outlet
FROM categories c
JOIN outlet_categories oc ON oc.category_id=c.category_id
JOIN outlets o ON o.outlet_id=oc.outlet_id
WHERE c.category_code='cafe'
ORDER BY o.name;

-- 7. Nested query: menu items priced above the average item price.
SELECT name,price FROM menu_items
WHERE price>(SELECT AVG(price) FROM menu_items)
ORDER BY price DESC;

-- 8. GROUP BY + HAVING: count orders and value by status.
SELECT status,COUNT(*) AS order_count,SUM(total) AS order_value
FROM orders GROUP BY status HAVING COUNT(*)>=1 ORDER BY order_count DESC;

-- 9. Set operations (UNION works on MySQL 8.0; INTERSECT/EXCEPT need MySQL 8.0.31+).
SELECT category_code FROM categories WHERE category_code IN ('cafe','veg')
UNION
SELECT category_code FROM categories WHERE category_code IN ('healthy','veg');
-- MySQL 8.0.31+: SELECT category_code FROM categories WHERE category_code IN ('veg','cafe')
-- INTERSECT SELECT category_code FROM categories WHERE category_code IN ('veg','fastfood');
-- MySQL 8.0.31+: SELECT category_code FROM categories WHERE category_code IN ('veg','cafe')
-- EXCEPT SELECT category_code FROM categories WHERE category_code='veg';

-- 10. View: order receipt snapshots after running CALL sp_place_demo_order(...).
SELECT order_code,status,full_name,item_name,quantity,unit_price,line_total,delivery_fee,total
FROM v_order_receipts ORDER BY created_at DESC,order_code,item_name;

-- Update through a simple view inside a transaction, then undo the practice change.
START TRANSACTION;
UPDATE v_open_outlets SET is_open=FALSE WHERE outlet_code='r1';
SELECT outlet_code,name,is_open FROM outlets WHERE outlet_code='r1';
ROLLBACK;

-- 11. Function: calculate the complete stored total for the newest order.
SELECT order_code,fn_order_total(order_id) AS order_total
FROM orders ORDER BY order_id DESC LIMIT 1;

-- 12. Cursor procedure: loops through outlets and returns menu counts.
CALL sp_report_outlet_menu_counts();

-- 13. Trigger: change the newest order's status, then inspect the automatic history event.
-- Replace the status with another allowed ENUM value for a second demonstration.
UPDATE orders SET status='preparing'
WHERE order_id=(SELECT newest.order_id FROM (SELECT order_id FROM orders ORDER BY order_id DESC LIMIT 1) newest);
SELECT o.order_code,h.status,h.note,h.changed_at
FROM orders o JOIN order_status_history h ON h.order_id=o.order_id
ORDER BY h.changed_at DESC LIMIT 10;

-- 14. Campus route prototype data (diagram percentages, not GPS).
SELECT place_code,name,category,x_percent,y_percent FROM campus_places ORDER BY place_id;

-- Demonstrate the student <-> campus place many-to-many relation (idempotent sample).
INSERT INTO saved_places(student_id,place_id,label)
SELECT s.student_id,p.place_id,'My hostel gate'
FROM students s JOIN campus_places p ON p.place_code='boys-hostels'
WHERE s.email='dbms-demo@example.edu'
ON DUPLICATE KEY UPDATE label=VALUES(label);
SELECT s.full_name,p.name,sp.label
FROM saved_places sp JOIN students s ON s.student_id=sp.student_id
JOIN campus_places p ON p.place_id=sp.place_id
WHERE s.email='dbms-demo@example.edu';

-- 15. Metadata and indexes: describe the relational schema and its B-tree indexes.
SELECT table_name,column_name,column_type,is_nullable,column_key
FROM information_schema.columns
WHERE table_schema='campusgo_eval' AND table_name IN ('outlets','menu_items','orders','order_items')
ORDER BY table_name,ordinal_position;
SHOW INDEX FROM orders;
SHOW INDEX FROM order_items;

-- 16. DDL/DML practice using a temporary table; it disappears when this session closes.
CREATE TEMPORARY TABLE dbms_practice_items(item_id INT PRIMARY KEY,item_name VARCHAR(80) NOT NULL);
ALTER TABLE dbms_practice_items ADD unit_price DECIMAL(8,2) NOT NULL DEFAULT 0;
INSERT INTO dbms_practice_items VALUES(1,'Practice item',99.00);
UPDATE dbms_practice_items SET unit_price=89.00 WHERE item_id=1;
SELECT * FROM dbms_practice_items;
DELETE FROM dbms_practice_items WHERE item_id=1;
DROP TEMPORARY TABLE dbms_practice_items;

-- 17. ACID/ROLLBACK demonstration. Run the block together, then verify the payment status stayed unchanged.
-- Replace EVAL-... with an order code returned by sp_place_demo_order.
-- START TRANSACTION;
-- UPDATE orders SET payment_status='paid' WHERE order_code='EVAL-...';
-- SELECT order_code,payment_status FROM orders WHERE order_code='EVAL-...';
-- ROLLBACK;

-- 18. DCL examples for a disposable local database. GRANT/REVOKE are normally run by the DBA.
-- GRANT SELECT ON campusgo_eval.campus_places TO 'campusgo_app'@'127.0.0.1';
-- REVOKE SELECT ON campusgo_eval.campus_places FROM 'campusgo_app'@'127.0.0.1';

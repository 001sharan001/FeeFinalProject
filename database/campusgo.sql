-- CampusGo complete MySQL 8.0 schema and evaluation setup.
-- Run the whole script in MySQL Workbench; it creates a separate campusgo_eval database.
-- Website flow: React -> Node API (server.js) -> this MySQL database.
CREATE DATABASE IF NOT EXISTS campusgo_eval CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE campusgo_eval;

CREATE TABLE IF NOT EXISTS students (
  student_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  phone VARCHAR(10) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS categories (
  category_id SMALLINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  category_code VARCHAR(24) NOT NULL UNIQUE,
  name VARCHAR(60) NOT NULL UNIQUE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS outlets (
  outlet_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  outlet_code VARCHAR(12) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(180) NOT NULL,
  rating DECIMAL(2,1) NOT NULL DEFAULT 0,
  estimated_time VARCHAR(30) NOT NULL,
  is_vegetarian BOOLEAN NOT NULL DEFAULT FALSE,
  theme_color CHAR(7) NOT NULL DEFAULT '#0F6E52',
  image_path VARCHAR(255) NULL,
  is_open BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_outlet_rating CHECK (rating BETWEEN 0 AND 5)
) ENGINE=InnoDB;

-- An outlet can have many categories and a category can describe many outlets.
CREATE TABLE IF NOT EXISTS outlet_categories (
  outlet_id BIGINT UNSIGNED NOT NULL,
  category_id SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (outlet_id, category_id),
  CONSTRAINT fk_outlet_category_outlet FOREIGN KEY (outlet_id) REFERENCES outlets(outlet_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_outlet_category_category FOREIGN KEY (category_id) REFERENCES categories(category_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  INDEX idx_outlet_categories_category (category_id, outlet_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS menu_items (
  menu_item_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  item_code VARCHAR(12) NOT NULL UNIQUE,
  outlet_id BIGINT UNSIGNED NOT NULL,
  name VARCHAR(160) NOT NULL,
  price DECIMAL(10,2) NOT NULL,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_menu_price CHECK (price >= 0),
  CONSTRAINT fk_menu_outlet FOREIGN KEY (outlet_id) REFERENCES outlets(outlet_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  INDEX idx_menu_outlet_available (outlet_id, is_available)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS campus_places (
  place_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  place_code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  category VARCHAR(40) NOT NULL,
  x_percent DECIMAL(5,2) NOT NULL,
  y_percent DECIMAL(5,2) NOT NULL,
  CONSTRAINT chk_place_x CHECK (x_percent BETWEEN 0 AND 100),
  CONSTRAINT chk_place_y CHECK (y_percent BETWEEN 0 AND 100)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS saved_places (
  student_id BIGINT UNSIGNED NOT NULL,
  place_id BIGINT UNSIGNED NOT NULL,
  label VARCHAR(80) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (student_id, place_id),
  CONSTRAINT fk_saved_place_student FOREIGN KEY (student_id) REFERENCES students(student_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_saved_place_place FOREIGN KEY (place_id) REFERENCES campus_places(place_id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS orders (
  order_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_code VARCHAR(24) NOT NULL UNIQUE,
  student_id BIGINT UNSIGNED NOT NULL,
  campus_place_id BIGINT UNSIGNED NULL,
  status ENUM('placed','accepted','preparing','ready','delivered','cancelled') NOT NULL DEFAULT 'placed',
  delivery_room VARCHAR(120) NOT NULL,
  phone VARCHAR(10) NOT NULL,
  instructions VARCHAR(120) NULL,
  payment_method ENUM('upi','cod','wallet') NOT NULL,
  payment_status ENUM('pending','paid','failed','refunded') NOT NULL DEFAULT 'pending',
  subtotal DECIMAL(10,2) NOT NULL DEFAULT 0,
  delivery_fee DECIMAL(10,2) NOT NULL DEFAULT 15.00,
  total DECIMAL(10,2) NOT NULL DEFAULT 15.00,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_order_amounts CHECK (subtotal >= 0 AND delivery_fee >= 0 AND total = subtotal + delivery_fee),
  CONSTRAINT fk_order_student FOREIGN KEY (student_id) REFERENCES students(student_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_order_campus_place FOREIGN KEY (campus_place_id) REFERENCES campus_places(place_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  INDEX idx_orders_student_created (student_id, created_at),
  INDEX idx_orders_status_created (status, created_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS order_items (
  order_item_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL,
  menu_item_id BIGINT UNSIGNED NULL,
  item_name VARCHAR(160) NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  quantity SMALLINT UNSIGNED NOT NULL,
  line_total DECIMAL(10,2) NOT NULL,
  CONSTRAINT chk_order_item_values CHECK (unit_price >= 0 AND quantity > 0 AND line_total = unit_price * quantity),
  CONSTRAINT fk_order_item_order FOREIGN KEY (order_id) REFERENCES orders(order_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_order_item_menu FOREIGN KEY (menu_item_id) REFERENCES menu_items(menu_item_id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  INDEX idx_order_items_order (order_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS order_status_history (
  status_history_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL,
  status ENUM('placed','accepted','preparing','ready','delivered','cancelled') NOT NULL,
  note VARCHAR(255) NULL,
  changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_status_order FOREIGN KEY (order_id) REFERENCES orders(order_id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  INDEX idx_status_order_time (order_id, changed_at)
) ENGINE=InnoDB;

INSERT INTO categories (category_code,name) VALUES
('veg','Vegetarian'),('nonveg','Non-Vegetarian'),('fastfood','Fast Food'),('cafe','Cafe'),('bakery','Bakery'),('healthy','Healthy')
ON DUPLICATE KEY UPDATE name=VALUES(name);

INSERT INTO outlets (outlet_code,name,description,rating,estimated_time,is_vegetarian,theme_color,image_path) VALUES
('r1','Bev Cafe','Cafe · Snacks · Drinks',4.5,'18-22 min',TRUE,'#0F6E52','assets/outlets/bev-cafe.jpg'),
('r2','Speedy Chow','Chinese · Fast Food · Veg',4.5,'20-25 min',TRUE,'#D6483B','assets/outlets/speedy-chow.jpg'),
('r3','House of Kulcha','North Indian · Kulcha',4.6,'12-16 min',TRUE,'#8A5A0F','assets/outlets/house-of-kulcha.jpg'),
('r4','Golzza','Indian Snacks · Chaat',4.6,'15-20 min',TRUE,'#C7841F','assets/outlets/golzza.jpg'),
('r5','Blue Tokai','Coffee · Sandwiches',4.7,'18-22 min',TRUE,'#1E8E5A','assets/outlets/blue-tokai.jpg'),
('r6','South Circle','South Indian · Vegetarian',4.2,'25-30 min',TRUE,'#9C2F26','assets/outlets/south-circle.jpg'),
('r7','Basil','Cafe · Waffles · Drinks',4.5,'10-14 min',TRUE,'#2E6FBB','assets/outlets/basil.jpg'),
('r8','The Cakerie','Cakes · Desserts',4.1,'20-24 min',TRUE,'#0B5340','assets/outlets/the-cakerie.jpg'),
('r9','Panjaab 13','North Indian · Punjabi',4.1,'20-24 min',TRUE,'#0B5340','assets/outlets/panjaab-13.jpg'),
('r10','Dohful','Cookies · Cafe',4.1,'20-24 min',TRUE,'#0B5340','assets/outlets/dohful.jpg'),
('r11','The Healthy Wave','Healthy Food · Salads · Bowls',4.1,'20-24 min',TRUE,'#0B5340','assets/outlets/healthy-wave.jpg'),
('r12','China Box','Chinese · Fast Food',4.1,'20-24 min',FALSE,'#0B5340','assets/outlets/china-box.jpg')
ON DUPLICATE KEY UPDATE name=VALUES(name),description=VALUES(description),rating=VALUES(rating),estimated_time=VALUES(estimated_time),is_vegetarian=VALUES(is_vegetarian),theme_color=VALUES(theme_color),image_path=VALUES(image_path);

INSERT INTO outlet_categories(outlet_id,category_id)
SELECT o.outlet_id,c.category_id FROM (
  SELECT 'r1' outlet_code,'cafe' category_code UNION ALL SELECT 'r2','veg' UNION ALL SELECT 'r2','fastfood' UNION ALL
  SELECT 'r3','veg' UNION ALL SELECT 'r4','veg' UNION ALL SELECT 'r4','fastfood' UNION ALL SELECT 'r5','cafe' UNION ALL
  SELECT 'r6','veg' UNION ALL SELECT 'r7','cafe' UNION ALL SELECT 'r8','bakery' UNION ALL SELECT 'r8','veg' UNION ALL
  SELECT 'r9','veg' UNION ALL SELECT 'r10','bakery' UNION ALL SELECT 'r10','cafe' UNION ALL SELECT 'r10','veg' UNION ALL
  SELECT 'r11','healthy' UNION ALL SELECT 'r11','veg' UNION ALL SELECT 'r12','fastfood' UNION ALL SELECT 'r12','nonveg'
) seed JOIN outlets o ON o.outlet_code=seed.outlet_code
JOIN categories c ON c.category_code=seed.category_code
ON DUPLICATE KEY UPDATE category_id=VALUES(category_id);

INSERT INTO campus_places(place_code,name,category,x_percent,y_percent) VALUES
('main-gate','Main Gate','Gate',7,28),
('north-academic','North Academic Cluster','Academic',27,26),
('alpha-zone','Alpha Zone','Green area',22,39),
('central-academic','Central Academic Cluster','Academic',41,34),
('beta-zone','Beta Zone','Green area',35,45),
('business-school','Chitkara Business School','Academic',29,49),
('cricket-ground','Cricket Ground','Sports',50,41),
('boys-hostels','Boys Hostels','Residential',57,24),
('girls-hostels','Girls Hostels','Residential',67,42),
('sports-arena','Sports Arena','Sports',19,59),
('outdoor-court','Outdoor Sports Court','Sports',27,68),
('swimming-pool','Swimming Pool','Sports',30,70),
('seminar-halls','Seminar Halls','Seminar halls',38,66),
('central-food','Central Food Area','Food areas',44,54),
('east-entrance','East Entrance','Gate',93,38)
ON DUPLICATE KEY UPDATE name=VALUES(name),category=VALUES(category),x_percent=VALUES(x_percent),y_percent=VALUES(y_percent);

INSERT INTO menu_items (item_code,outlet_id,name,price,is_available)
SELECT seed.item_code,o.outlet_id,seed.name,seed.price,seed.is_available
FROM (
  SELECT 'i1' item_code,'r1' outlet_code,'Haldiram Takatak' name,25.00 price,TRUE is_available UNION ALL SELECT 'i2','r1','Fun Flip Puff',30,TRUE UNION ALL SELECT 'i3','r1','Mazza',40,TRUE UNION ALL
  SELECT 'i4','r2','Veg Manchurian Dry',189.52,TRUE UNION ALL SELECT 'i5','r2','Shanghai Veg Spring Roll',133.33,TRUE UNION ALL SELECT 'i6','r2','Veg Manchurian Fried Rice',284,FALSE UNION ALL
  SELECT 'i7','r3','Aloo Kulcha',130,TRUE UNION ALL SELECT 'i8','r3','Gobhi Matar Kulcha',170,TRUE UNION ALL SELECT 'i9','r3','Aloo Chur Chur Kulcha',160,TRUE UNION ALL
  SELECT 'i10','r4','Chaat Platter',149,TRUE UNION ALL SELECT 'i11','r4','Tikki Chaat',89,TRUE UNION ALL SELECT 'i12','r4','Palak Patta Chaat',99,FALSE UNION ALL
  SELECT 'i13','r5','Latte',99,TRUE UNION ALL SELECT 'i14','r5','Cascara & Hibiscus',122,TRUE UNION ALL SELECT 'i15','r5','Tomato Stracciatella Sandwich',370,TRUE UNION ALL
  SELECT 'i16','r6','Idly with Chutney',75.24,TRUE UNION ALL SELECT 'i17','r6','Masala Dosa',103.81,FALSE UNION ALL SELECT 'i18','r6','Mix Veg Uttapam',151.43,TRUE UNION ALL
  SELECT 'i19','r7','Nutella Waffle',120,TRUE UNION ALL SELECT 'i20','r7','Oreo Milkshake',100,TRUE UNION ALL SELECT 'i21','r7','Iced Americano',80,FALSE UNION ALL
  SELECT 'i22','r8','Biscoff Cake Half Kg',560,TRUE UNION ALL SELECT 'i23','r8','Chocolate Praline One Kg',1046.67,TRUE UNION ALL SELECT 'i24','r8','Red Velvet Half Kg',503.81,TRUE UNION ALL
  SELECT 'i25','r9','Gravy with 2 Butter Naan',132.38,TRUE UNION ALL SELECT 'i26','r9','Paneer Tikka Makhani',122.86,TRUE UNION ALL SELECT 'i27','r9','Rajma Masala (200 g)',79,TRUE UNION ALL
  SELECT 'i28','r10','Choco Brownie Cookie',75,TRUE UNION ALL SELECT 'i29','r10','Cappuccino',100,TRUE UNION ALL SELECT 'i30','r10','Hot Chocolate',180,TRUE UNION ALL
  SELECT 'i31','r11','Toasted Paneer Salad',144,TRUE UNION ALL SELECT 'i32','r11','Rice Bowl',144,TRUE UNION ALL SELECT 'i33','r11','Aloo Tikki Wrap',99,TRUE UNION ALL
  SELECT 'i34','r12','Chicken Fried Rice',130,TRUE UNION ALL SELECT 'i35','r12','White Sauce Pasta',150,TRUE UNION ALL SELECT 'i36','r12','Spring Rolls',90,TRUE
) seed JOIN outlets o ON o.outlet_code=seed.outlet_code
ON DUPLICATE KEY UPDATE outlet_id=VALUES(outlet_id),name=VALUES(name),price=VALUES(price),is_available=VALUES(is_available);


DELIMITER $$

DROP TRIGGER IF EXISTS trg_order_items_after_insert$$
CREATE TRIGGER trg_order_items_after_insert AFTER INSERT ON order_items FOR EACH ROW
BEGIN
  UPDATE orders o SET
    o.subtotal=o.subtotal+NEW.line_total,
    o.total=o.total+NEW.line_total
  WHERE o.order_id=NEW.order_id;
END$$

DROP TRIGGER IF EXISTS trg_order_items_after_update$$
CREATE TRIGGER trg_order_items_after_update AFTER UPDATE ON order_items FOR EACH ROW
BEGIN
  IF NEW.order_id <> OLD.order_id THEN
    UPDATE orders o SET
      o.subtotal=o.subtotal-OLD.line_total,
      o.total=o.total-OLD.line_total
    WHERE o.order_id=OLD.order_id;
    UPDATE orders o SET
      o.subtotal=o.subtotal+NEW.line_total,
      o.total=o.total+NEW.line_total
    WHERE o.order_id=NEW.order_id;
  ELSE
    UPDATE orders o SET
      o.subtotal=o.subtotal-OLD.line_total+NEW.line_total,
      o.total=o.total-OLD.line_total+NEW.line_total
    WHERE o.order_id=NEW.order_id;
  END IF;
END$$

DROP TRIGGER IF EXISTS trg_order_items_after_delete$$
CREATE TRIGGER trg_order_items_after_delete AFTER DELETE ON order_items FOR EACH ROW
BEGIN
  UPDATE orders o SET
    o.subtotal=o.subtotal-OLD.line_total,
    o.total=o.total-OLD.line_total
  WHERE o.order_id=OLD.order_id;
END$$

DROP TRIGGER IF EXISTS trg_orders_after_insert$$
CREATE TRIGGER trg_orders_after_insert AFTER INSERT ON orders FOR EACH ROW
BEGIN
  INSERT INTO order_status_history(order_id,status,note) VALUES(NEW.order_id,NEW.status,'Order created');
END$$

DROP TRIGGER IF EXISTS trg_orders_after_update$$
CREATE TRIGGER trg_orders_after_update AFTER UPDATE ON orders FOR EACH ROW
BEGIN
  IF NEW.status <> OLD.status THEN
    INSERT INTO order_status_history(order_id,status,note) VALUES(NEW.order_id,NEW.status,'Order status changed');
  END IF;
END$$

DROP FUNCTION IF EXISTS fn_order_total$$
CREATE FUNCTION fn_order_total(p_order_id BIGINT UNSIGNED)
RETURNS DECIMAL(10,2)
READS SQL DATA
BEGIN
  DECLARE v_total DECIMAL(10,2) DEFAULT 0;
  SELECT COALESCE(MAX(total),0) INTO v_total FROM orders WHERE order_id=p_order_id;
  RETURN v_total;
END$$

DROP PROCEDURE IF EXISTS sp_add_order_item$$
CREATE PROCEDURE sp_add_order_item(
  IN p_order_id BIGINT UNSIGNED,
  IN p_item_code VARCHAR(12),
  IN p_quantity SMALLINT UNSIGNED
)
BEGIN
  DECLARE v_menu_item_id BIGINT UNSIGNED DEFAULT NULL;
  DECLARE v_item_name VARCHAR(160) DEFAULT NULL;
  DECLARE v_price DECIMAL(10,2) DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_menu_item_id=NULL;

  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 50 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Quantity must be between 1 and 50';
  END IF;

  SELECT m.menu_item_id,m.name,m.price
    INTO v_menu_item_id,v_item_name,v_price
    FROM menu_items m JOIN outlets o ON o.outlet_id=m.outlet_id
   WHERE m.item_code=p_item_code AND m.is_available=TRUE AND o.is_open=TRUE
   FOR UPDATE;

  IF v_menu_item_id IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='Menu item is unavailable or its outlet is closed';
  END IF;

  INSERT INTO order_items(order_id,menu_item_id,item_name,unit_price,quantity,line_total)
  VALUES(p_order_id,v_menu_item_id,v_item_name,v_price,p_quantity,v_price*p_quantity);
END$$

DROP PROCEDURE IF EXISTS sp_place_demo_order$$
CREATE PROCEDURE sp_place_demo_order(
  IN p_full_name VARCHAR(120),
  IN p_email VARCHAR(254),
  IN p_phone VARCHAR(10),
  IN p_delivery_room VARCHAR(120),
  IN p_payment_method VARCHAR(10),
  IN p_item_code VARCHAR(12),
  IN p_quantity SMALLINT UNSIGNED
)
BEGIN
  DECLARE v_student_id BIGINT UNSIGNED;
  DECLARE v_order_id BIGINT UNSIGNED;
  DECLARE v_order_code VARCHAR(24);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  INSERT INTO students(full_name,email,phone) VALUES(p_full_name,p_email,p_phone)
  ON DUPLICATE KEY UPDATE student_id=LAST_INSERT_ID(student_id),full_name=VALUES(full_name),phone=VALUES(phone);
  SET v_student_id=LAST_INSERT_ID();
  SET v_order_code=CONCAT('EVAL-',DATE_FORMAT(NOW(),'%y%m%d%H%i%s'),LPAD(FLOOR(RAND()*10000),4,'0'));

  INSERT INTO orders(order_code,student_id,delivery_room,phone,payment_method,subtotal,delivery_fee,total)
  VALUES(v_order_code,v_student_id,p_delivery_room,p_phone,p_payment_method,0,15,15);
  SET v_order_id=LAST_INSERT_ID();
  CALL sp_add_order_item(v_order_id,p_item_code,p_quantity);
  COMMIT;

  SELECT order_code,status,subtotal,delivery_fee,total FROM orders WHERE order_id=v_order_id;
END$$

DROP PROCEDURE IF EXISTS sp_report_outlet_menu_counts$$
CREATE PROCEDURE sp_report_outlet_menu_counts()
BEGIN
  DECLARE v_done BOOLEAN DEFAULT FALSE;
  DECLARE v_code VARCHAR(12);
  DECLARE v_name VARCHAR(120);
  DECLARE v_total INT DEFAULT 0;
  DECLARE v_available INT DEFAULT 0;
  DECLARE outlet_cursor CURSOR FOR
    SELECT o.outlet_code,o.name,COUNT(m.menu_item_id),COALESCE(SUM(m.is_available=TRUE),0)
      FROM outlets o LEFT JOIN menu_items m ON m.outlet_id=o.outlet_id
     GROUP BY o.outlet_id,o.outlet_code,o.name ORDER BY o.name;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done=TRUE;

  DROP TEMPORARY TABLE IF EXISTS tmp_outlet_menu_report;
  CREATE TEMPORARY TABLE tmp_outlet_menu_report(
    outlet_code VARCHAR(12) PRIMARY KEY,
    outlet_name VARCHAR(120) NOT NULL,
    total_items INT NOT NULL,
    available_items INT NOT NULL
  );
  OPEN outlet_cursor;
  read_loop: LOOP
    FETCH outlet_cursor INTO v_code,v_name,v_total,v_available;
    IF v_done THEN LEAVE read_loop; END IF;
    INSERT INTO tmp_outlet_menu_report VALUES(v_code,v_name,v_total,v_available);
  END LOOP;
  CLOSE outlet_cursor;
  SELECT * FROM tmp_outlet_menu_report ORDER BY outlet_name;
  DROP TEMPORARY TABLE tmp_outlet_menu_report;
END$$

DELIMITER ;

CREATE OR REPLACE VIEW v_order_receipts AS
SELECT o.order_code,o.status,o.created_at,s.full_name,s.email,
       oi.item_name,oi.quantity,oi.unit_price,oi.line_total,o.delivery_fee,o.total
  FROM orders o JOIN students s ON s.student_id=o.student_id
  JOIN order_items oi ON oi.order_id=o.order_id;

-- A simple updatable view for practicing UPDATE through a view.
CREATE OR REPLACE VIEW v_open_outlets AS
SELECT outlet_id,outlet_code,name,is_open FROM outlets WHERE is_open=TRUE;

-- DBMS evaluation query examples: run these after the script has loaded.
-- SELECT o.name,m.name,m.price FROM outlets o INNER JOIN menu_items m USING(outlet_id) ORDER BY o.name,m.name;
-- SELECT o.name,COUNT(m.menu_item_id) item_count FROM outlets o LEFT JOIN menu_items m USING(outlet_id) GROUP BY o.outlet_id,o.name HAVING COUNT(m.menu_item_id)>=2;
-- SELECT category_code,name FROM categories WHERE category_code='cafe' UNION SELECT category_code,name FROM categories WHERE category_code='veg';
-- SELECT * FROM v_order_receipts;
-- CALL sp_report_outlet_menu_counts();
-- CALL sp_place_demo_order('DBMS Demo Student','dbms-demo@example.edu','9876543210','Boys Hostels','upi','i4',2);
-- SELECT fn_order_total(order_id) FROM orders ORDER BY order_id DESC LIMIT 1;

-- ---------------------------------------------------------------------------
-- Account, essentials, partner, cart, favorites, and privacy feature modules.
-- These extend the existing API schema without renaming tables it already uses.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS users (
  user_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('student','teacher','delivery','admin') NOT NULL DEFAULT 'student',
  staff_id VARCHAR(30) NULL UNIQUE,
  account_status ENUM('active','suspended','closed') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_sessions (
  session_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  token_hash CHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_user_session_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_user_sessions_user_expiry (user_id, expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS verifications (
  user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  college_id VARCHAR(30) NOT NULL UNIQUE,
  gender ENUM('female','male','other','prefer_not_to_say') NOT NULL,
  id_photo_path VARCHAR(255) NULL,
  verification_status ENUM('pending','verified','rejected') NOT NULL DEFAULT 'pending',
  verified_at DATETIME NULL,
  reviewed_at DATETIME NULL,
  CONSTRAINT fk_verification_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS password_resets (
  reset_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  otp_salt CHAR(32) NOT NULL,
  otp_hash CHAR(64) NOT NULL,
  reset_token_hash CHAR(64) NULL,
  expires_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_password_reset_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_password_reset_user_expiry (user_id, expires_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS locations (
  location_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  lane ENUM('hostel','dayscholar') NOT NULL,
  name VARCHAR(120) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE KEY uq_location_lane_name (lane,name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_addresses (
  address_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  location_id BIGINT UNSIGNED NOT NULL,
  floor VARCHAR(30) NOT NULL,
  room VARCHAR(30) NOT NULL,
  label VARCHAR(50) NULL,
  notes VARCHAR(255) NULL,
  free_period VARCHAR(40) NULL,
  is_default BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_user_address_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_user_address_location FOREIGN KEY (location_id) REFERENCES locations(location_id) ON DELETE RESTRICT,
  INDEX idx_user_addresses_default (user_id,is_default)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS partner_applications (
  application_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  college_id VARCHAR(30) NOT NULL,
  phone CHAR(10) NOT NULL,
  id_photo_path VARCHAR(255) NULL,
  status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  reviewer_note VARCHAR(255) NULL,
  submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at DATETIME NULL,
  CONSTRAINT fk_partner_application_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_partner_application_status (status,submitted_at),
  INDEX idx_partner_application_user (user_id,submitted_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS partner_slots (
  application_id BIGINT UNSIGNED NOT NULL,
  slot ENUM('morning','lunch','afternoon','evening') NOT NULL,
  PRIMARY KEY (application_id,slot),
  CONSTRAINT fk_partner_slot_application FOREIGN KEY (application_id) REFERENCES partner_applications(application_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS products (
  product_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  product_code VARCHAR(12) NOT NULL UNIQUE,
  section ENUM('hostel','womens') NOT NULL,
  category VARCHAR(30) NOT NULL,
  name VARCHAR(160) NOT NULL,
  tags VARCHAR(180) NULL,
  price DECIMAL(10,2) NOT NULL,
  image_path VARCHAR(255) NULL,
  icon_code VARCHAR(60) NULL,
  theme_tone VARCHAR(20) NULL,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_product_price CHECK (price >= 0),
  INDEX idx_products_section_category_available (section,category,is_available)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS cart_items (
  cart_item_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  menu_item_id BIGINT UNSIGNED NULL,
  product_id BIGINT UNSIGNED NULL,
  quantity SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  added_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_cart_item_source CHECK ((menu_item_id IS NULL) <> (product_id IS NULL)),
  CONSTRAINT chk_cart_item_quantity CHECK (quantity BETWEEN 1 AND 50),
  CONSTRAINT fk_cart_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_cart_menu_item FOREIGN KEY (menu_item_id) REFERENCES menu_items(menu_item_id) ON DELETE CASCADE,
  CONSTRAINT fk_cart_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE CASCADE,
  UNIQUE KEY uq_cart_user_menu_item (user_id,menu_item_id),
  UNIQUE KEY uq_cart_user_product (user_id,product_id),
  INDEX idx_cart_user (user_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS favorites (
  favorite_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  outlet_id BIGINT UNSIGNED NULL,
  product_id BIGINT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT chk_favorite_target CHECK ((outlet_id IS NULL) <> (product_id IS NULL)),
  CONSTRAINT fk_favorite_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_favorite_outlet FOREIGN KEY (outlet_id) REFERENCES outlets(outlet_id) ON DELETE CASCADE,
  CONSTRAINT fk_favorite_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE CASCADE,
  UNIQUE KEY uq_favorite_user_outlet (user_id,outlet_id),
  UNIQUE KEY uq_favorite_user_product (user_id,product_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS privacy_preferences (
  user_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  discreet BOOLEAN NOT NULL DEFAULT TRUE,
  hide_history BOOLEAN NOT NULL DEFAULT TRUE,
  silent BOOLEAN NOT NULL DEFAULT FALSE,
  trusted_contact BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_privacy_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS partner_deliveries (
  order_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  application_id BIGINT UNSIGNED NULL,
  status ENUM('unassigned','assigned','picked_up','on_the_way','arrived','cancelled') NOT NULL DEFAULT 'unassigned',
  assigned_at DATETIME NULL,
  picked_up_at DATETIME NULL,
  arrived_at DATETIME NULL,
  CONSTRAINT fk_partner_delivery_order FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE,
  CONSTRAINT fk_partner_delivery_application FOREIGN KEY (application_id) REFERENCES partner_applications(application_id) ON DELETE SET NULL,
  INDEX idx_partner_delivery_status (status,assigned_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS product_order_items (
  product_order_item_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_id BIGINT UNSIGNED NOT NULL,
  product_id BIGINT UNSIGNED NULL,
  product_code VARCHAR(12) NULL,
  item_name VARCHAR(160) NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  quantity SMALLINT UNSIGNED NOT NULL,
  line_total DECIMAL(10,2) NOT NULL,
  CONSTRAINT chk_product_order_values CHECK (unit_price >= 0 AND quantity > 0 AND line_total = unit_price * quantity),
  CONSTRAINT fk_product_order_order FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE,
  CONSTRAINT fk_product_order_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE SET NULL,
  INDEX idx_product_order_items_order (order_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS order_privacy (
  order_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  is_discreet BOOLEAN NOT NULL DEFAULT FALSE,
  CONSTRAINT fk_order_privacy_order FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_orders (
  order_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  user_id BIGINT UNSIGNED NOT NULL,
  CONSTRAINT fk_user_order_order FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE,
  CONSTRAINT fk_user_order_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
  INDEX idx_user_orders_user (user_id,order_id)
) ENGINE=InnoDB;

INSERT INTO locations(lane,name) VALUES
('hostel','Aravali Hostel (Boys)'),('hostel','Nilgiri Hostel (Boys)'),('hostel','Shivalik Hostel (Girls)'),
('hostel','Vindhya Hostel (Girls)'),('hostel','Satpura PG Block'),('dayscholar','Block A — Engineering'),
('dayscholar','Block B — Sciences'),('dayscholar','Block C — Management'),('dayscholar','Central Library'),
('dayscholar','Faculty & Admin Block')
ON DUPLICATE KEY UPDATE is_active=TRUE;

INSERT INTO products(product_code,section,category,name,tags,price,image_path,icon_code,theme_tone) VALUES
('h1','hostel','toiletries','Toothpaste + Toothbrush Combo','Toiletries · Travel size',89,'assets/hostel-essentials/toothpaste-toothbrush.jpg','fa-tooth','mint'),
('h2','hostel','toiletries','Shampoo Sachet Pack (6x)','Toiletries · Anti-dandruff',60,'assets/hostel-essentials/shampoo-sachets.jpg','fa-pump-soap','blue'),
('h3','hostel','toiletries','Detergent Bar (2-pack)','Toiletries · Laundry',45,'assets/hostel-essentials/detergent-bar.jpg','fa-soap','peach'),
('h4','hostel','stationery','A4 Ruled Notebook (200 pages)','Stationery · Single-line',65,'assets/hostel-essentials/notebook.jpg','fa-book','blue'),
('h5','hostel','stationery','Gel Pen Set (5 pcs)','Stationery · Blue & black',55,'assets/hostel-essentials/gel-pens.jpg','fa-pen','lilac'),
('h6','hostel','bedding','Bedsheet + Pillow Cover Set','Bedding · Single bed',349,'assets/hostel-essentials/bedsheet-pillow.jpg','fa-bed','mint'),
('h7','hostel','bedding','Warm Blanket (Single)','Bedding · Fleece',599,'assets/hostel-essentials/blanket.jpg','fa-bed','peach'),
('h8','hostel','snacks','Instant Noodles (Pack of 6)','Snacks · Masala',84,'assets/hostel-essentials/instant-noodles.jpg','fa-bowl-food','peach'),
('h9','hostel','snacks','Assorted Biscuits Combo','Snacks · 6 packs',110,'assets/hostel-essentials/biscuits.jpg','fa-cookie-bite','lilac'),
('h10','hostel','electronics','Extension Board (4-socket)','Electronics · Surge protected',249,'assets/hostel-essentials/extension-board.jpg','fa-plug','blue'),
('h11','hostel','electronics','USB Study Lamp','Electronics · 3 brightness levels',299,'assets/hostel-essentials/study-lamp.jpg','fa-lightbulb','peach'),
('h12','hostel','toiletries','Bucket + Mug Set','Toiletries · 16L bucket',199,'assets/hostel-essentials/bucket-mug.jpg','fa-bucket','blue'),
('w1','womens','period','Ultra-Thin Sanitary Pads (Pack of 20)','Period Care · Regular flow',145,NULL,'fa-droplet','rose'),
('w2','womens','period','Organic Cotton Tampons (Pack of 16)','Period Care · Applicator-free',190,NULL,'fa-spa','lilac'),
('w3','womens','period','Reusable Menstrual Cup','Period Care · Eco-friendly',399,NULL,'fa-leaf','mint'),
('w4','womens','wellness','Menstrual Cramp Relief Patches','Wellness · Heat patch, 4-pack',120,NULL,'fa-heart-pulse','peach'),
('w5','womens','hygiene','pH-Balanced Intimate Wash','Hygiene · 150ml',175,NULL,'fa-pump-soap','blue'),
('w6','womens','hygiene','Flushable Intimate Wipes','Hygiene · Pack of 30',99,NULL,'fa-hand-sparkles','mint'),
('w7','womens','safety','Personal Safety Alarm Keychain','Safety · 130dB siren',249,NULL,'fa-shield-heart','lilac'),
('w8','womens','wellness','Calming Herbal Tea (Cramp Relief)','Wellness · 20 sachets',160,NULL,'fa-mug-hot','peach')
ON DUPLICATE KEY UPDATE section=VALUES(section),category=VALUES(category),name=VALUES(name),tags=VALUES(tags),price=VALUES(price),image_path=VALUES(image_path),icon_code=VALUES(icon_code),theme_tone=VALUES(theme_tone),is_available=TRUE;

INSERT INTO privacy_preferences(user_id) SELECT user_id FROM users
ON DUPLICATE KEY UPDATE user_id=VALUES(user_id);

CREATE OR REPLACE VIEW v_product_catalog AS
SELECT product_code,section,category,name,tags,price,image_path,icon_code,theme_tone,is_available
FROM products;

CREATE OR REPLACE VIEW v_partner_application_summary AS
SELECT a.application_id,a.user_id,u.full_name,u.email,a.college_id,a.phone,a.status,a.submitted_at,
       GROUP_CONCAT(s.slot ORDER BY FIELD(s.slot,'morning','lunch','afternoon','evening')) AS slots
FROM partner_applications a JOIN users u ON u.user_id=a.user_id
LEFT JOIN partner_slots s ON s.application_id=a.application_id
GROUP BY a.application_id,a.user_id,u.full_name,u.email,a.college_id,a.phone,a.status,a.submitted_at;

-- One-row account summary for profile/admin dashboards (subqueries avoid join fan-out).
CREATE OR REPLACE VIEW v_user_dashboard AS
SELECT u.user_id,u.full_name,u.email,u.role,u.account_status,u.created_at,
       v.college_id,v.gender,v.verification_status,
       (SELECT CONCAT(l.name,' · Floor ',a.floor,' · Room ',a.room)
          FROM user_addresses a JOIN locations l ON l.location_id=a.location_id
         WHERE a.user_id=u.user_id ORDER BY a.is_default DESC,a.address_id LIMIT 1) AS default_address,
       COALESCE(pp.discreet,TRUE) AS discreet_orders,
       COALESCE(pp.hide_history,TRUE) AS hide_order_history,
       COALESCE(pp.silent,FALSE) AS silent_mode,
       COALESCE(pp.trusted_contact,FALSE) AS trusted_contact
  FROM users u
  LEFT JOIN verifications v ON v.user_id=u.user_id
  LEFT JOIN privacy_preferences pp ON pp.user_id=u.user_id;

-- Cart subtotal per user across both restaurant menu items and essentials products.
CREATE OR REPLACE VIEW v_user_cart_totals AS
SELECT ci.user_id,COUNT(*) AS distinct_items,SUM(ci.quantity) AS item_count,
       SUM(ci.quantity*COALESCE(mi.price,p.price)) AS subtotal
  FROM cart_items ci
  LEFT JOIN menu_items mi ON mi.menu_item_id=ci.menu_item_id
  LEFT JOIN products p ON p.product_id=ci.product_id
 GROUP BY ci.user_id;

-- Order status audit is available as a direct reporting view.
CREATE OR REPLACE VIEW v_order_status_timeline AS
SELECT o.order_code,o.status AS current_status,h.status AS historical_status,
       h.note,h.changed_at,s.full_name,s.email
  FROM orders o
  JOIN students s ON s.student_id=o.student_id
  JOIN order_status_history h ON h.order_id=o.order_id;

CREATE OR REPLACE VIEW v_complete_order_receipts AS
SELECT o.order_code,o.status,o.created_at,s.full_name,s.email,
       oi.item_name,oi.quantity,oi.unit_price,oi.line_total,o.delivery_fee,o.total,
       COALESCE(op.is_discreet,FALSE) AS is_discreet
  FROM orders o JOIN students s ON s.student_id=o.student_id
  JOIN order_items oi ON oi.order_id=o.order_id
  LEFT JOIN order_privacy op ON op.order_id=o.order_id
UNION ALL
SELECT o.order_code,o.status,o.created_at,s.full_name,s.email,
       poi.item_name,poi.quantity,poi.unit_price,poi.line_total,o.delivery_fee,o.total,
       COALESCE(op.is_discreet,FALSE) AS is_discreet
  FROM orders o JOIN students s ON s.student_id=o.student_id
  JOIN product_order_items poi ON poi.order_id=o.order_id
  LEFT JOIN order_privacy op ON op.order_id=o.order_id;

DELIMITER $$
DROP TRIGGER IF EXISTS trg_product_order_items_after_insert$$
CREATE TRIGGER trg_product_order_items_after_insert AFTER INSERT ON product_order_items FOR EACH ROW
BEGIN
  UPDATE orders SET subtotal=subtotal+NEW.line_total,total=total+NEW.line_total WHERE order_id=NEW.order_id;
END$$

DROP TRIGGER IF EXISTS trg_product_order_items_after_update$$
CREATE TRIGGER trg_product_order_items_after_update AFTER UPDATE ON product_order_items FOR EACH ROW
BEGIN
  IF NEW.order_id <> OLD.order_id THEN
    UPDATE orders SET subtotal=subtotal-OLD.line_total,total=total-OLD.line_total WHERE order_id=OLD.order_id;
    UPDATE orders SET subtotal=subtotal+NEW.line_total,total=total+NEW.line_total WHERE order_id=NEW.order_id;
  ELSE
    UPDATE orders SET subtotal=subtotal-OLD.line_total+NEW.line_total,total=total-OLD.line_total+NEW.line_total WHERE order_id=NEW.order_id;
  END IF;
END$$

DROP TRIGGER IF EXISTS trg_product_order_items_after_delete$$
CREATE TRIGGER trg_product_order_items_after_delete AFTER DELETE ON product_order_items FOR EACH ROW
BEGIN
  UPDATE orders SET subtotal=subtotal-OLD.line_total,total=total-OLD.line_total WHERE order_id=OLD.order_id;
END$$
DELIMITER ;

-- DBMS evaluation queries (run individually after creating the schema):
-- 1. Full student account, verification, saved default address, and privacy state:
--    SELECT * FROM v_user_dashboard ORDER BY created_at DESC;
-- 2. Browse essentials catalog by section and availability:
--    SELECT * FROM v_product_catalog WHERE section='hostel' AND is_available=TRUE;
-- 3. Review a delivery partner's submitted slots and application state:
--    SELECT * FROM v_partner_application_summary ORDER BY submitted_at DESC;
-- 4. See active cart totals for every signed-up user:
--    SELECT u.email,c.item_count,c.distinct_items,c.subtotal FROM v_user_cart_totals c JOIN users u USING(user_id);
-- 5. Audit status changes for one order:
--    SELECT * FROM v_order_status_timeline WHERE order_code='CG-REPLACE-ME' ORDER BY changed_at;
-- 6. Produce a receipt with discreet-order flag:
--    SELECT * FROM v_complete_order_receipts WHERE order_code='CG-REPLACE-ME';

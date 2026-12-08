-- CampusGo relational database: run the whole file in MySQL Workbench.
-- Tables are normalized around outlets, menu items, students, orders and order lines.
CREATE DATABASE IF NOT EXISTS campusgo CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE campusgo;

CREATE TABLE IF NOT EXISTS students (
  student_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL UNIQUE,
  phone VARCHAR(10) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS outlets (
  outlet_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  outlet_code VARCHAR(12) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  description VARCHAR(180) NOT NULL,
  categories JSON NOT NULL,
  rating DECIMAL(2,1) NOT NULL DEFAULT 0,
  estimated_time VARCHAR(30) NOT NULL,
  is_vegetarian BOOLEAN NOT NULL DEFAULT FALSE,
  theme_color CHAR(7) NOT NULL DEFAULT '#0F6E52',
  image_path VARCHAR(255) NULL,
  is_open BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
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

CREATE TABLE IF NOT EXISTS orders (
  order_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  order_code VARCHAR(24) NOT NULL UNIQUE,
  student_id BIGINT UNSIGNED NOT NULL,
  status ENUM('placed','accepted','preparing','ready','delivered','cancelled') NOT NULL DEFAULT 'placed',
  delivery_room VARCHAR(120) NOT NULL,
  phone VARCHAR(10) NOT NULL,
  instructions VARCHAR(120) NULL,
  payment_method ENUM('upi','cod','wallet') NOT NULL,
  payment_status ENUM('pending','paid','failed','refunded') NOT NULL DEFAULT 'pending',
  subtotal DECIMAL(10,2) NOT NULL,
  delivery_fee DECIMAL(10,2) NOT NULL DEFAULT 15.00,
  total DECIMAL(10,2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_order_amounts CHECK (subtotal >= 0 AND delivery_fee >= 0 AND total = subtotal + delivery_fee),
  CONSTRAINT fk_order_student FOREIGN KEY (student_id) REFERENCES students(student_id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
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

-- Keep one latest GPS fix per order for the two-device live tracking demo.
CREATE TABLE IF NOT EXISTS driver_locations (
  order_id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
  origin_latitude DECIMAL(10, 7) NULL,
  origin_longitude DECIMAL(10, 7) NULL,
  latitude DECIMAL(10, 7) NULL,
  longitude DECIMAL(10, 7) NULL,
  accuracy_m DECIMAL(8, 2) NULL,
  speed_mps DECIMAL(8, 3) NULL,
  heading_deg DECIMAL(7, 2) NULL,
  is_sharing BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_location_order FOREIGN KEY (order_id) REFERENCES orders(order_id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB;

-- Seed the current demo menu once. Re-running the schema updates outlet details
-- and item availability/prices without creating duplicate rows.
INSERT INTO outlets (outlet_code,name,description,categories,rating,estimated_time,is_vegetarian,theme_color,image_path) VALUES
('r1','Bev Cafe','Cafe · Snacks · Drinks',JSON_ARRAY('cafe'),4.5,'18-22 min',TRUE,'#0F6E52','assets/outlets/bev-cafe.jpg'),
('r2','Speedy Chow','Chinese · Fast Food · Veg',JSON_ARRAY('veg','fastfood'),4.5,'20-25 min',TRUE,'#D6483B','assets/outlets/speedy-chow.jpg'),
('r3','House of Kulcha','North Indian · Kulcha',JSON_ARRAY('veg'),4.6,'12-16 min',TRUE,'#8A5A0F','assets/outlets/house-of-kulcha.jpg'),
('r4','Golzza','Indian Snacks · Chaat',JSON_ARRAY('veg','fastfood'),4.6,'15-20 min',TRUE,'#C7841F','assets/outlets/golzza.jpg'),
('r5','Blue Tokai','Coffee · Sandwiches',JSON_ARRAY('cafe'),4.7,'18-22 min',TRUE,'#1E8E5A','assets/outlets/blue-tokai.jpg'),
('r6','South Circle','South Indian · Vegetarian',JSON_ARRAY('veg'),4.2,'25-30 min',TRUE,'#9C2F26','assets/outlets/south-circle.jpg'),
('r7','Basil','Cafe · Waffles · Drinks',JSON_ARRAY('cafe'),4.5,'10-14 min',TRUE,'#2E6FBB','assets/outlets/basil.jpg'),
('r8','The Cakerie','Cakes · Desserts',JSON_ARRAY('bakery','veg'),4.1,'20-24 min',TRUE,'#0B5340','assets/outlets/the-cakerie.jpg'),
('r9','Panjaab 13','North Indian · Punjabi',JSON_ARRAY('veg'),4.1,'20-24 min',TRUE,'#0B5340','assets/outlets/panjaab-13.jpg'),
('r10','Dohful','Cookies · Cafe',JSON_ARRAY('bakery','cafe','veg'),4.1,'20-24 min',TRUE,'#0B5340','assets/outlets/dohful.jpg'),
('r11','The Healthy Wave','Healthy Food · Salads · Bowls',JSON_ARRAY('healthy','veg'),4.1,'20-24 min',TRUE,'#0B5340','assets/outlets/healthy-wave.jpg'),
('r12','China Box','Chinese · Fast Food',JSON_ARRAY('fastfood'),4.1,'20-24 min',FALSE,'#0B5340','assets/outlets/china-box.jpg')
ON DUPLICATE KEY UPDATE name=VALUES(name),description=VALUES(description),categories=VALUES(categories),rating=VALUES(rating),estimated_time=VALUES(estimated_time),is_vegetarian=VALUES(is_vegetarian),theme_color=VALUES(theme_color),image_path=VALUES(image_path);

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

-- Example queries for the DBMS evaluation:
-- SELECT * FROM outlets;
-- SELECT o.name AS outlet, m.name AS item, m.price, m.is_available FROM menu_items m JOIN outlets o USING (outlet_id) ORDER BY o.name,m.name;
-- SELECT status, COUNT(*) AS order_count FROM orders GROUP BY status;
-- SELECT order_code,status,subtotal,delivery_fee,total,created_at FROM orders ORDER BY created_at DESC;
-- SELECT order_code,item_name,quantity,unit_price,line_total FROM orders JOIN order_items USING (order_id) WHERE order_code='CG-...';

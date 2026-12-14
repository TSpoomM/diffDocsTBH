-- Rules set once per carrier or customer (compare page > กฎ > บันทึกเป็นค่าประจำ, admins only): the
-- system ticks them on every comparison whose BL is that carrier's form or whose SI carries the customer's
-- words, so the person checking does not tick rules. The app also creates this table on first use when its
-- database account may; run this where it may not.
CREATE TABLE IF NOT EXISTS tb_rule_set (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  scope VARCHAR(10) NOT NULL,
  name VARCHAR(80) NOT NULL,
  keywords TEXT NOT NULL,
  rules_on TEXT NOT NULL,
  rules_off TEXT NOT NULL,
  phrases TEXT NOT NULL,
  updated_by VARCHAR(50) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

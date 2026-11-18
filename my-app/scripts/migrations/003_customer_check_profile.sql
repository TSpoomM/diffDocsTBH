-- Run before deploying per-customer SI/BL check lists.
-- List columns hold JSON arrays of strings (TEXT keeps MySQL and MariaDB compatible).
CREATE TABLE IF NOT EXISTS tb_customer_check_profile (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  keywords TEXT NOT NULL,
  checks TEXT NOT NULL,
  required_phrases TEXT NOT NULL,
  updated_by VARCHAR(50) NOT NULL,
  updated_at DATETIME NOT NULL,
  UNIQUE KEY uq_customer_check_profile_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

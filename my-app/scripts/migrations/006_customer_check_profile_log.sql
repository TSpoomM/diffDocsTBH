-- History of customer check lists: who created, edited or deleted each one, when, and what changed.
-- No foreign key on purpose: entries stay after the customer is deleted.
CREATE TABLE IF NOT EXISTS tb_customer_check_profile_log (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  profile_id INT UNSIGNED NOT NULL,
  profile_name VARCHAR(150) NOT NULL,
  action VARCHAR(10) NOT NULL,
  changes TEXT NOT NULL,
  actor_id VARCHAR(50) NOT NULL,
  created_at DATETIME NOT NULL,
  KEY idx_customer_check_profile_log_profile (profile_id, created_at),
  KEY idx_customer_check_profile_log_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

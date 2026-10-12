-- Run before deploying database-backed login rate limiting.
CREATE TABLE IF NOT EXISTS tb_login_rate_limit (
  user_key CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  attempts SMALLINT UNSIGNED NOT NULL,
  expires_at DATETIME(3) NOT NULL,
  KEY idx_expires_at (expires_at)
) ENGINE=InnoDB;

-- Expired rows may be removed periodically without affecting active windows:
-- DELETE FROM tb_login_rate_limit WHERE expires_at < UTC_TIMESTAMP(3) - INTERVAL 1 DAY;

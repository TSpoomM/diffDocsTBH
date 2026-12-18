-- The sample SI and BL a carrier template (tb_bl_form) was taught on, when picked by hand: kept so changing the
-- template opens the same pair again. One row per side; replaced when the template is taught on other files,
-- removed with the template. The app also creates this table on first use when its database account may;
-- run this where it may not.
CREATE TABLE IF NOT EXISTS tb_bl_form_sample (
  form_id INT UNSIGNED NOT NULL,
  side ENUM('si', 'bl') NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  pdf LONGBLOB NOT NULL,
  updated_by VARCHAR(50) NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (form_id, side)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Who did what in the system (admins added or removed, customer check lists saved or deleted).
-- Same columns as tb_action_log in the other TBH systems; utf8mb4 for Thai text, and no
-- ON UPDATE on createdDate, so a log entry keeps the time it was written.
CREATE TABLE IF NOT EXISTS tb_action_log (
  Logid INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  empId VARCHAR(50) NULL,
  action VARCHAR(500) NULL,
  createdDate DATETIME NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_action_log_created (createdDate)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Run only if passwordInv is shorter than 171 characters. The current TBH
-- database already uses VARCHAR(255), so no change is needed there.
-- Existing SHA-1 values are replaced with scrypt hashes after successful logins.
ALTER TABLE db_tbh_user MODIFY COLUMN passwordInv VARCHAR(255) NOT NULL;

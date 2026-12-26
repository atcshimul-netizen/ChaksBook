ALTER TABLE users
  ADD COLUMN suspended_until DATETIME NULL AFTER account_status;


ALTER TABLE users
  ADD COLUMN username VARCHAR(30) NULL AFTER display_name,
  ADD COLUMN bio VARCHAR(500) NULL AFTER cover_url,
  ADD COLUMN location VARCHAR(120) NULL AFTER bio,
  ADD COLUMN website VARCHAR(255) NULL AFTER location;

UPDATE users SET username = CONCAT('member', id) WHERE username IS NULL OR username = '';

ALTER TABLE users
  MODIFY COLUMN username VARCHAR(30) NOT NULL,
  ADD UNIQUE KEY uq_users_username (username);

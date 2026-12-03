/*
# Add email column to app_users

1. Modified Tables
- `app_users`: adds `email` (text, nullable) so users can sign in with
  either e-mail or username, and the profile can display the e-mail.

2. Security
- No policy changes; existing RLS continues to apply.
*/

ALTER TABLE app_users ADD COLUMN IF NOT EXISTS email text;

UPDATE app_users SET email = au.email
FROM (SELECT id, email FROM auth.users) AS au
WHERE app_users.id = au.id AND app_users.email IS NULL;
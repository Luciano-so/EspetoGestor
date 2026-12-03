/*
# Login helper: resolve username to login email

1. New Functions
- `lookup_login_email(p_username text)`: SECURITY DEFINER, returns the login
  e-mail for an active user's username (or NULL if not found). Needed because
  the username lookup happens before any session exists (anon role), and the
  app_users table is otherwise restricted to authenticated users.

2. Security
- EXECUTE revoked from PUBLIC and anon-by-default; granted to anon and
  authenticated so the login screen can use it.
- Returns only the e-mail — no password or other profile data.
*/

CREATE OR REPLACE FUNCTION lookup_login_email(p_username text)
RETURNS text
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT email FROM app_users
  WHERE username = p_username AND active = true
  LIMIT 1;
$$;

REVOKE EXECUTE ON FUNCTION lookup_login_email(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION lookup_login_email(text) TO anon, authenticated;
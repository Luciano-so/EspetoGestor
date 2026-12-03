/*
# Usuários: login e gestão pelo servidor

- Remove lookup_login_email (expunha e-mails para quem não estava logado).
  O login por usuário agora é feito pela Edge Function "login".
- app_users: ninguém insere/altera perfis direto pelo navegador
  (antes um operador conseguia mudar o próprio "role" para admin).
  Cadastro e edição passam pela Edge Function "admin-users", que valida se quem chama é admin.
- Login sem diferenciar maiúsculas/minúsculas, com usuário único.
*/

DROP FUNCTION IF EXISTS lookup_login_email(text);

DROP POLICY IF EXISTS "app_users_insert" ON app_users;
DROP POLICY IF EXISTS "app_users_update" ON app_users;
DROP POLICY IF EXISTS "app_users_delete" ON app_users;

UPDATE app_users SET username = lower(username) WHERE username IS DISTINCT FROM lower(username);
CREATE UNIQUE INDEX IF NOT EXISTS app_users_username_lower_idx ON app_users (lower(username));

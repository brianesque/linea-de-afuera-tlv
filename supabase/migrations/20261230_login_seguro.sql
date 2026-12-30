-- Migración: login seguro con contraseñas hasheadas y RLS en users
-- Aplicar en Supabase > SQL Editor ANTES de poner en producción.
-- NO modifica torneos, jugadores ni resultados: esos datos siguen accesibles.

-- ── 1. Extensión para hashear contraseñas ─────────────────────────────────
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ── 2. Columna de hash (mantiene 'pin' para rollback) ─────────────────────
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash text;

-- Hashea los PINs ya existentes (si hubiera filas)
UPDATE users
SET password_hash = crypt(pin, gen_salt('bf'))
WHERE password_hash IS NULL;

-- ── 3. Funciones que reemplazan el acceso directo a la tabla ───────────────

-- Detecta si es la primera vez (tabla vacía)
CREATE OR REPLACE FUNCTION is_first_run()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT count(*) = 0 FROM users;
$$;

-- Crea el primer administrador (solo funciona si la tabla está vacía)
CREATE OR REPLACE FUNCTION create_first_admin(p_nombre text, p_pin text)
RETURNS TABLE (id uuid, nombre text, es_admin boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (SELECT count(*) FROM users) > 0 THEN
    RAISE EXCEPTION 'El administrador ya existe';
  END IF;
  RETURN QUERY
  INSERT INTO users (nombre, password_hash, es_admin)
  VALUES (p_nombre, crypt(p_pin, gen_salt('bf')), true)
  RETURNING users.id, users.nombre, users.es_admin;
END;
$$;

-- Login: devuelve el usuario si nombre + contraseña coinciden
CREATE OR REPLACE FUNCTION login_user(p_nombre text, p_pin text)
RETURNS TABLE (id uuid, nombre text, es_admin boolean)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT u.id, u.nombre, u.es_admin
  FROM users u
  WHERE u.nombre = p_nombre
    AND u.password_hash = crypt(p_pin, u.password_hash);
END;
$$;

-- Lista usuarios sin exponer el hash (para el panel de admin)
CREATE OR REPLACE FUNCTION list_users()
RETURNS TABLE (id uuid, nombre text, es_admin boolean, created_at timestamptz)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, nombre, es_admin, created_at
  FROM users
  ORDER BY created_at DESC;
$$;

-- Admin crea un nuevo usuario (verifica que quien llama sea admin)
CREATE OR REPLACE FUNCTION admin_create_user(
  p_nombre    text,
  p_pin       text,
  p_es_admin  boolean,
  p_admin_id  uuid
)
RETURNS TABLE (id uuid, nombre text, es_admin boolean, created_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin boolean;
BEGIN
  SELECT es_admin INTO v_is_admin FROM users WHERE id = p_admin_id;
  IF NOT FOUND OR NOT v_is_admin THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;
  RETURN QUERY
  INSERT INTO users (nombre, password_hash, es_admin)
  VALUES (p_nombre, crypt(p_pin, gen_salt('bf')), p_es_admin)
  RETURNING users.id, users.nombre, users.es_admin, users.created_at;
END;
$$;

-- Admin cambia el rol de otro usuario
CREATE OR REPLACE FUNCTION admin_update_user_role(
  p_target_id uuid,
  p_es_admin  boolean,
  p_admin_id  uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin boolean;
BEGIN
  SELECT es_admin INTO v_is_admin FROM users WHERE id = p_admin_id;
  IF NOT FOUND OR NOT v_is_admin THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;
  UPDATE users SET es_admin = p_es_admin WHERE id = p_target_id;
END;
$$;

-- ── 4. RLS en la tabla users ───────────────────────────────────────────────
-- Con esto, la clave anon no puede leer ni escribir directamente en users.
-- Todo pasa por las funciones SECURITY DEFINER de arriba.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
-- Sin políticas = acceso denegado para anon (las funciones usan el rol owner)

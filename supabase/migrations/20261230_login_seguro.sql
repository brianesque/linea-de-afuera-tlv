-- Migración: login con Supabase Auth + RLS en todas las tablas
-- Ejecutar en Supabase > SQL Editor ANTES de fusionar el PR.
-- No aplica cambios a los datos de torneos, jugadores ni resultados.

-- ── 1. Columna auth_id en users ───────────────────────────────────────────
-- Vincula cada fila al usuario de Supabase Auth.
-- pin pasa a ser nullable para no romper el trigger al insertar nuevas filas.
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_id uuid
  REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE users ALTER COLUMN pin DROP NOT NULL;

-- ── 2. Detectar primer uso ─────────────────────────────────────────────────
-- Devuelve true si no hay ningún usuario vinculado a Supabase Auth todavía.
-- Puede llamarlo anon (sin sesión) para mostrar el flujo de primer admin.
CREATE OR REPLACE FUNCTION public.is_first_run()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOT EXISTS (SELECT 1 FROM users WHERE auth_id IS NOT NULL);
$$;

GRANT EXECUTE ON FUNCTION public.is_first_run() TO anon, authenticated;

-- ── 3. Comprobar si quien llama es admin ───────────────────────────────────
-- Usa auth.uid() del JWT que Supabase inyecta en cada request.
-- Solo los requests autenticados tienen un uid; para anon devuelve false.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT es_admin FROM users WHERE auth_id = auth.uid()),
    false
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ── 4. Trigger: al crear un usuario en Supabase Auth, agrega a users ───────
-- La función Edge Function create-user llama a auth.admin.createUser() y
-- pasa nombre y es_admin en raw_user_meta_data.
-- El primer usuario auth-vinculado siempre queda como admin.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_linked_count int;
  v_es_admin     boolean;
BEGIN
  SELECT count(*) INTO v_linked_count FROM users WHERE auth_id IS NOT NULL;

  v_es_admin := CASE
    WHEN v_linked_count = 0 THEN true
    ELSE COALESCE((NEW.raw_user_meta_data->>'es_admin')::boolean, false)
  END;

  INSERT INTO users (auth_id, nombre, es_admin)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'nombre', split_part(NEW.email, '@', 1)),
    v_es_admin
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ── 5. Obtener el usuario actual ──────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.get_current_user()
RETURNS TABLE (id uuid, nombre text, es_admin boolean)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u.id, u.nombre, u.es_admin
  FROM users u
  WHERE u.auth_id = auth.uid();
$$;

GRANT EXECUTE ON FUNCTION public.get_current_user() TO authenticated;

-- ── 6. Listar usuarios (solo admins) ──────────────────────────────────────
CREATE OR REPLACE FUNCTION public.list_users()
RETURNS TABLE (id uuid, nombre text, es_admin boolean, created_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;
  RETURN QUERY
    SELECT u.id, u.nombre, u.es_admin, u.created_at
    FROM users u
    ORDER BY u.created_at DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.list_users() TO authenticated;

-- ── 7. Cambiar rol de usuario (solo admins) ────────────────────────────────
CREATE OR REPLACE FUNCTION public.admin_update_user_role(
  p_target_id uuid,
  p_es_admin  boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;
  UPDATE users SET es_admin = p_es_admin WHERE id = p_target_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.admin_update_user_role(uuid, boolean) TO authenticated;

-- ── 8. RLS en todas las tablas ─────────────────────────────────────────────
ALTER TABLE users              ENABLE ROW LEVEL SECURITY;
ALTER TABLE torneos            ENABLE ROW LEVEL SECURITY;
ALTER TABLE players            ENABLE ROW LEVEL SECURITY;
ALTER TABLE equipos            ENABLE ROW LEVEL SECURITY;
ALTER TABLE equipo_jugadores   ENABLE ROW LEVEL SECURITY;
ALTER TABLE partidos           ENABLE ROW LEVEL SECURITY;
ALTER TABLE torneo_jugadores   ENABLE ROW LEVEL SECURITY;
ALTER TABLE plantillas         ENABLE ROW LEVEL SECURITY;

-- ── 9. Políticas ───────────────────────────────────────────────────────────

-- users: cada usuario ve solo su fila; los admins ven todo.
-- Sin políticas de INSERT/UPDATE/DELETE: solo el trigger y las funciones
-- SECURITY DEFINER pueden escribir en users.
CREATE POLICY "users_select_own_or_admin" ON users
  FOR SELECT
  USING (auth_id = auth.uid() OR is_admin());

-- ── LECTURA PÚBLICA ────────────────────────────────────────────────────────
-- Por ahora la app es pública: cualquiera puede ver torneos, jugadores, etc.
-- Para requerir login en lectura, eliminá estas políticas "_anon_select" y
-- cambiá los "_select" de más abajo a "TO authenticated".
-- ──────────────────────────────────────────────────────────────────────────

-- torneos ─────────────────────────────────────────────────────────────────
CREATE POLICY "torneos_anon_select" ON torneos
  FOR SELECT TO anon USING (true);
CREATE POLICY "torneos_select" ON torneos
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "torneos_insert" ON torneos
  FOR INSERT TO authenticated WITH CHECK (is_admin());
CREATE POLICY "torneos_update" ON torneos
  FOR UPDATE TO authenticated USING (is_admin());
CREATE POLICY "torneos_delete" ON torneos
  FOR DELETE TO authenticated USING (is_admin());

-- players ─────────────────────────────────────────────────────────────────
CREATE POLICY "players_anon_select" ON players
  FOR SELECT TO anon USING (true);
CREATE POLICY "players_select" ON players
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "players_insert" ON players
  FOR INSERT TO authenticated WITH CHECK (is_admin());
CREATE POLICY "players_update" ON players
  FOR UPDATE TO authenticated USING (is_admin());
CREATE POLICY "players_delete" ON players
  FOR DELETE TO authenticated USING (is_admin());

-- equipos ─────────────────────────────────────────────────────────────────
CREATE POLICY "equipos_anon_select" ON equipos
  FOR SELECT TO anon USING (true);
CREATE POLICY "equipos_select" ON equipos
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "equipos_insert" ON equipos
  FOR INSERT TO authenticated WITH CHECK (is_admin());
CREATE POLICY "equipos_update" ON equipos
  FOR UPDATE TO authenticated USING (is_admin());
CREATE POLICY "equipos_delete" ON equipos
  FOR DELETE TO authenticated USING (is_admin());

-- equipo_jugadores ────────────────────────────────────────────────────────
CREATE POLICY "equipo_jugadores_anon_select" ON equipo_jugadores
  FOR SELECT TO anon USING (true);
CREATE POLICY "equipo_jugadores_select" ON equipo_jugadores
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "equipo_jugadores_insert" ON equipo_jugadores
  FOR INSERT TO authenticated WITH CHECK (is_admin());
CREATE POLICY "equipo_jugadores_update" ON equipo_jugadores
  FOR UPDATE TO authenticated USING (is_admin());
CREATE POLICY "equipo_jugadores_delete" ON equipo_jugadores
  FOR DELETE TO authenticated USING (is_admin());

-- partidos ────────────────────────────────────────────────────────────────
CREATE POLICY "partidos_anon_select" ON partidos
  FOR SELECT TO anon USING (true);
CREATE POLICY "partidos_select" ON partidos
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "partidos_insert" ON partidos
  FOR INSERT TO authenticated WITH CHECK (is_admin());
CREATE POLICY "partidos_update" ON partidos
  FOR UPDATE TO authenticated USING (is_admin());
CREATE POLICY "partidos_delete" ON partidos
  FOR DELETE TO authenticated USING (is_admin());

-- torneo_jugadores ────────────────────────────────────────────────────────
CREATE POLICY "torneo_jugadores_anon_select" ON torneo_jugadores
  FOR SELECT TO anon USING (true);
CREATE POLICY "torneo_jugadores_select" ON torneo_jugadores
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "torneo_jugadores_insert" ON torneo_jugadores
  FOR INSERT TO authenticated WITH CHECK (is_admin());
CREATE POLICY "torneo_jugadores_delete" ON torneo_jugadores
  FOR DELETE TO authenticated USING (is_admin());

-- plantillas ──────────────────────────────────────────────────────────────
CREATE POLICY "plantillas_anon_select" ON plantillas
  FOR SELECT TO anon USING (true);
CREATE POLICY "plantillas_select" ON plantillas
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "plantillas_insert" ON plantillas
  FOR INSERT TO authenticated WITH CHECK (is_admin());
CREATE POLICY "plantillas_update" ON plantillas
  FOR UPDATE TO authenticated USING (is_admin());
CREATE POLICY "plantillas_delete" ON plantillas
  FOR DELETE TO authenticated USING (is_admin());

-- ── 10. Acceso a la vista de estadísticas ─────────────────────────────────
-- La vista es SECURITY INVOKER: respeta el RLS de las tablas base.
-- Mientras la lectura sea pública, anon también necesita acceso.
GRANT SELECT ON estadisticas_jugador TO anon, authenticated;

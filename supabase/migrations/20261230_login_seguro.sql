-- Migración: login con Supabase Auth + RLS en todas las tablas
-- No aplica cambios a los datos de torneos, jugadores ni resultados.
--
-- ── ORDEN DE DESPLIEGUE ────────────────────────────────────────────────────
-- Seguir este orden para que el corte de escritura sea mínimo (~2 min):
--
-- PASO 1 (Dashboard): Authentication → Configuration → desactivar
--         "Allow new users to sign up". Los logins existentes no se ven
--         afectados; solo se bloquean nuevos registros via signUp().
--
-- PASO 2 (Dashboard → Edge Functions): desplegar la función create-user.
--
-- PASO 3 (SQL Editor): ejecutar esta migración.
--         Tras aplicarla, la lectura de torneos/jugadores sigue funcionando
--         para cualquiera (políticas anon). Solo escritura requiere login.
--         La app publicada (versión anterior) seguirá leyendo sin problema;
--         las escrituras admin fallarán hasta que el nuevo código esté activo.
--
-- PASO 4 (GitHub): fusionar el PR → Vercel despliega el nuevo frontend (~2 min).
--
-- PASO 5 (App): abrir la app, crear el primer admin con nombre + contraseña.
-- ─────────────────────────────────────────────────────────────────────────

-- ── 1. Columna auth_id en users ───────────────────────────────────────────
-- Vincula cada fila al usuario de Supabase Auth.
-- pin pasa a ser nullable para no romper el trigger al insertar nuevas filas.
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_id uuid
  REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE users ALTER COLUMN pin DROP NOT NULL;

-- ── 1b. Limpiar PINs en texto plano de filas del sistema anterior ──────────
-- Las filas creadas antes de la migración tienen auth_id = NULL y un PIN en
-- texto plano. Ahora que la autenticación la maneja Supabase Auth, ya no
-- se necesita ese dato. Se borra antes de habilitar RLS para no dejar
-- credenciales legibles expuestas.
-- (pin ya será nullable tras el ALTER de arriba)
UPDATE users SET pin = NULL WHERE auth_id IS NULL;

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
-- La Edge Function pasa nombre en raw_user_meta_data y es_admin en
-- raw_app_meta_data. raw_app_meta_data solo puede escribirlo la service role
-- key, así que un signUp directo con la clave anon no puede auto-asignarse
-- el rol de admin aunque pase es_admin: true en su propio metadata.
-- Si existe una fila con el mismo nombre y sin auth_id (usuario del sistema
-- anterior), la actualiza en lugar de insertar una nueva.
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_es_admin boolean;
  v_nombre   text;
BEGIN
  v_nombre := COALESCE(
    NEW.raw_user_meta_data->>'nombre',
    split_part(NEW.email, '@', 1)
  );

  -- es_admin viene siempre de app_metadata (solo escribible con service role key).
  -- La Edge Function pone es_admin: true en app_metadata para el primer admin,
  -- así que no hace falta el caso especial de "primer usuario = admin".
  -- Un signUp directo (clave anon o sin clave) no puede tocar app_metadata.
  v_es_admin := COALESCE((NEW.raw_app_meta_data->>'es_admin')::boolean, false);

  -- Si ya existe una fila con ese nombre del sistema anterior, vincularla
  UPDATE users
    SET auth_id  = NEW.id,
        es_admin = v_es_admin
  WHERE nombre   = v_nombre
    AND auth_id IS NULL;

  IF NOT FOUND THEN
    INSERT INTO users (auth_id, nombre, es_admin)
    VALUES (NEW.id, v_nombre, v_es_admin);
  END IF;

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

-- ── 10. Columna calificacion: solo visible para admins ────────────────────
-- RLS controla filas; los privilegios de columna controlan campos.
-- Se revoca SELECT sobre toda la tabla para anon y se otorga de nuevo
-- columna a columna, omitiendo calificacion. Así ni SELECT * ni ninguna
-- consulta con la clave anon puede leer calificacion.
-- La vista estadisticas_jugador también la omite: al tener security_invoker,
-- si anon tuviera acceso a calificacion en la tabla la vería en la vista.
REVOKE SELECT ON players FROM anon;
GRANT SELECT (id, nombre, genero, created_at) ON players TO anon;

-- ── 11. Vista de estadísticas con SECURITY INVOKER ────────────────────────
-- Por defecto PostgreSQL ejecuta vistas con los permisos de su dueño,
-- lo que saltea RLS. Se recrea con security_invoker = true para que
-- el llamante herede las políticas. Así, si más adelante Brian decide
-- requerir login para leer, solo hay que quitar las políticas _anon_select
-- de las tablas base y la vista queda protegida automáticamente.
-- calificacion se omite de la vista: es información privada de admin.
CREATE OR REPLACE VIEW estadisticas_jugador
  WITH (security_invoker = true)
AS
  SELECT p.id AS jugador_id,
    p.nombre,
    p.genero,
    count(DISTINCT ej.equipo_id) AS torneos_jugados,
    count(DISTINCT pa.id) FILTER (WHERE pa.estado = 'finalizado' AND pa.fase = 'fase_grupos') AS partidos_jugados,
    count(DISTINCT pa.id) FILTER (WHERE pa.estado = 'finalizado' AND pa.fase = 'fase_grupos'
      AND ((eq.id = pa.equipo1_id AND pa.sets_equipo1 > pa.sets_equipo2)
        OR (eq.id = pa.equipo2_id AND pa.sets_equipo2 > pa.sets_equipo1))) AS partidos_ganados,
    COALESCE(sum(CASE
      WHEN eq.id = pa.equipo1_id THEN pa.sets_equipo1
      WHEN eq.id = pa.equipo2_id THEN pa.sets_equipo2
    END) FILTER (WHERE pa.estado = 'finalizado'), 0) AS sets_a_favor,
    COALESCE(sum(CASE
      WHEN eq.id = pa.equipo1_id THEN pa.sets_equipo2
      WHEN eq.id = pa.equipo2_id THEN pa.sets_equipo1
    END) FILTER (WHERE pa.estado = 'finalizado'), 0) AS sets_en_contra,
    COALESCE(sum(CASE
      WHEN eq.id = pa.equipo1_id THEN pa.puntos_equipo1
      WHEN eq.id = pa.equipo2_id THEN pa.puntos_equipo2
    END) FILTER (WHERE pa.estado = 'finalizado'), 0) AS puntos_a_favor
  FROM players p
    LEFT JOIN equipo_jugadores ej ON ej.jugador_id = p.id
    LEFT JOIN equipos eq ON eq.id = ej.equipo_id
    LEFT JOIN partidos pa ON (pa.equipo1_id = eq.id OR pa.equipo2_id = eq.id)
  GROUP BY p.id, p.nombre, p.genero;

GRANT SELECT ON estadisticas_jugador TO anon, authenticated;

-- ── 11. PREREQUISITO (manual): deshabilitar registro público ───────────────
-- Para que nadie pueda crear su propio usuario con auth.signUp() (clave anon
-- pública), ir a:
--   Supabase Dashboard → proyecto → Authentication → Configuration
--   y desactivar "Allow new users to sign up".
-- Según la doc oficial: "If this config is disabled, only existing users can
-- sign in." — el login con signInWithPassword() sigue funcionando con
-- normalidad; solo se bloquean los registros nuevos por ese canal.
-- La Edge Function usa la service role key y no se ve afectada.
-- SIN este paso, cualquiera podría crear una cuenta de acceso a la app.

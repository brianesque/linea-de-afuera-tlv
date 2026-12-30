// Edge Function: crea un usuario de Supabase Auth + su fila en users.
// - Si no existe ningún usuario auth-vinculado (is_first_run), no requiere auth.
// - En cualquier otro caso, verifica que quien llama sea admin.
// SUPABASE_SERVICE_ROLE_KEY está disponible automáticamente en Edge Functions.

import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey  = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const anonKey     = Deno.env.get('SUPABASE_ANON_KEY')!;

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // ── Detectar primer uso ──────────────────────────────────────────────────
  const { data: firstRun } = await admin.rpc('is_first_run');

  if (!firstRun) {
    // Verificar que quien llama sea admin
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'No autorizado' }, 401);

    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: { user }, error: authError } = await caller.auth.getUser();
    if (authError || !user) return json({ error: 'No autorizado' }, 401);

    const { data: callerInfo } = await admin
      .from('users')
      .select('es_admin')
      .eq('auth_id', user.id)
      .single();

    if (!callerInfo?.es_admin) return json({ error: 'No autorizado' }, 403);
  }

  // ── Crear el usuario ─────────────────────────────────────────────────────
  let body: { nombre?: string; contrasena?: string; es_admin?: boolean };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Body inválido' }, 400);
  }

  const { nombre, contrasena, es_admin = false } = body;
  if (!nombre || !contrasena) {
    return json({ error: 'nombre y contrasena son obligatorios' }, 400);
  }

  const email = `${nombre.trim().toLowerCase().replace(/\s+/g, '_')}@lda.internal`;

  const { data: authData, error: createError } = await admin.auth.admin.createUser({
    email,
    password: contrasena,
    email_confirm: true,
    user_metadata: {
      nombre:   nombre.trim(),
      es_admin: firstRun ? true : es_admin,
    },
  });

  if (createError) {
    const msg = createError.message.includes('already registered')
      ? 'Ya existe un usuario con ese nombre'
      : createError.message;
    return json({ error: msg }, 400);
  }

  // El trigger handle_new_auth_user() inserta en users automáticamente.
  // Esperamos la fila antes de responder.
  const { data: userData } = await admin
    .from('users')
    .select('id, nombre, es_admin, created_at')
    .eq('auth_id', authData.user.id)
    .single();

  return json(userData ?? { id: authData.user.id });
});

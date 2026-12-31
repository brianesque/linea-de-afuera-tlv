import { supabase } from './supabaseClient';

// AuthContext llama setAdminMode al cambiar la sesión para que los queries
// de players incluyan calificacion solo cuando el usuario es admin.
let _isAdmin = false;
export function setAdminMode(isAdmin) { _isAdmin = !!isAdmin; }
function playerCols() {
  return _isAdmin
    ? 'id, nombre, genero, created_at, calificacion'
    : 'id, nombre, genero, created_at';
}

// ─── Torneos ───────────────────────────────────────────────────────────────

export const torneos = {
  list: async () => {
    const { data, error } = await supabase
      .from('torneos')
      .select('*')
      .order('fecha', { ascending: false });
    if (error) throw error;
    return data;
  },

  get: async (id) => {
    const { data, error } = await supabase
      .from('torneos')
      .select('*')
      .eq('id', id)
      .single();
    if (error) throw error;
    return data;
  },

  create: async (torneo) => {
    const { data, error } = await supabase
      .from('torneos')
      .insert(torneo)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  update: async (id, changes) => {
    const { data, error } = await supabase
      .from('torneos')
      .update(changes)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  delete: async (id) => {
    const { error } = await supabase.from('torneos').delete().eq('id', id);
    if (error) throw error;
  },
};

// ─── Jugadores ─────────────────────────────────────────────────────────────

export const players = {
  list: async () => {
    const { data, error } = await supabase
      .from('players')
      .select(playerCols())
      .order('nombre');
    if (error) throw error;
    return data;
  },

  get: async (id) => {
    const { data, error } = await supabase
      .from('players')
      .select(playerCols())
      .eq('id', id)
      .single();
    if (error) throw error;
    return data;
  },

  create: async (player) => {
    const { data, error } = await supabase
      .from('players')
      .insert(player)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  update: async (id, changes) => {
    const { data, error } = await supabase
      .from('players')
      .update(changes)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  delete: async (id) => {
    const { error } = await supabase.from('players').delete().eq('id', id);
    if (error) throw error;
  },

  bulkCreate: async (playersList) => {
    const { data, error } = await supabase.from('players').insert(playersList).select();
    if (error) throw error;
    return data;
  },

  stats: async (playerId) => {
    const { data, error } = await supabase
      .from('estadisticas_jugador')
      .select('*')
      .eq('jugador_id', playerId)
      .single();
    if (error && error.code !== 'PGRST116') throw error;
    return data;
  },

  allStats: async () => {
    const { data, error } = await supabase
      .from('estadisticas_jugador')
      .select('*');
    if (error) throw error;
    return data;
  },
};

// ─── Equipos ───────────────────────────────────────────────────────────────

export const equipos = {
  byTorneo: async (torneoId) => {
    const { data, error } = await supabase
      .from('equipos')
      .select(`
        *,
        equipo_jugadores (
          es_capitan,
          jugador:players (${playerCols()})
        )
      `)
      .eq('torneo_id', torneoId)
      .order('numero');
    if (error) throw error;
    // Normalize to the shape the app expects
    return data.map(eq => ({
      ...eq,
      jugadores_ids: eq.equipo_jugadores.map(ej => ej.jugador.id),
      capitan_id: eq.equipo_jugadores.find(ej => ej.es_capitan)?.jugador?.id ?? null,
      jugadores: eq.equipo_jugadores.map(ej => ej.jugador),
    }));
  },

  create: async (equipo) => {
    const { data, error } = await supabase
      .from('equipos')
      .insert(equipo)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  update: async (id, changes) => {
    const { data, error } = await supabase
      .from('equipos')
      .update(changes)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  delete: async (id) => {
    const { error } = await supabase.from('equipos').delete().eq('id', id);
    if (error) throw error;
  },

  listAll: async () => {
    const { data, error } = await supabase
      .from('equipos')
      .select('*, equipo_jugadores(jugador_id, es_capitan)')
      .order('torneo_id');
    if (error) throw error;
    return data.map(eq => ({
      ...eq,
      jugadores_ids: eq.equipo_jugadores.map(ej => ej.jugador_id),
      capitan_id: eq.equipo_jugadores.find(ej => ej.es_capitan)?.jugador_id ?? null,
    }));
  },

  deleteByTorneo: async (torneoId) => {
    const { error } = await supabase
      .from('equipos')
      .delete()
      .eq('torneo_id', torneoId);
    if (error) throw error;
  },

  addJugador: async (equipoId, jugadorId, esCapitan = false) => {
    const { error } = await supabase
      .from('equipo_jugadores')
      .insert({ equipo_id: equipoId, jugador_id: jugadorId, es_capitan: esCapitan });
    if (error) throw error;
  },

  removeJugador: async (equipoId, jugadorId) => {
    const { error } = await supabase
      .from('equipo_jugadores')
      .delete()
      .eq('equipo_id', equipoId)
      .eq('jugador_id', jugadorId);
    if (error) throw error;
  },
};

// ─── Partidos ──────────────────────────────────────────────────────────────

export const partidos = {
  byTorneo: async (torneoId) => {
    const { data, error } = await supabase
      .from('partidos')
      .select(`
        *,
        equipo1:equipos!partidos_equipo1_id_fkey (id, nombre, numero),
        equipo2:equipos!partidos_equipo2_id_fkey (id, nombre, numero)
      `)
      .eq('torneo_id', torneoId)
      .order('numero_partido');
    if (error) throw error;
    return data.map(p => ({
      ...p,
      tournament_id: p.torneo_id, // legacy compat
      equipo1_nombre: p.equipo1?.nombre,
      equipo2_nombre: p.equipo2?.nombre,
    }));
  },

  update: async (id, changes) => {
    const { data, error } = await supabase
      .from('partidos')
      .update(changes)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  create: async (partido) => {
    const { data, error } = await supabase
      .from('partidos')
      .insert(partido)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  listAll: async () => {
    const { data, error } = await supabase.from('partidos').select('*');
    if (error) throw error;
    return data;
  },

  deleteByTorneo: async (torneoId) => {
    const { error } = await supabase
      .from('partidos')
      .delete()
      .eq('torneo_id', torneoId);
    if (error) throw error;
  },
};

// ─── Torneo participantes ──────────────────────────────────────────────────

export const torneoJugadores = {
  byTorneo: async (torneoId) => {
    const { data, error } = await supabase
      .from('torneo_jugadores')
      .select(`jugador:players(${playerCols()})`)
      .eq('torneo_id', torneoId);
    if (error) throw error;
    return data.map(r => r.jugador);
  },

  add: async (torneoId, jugadorId) => {
    const { error } = await supabase
      .from('torneo_jugadores')
      .upsert({ torneo_id: torneoId, jugador_id: jugadorId }, { onConflict: 'torneo_id,jugador_id', ignoreDuplicates: true });
    if (error) throw error;
  },

  remove: async (torneoId, jugadorId) => {
    const { error } = await supabase
      .from('torneo_jugadores')
      .delete()
      .eq('torneo_id', torneoId)
      .eq('jugador_id', jugadorId);
    if (error) throw error;
  },

  listAll: async () => {
    const { data, error } = await supabase.from('torneo_jugadores').select('*');
    if (error) throw error;
    return data;
  },

  setForTorneo: async (torneoId, jugadorIds) => {
    await supabase.from('torneo_jugadores').delete().eq('torneo_id', torneoId);
    if (jugadorIds.length === 0) return;
    const rows = jugadorIds.map(id => ({ torneo_id: torneoId, jugador_id: id }));
    const { error } = await supabase.from('torneo_jugadores').insert(rows);
    if (error) throw error;
  },
};

// ─── Plantillas ────────────────────────────────────────────────────────────

export const plantillas = {
  list: async () => {
    const { data, error } = await supabase
      .from('plantillas')
      .select('*')
      .order('nombre');
    if (error) throw error;
    return data;
  },

  create: async (plantilla) => {
    const { data, error } = await supabase
      .from('plantillas')
      .insert(plantilla)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  update: async (id, changes) => {
    const { data, error } = await supabase
      .from('plantillas')
      .update(changes)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  },

  delete: async (id) => {
    const { error } = await supabase.from('plantillas').delete().eq('id', id);
    if (error) throw error;
  },
};

// ─── Usuarios ──────────────────────────────────────────────────────────────

export const usuarios = {
  list: async () => {
    const { data, error } = await supabase.rpc('list_users');
    if (error) throw error;
    return data ?? [];
  },

  create: async ({ nombre, pin, es_admin = false }) => {
    const { data, error } = await supabase.functions.invoke('create-user', {
      body: { nombre, contrasena: pin, es_admin },
    });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    return data;
  },

  update: async (id, changes) => {
    if ('es_admin' in changes) {
      const { error } = await supabase.rpc('admin_update_user_role', {
        p_target_id: id,
        p_es_admin:  changes.es_admin,
      });
      if (error) throw error;
    }
  },
};

// ─── Auth ─────────────────────────────────────────────────────────────────
// El login usa Supabase Auth. La sesión (JWT) la gestiona el cliente de
// Supabase automáticamente y es la que RLS usa en cada request.

function nombreToEmail(nombre) {
  return nombre.trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')  // quitar marcas de acento
    .replace(/[^a-z0-9]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    + '@lda.internal';
}

export const auth = {
  login: async (nombre, contrasena) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: nombreToEmail(nombre),
      password: contrasena,
    });
    if (error) throw new Error('Nombre o contraseña incorrectos');
    const { data } = await supabase.rpc('get_current_user');
    return data?.[0] ?? null;
  },

  logout: async () => {
    await supabase.auth.signOut();
  },

  createFirstAdmin: async (nombre, contrasena) => {
    const { data, error } = await supabase.functions.invoke('create-user', {
      body: { nombre, contrasena },
    });
    if (error) throw error;
    if (data?.error) throw new Error(data.error);
    return data;
  },
};

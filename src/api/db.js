import { supabase } from './supabaseClient';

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
      .select('*')
      .order('nombre');
    if (error) throw error;
    return data;
  },

  get: async (id) => {
    const { data, error } = await supabase
      .from('players')
      .select('*')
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
          jugador:players (*)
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
      .select('jugador:players(*)')
      .eq('torneo_id', torneoId);
    if (error) throw error;
    return data.map(r => r.jugador);
  },

  add: async (torneoId, jugadorId) => {
    const { error } = await supabase
      .from('torneo_jugadores')
      .insert({ torneo_id: torneoId, jugador_id: jugadorId });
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

  create: async ({ nombre, pin, es_admin = false }, adminId) => {
    const { data, error } = await supabase.rpc('admin_create_user', {
      p_nombre: nombre,
      p_pin: pin,
      p_es_admin: es_admin,
      p_admin_id: adminId,
    });
    if (error) throw error;
    return data?.[0];
  },

  update: async (id, changes, adminId) => {
    if ('es_admin' in changes) {
      const { error } = await supabase.rpc('admin_update_user_role', {
        p_target_id: id,
        p_es_admin: changes.es_admin,
        p_admin_id: adminId,
      });
      if (error) throw error;
    }
  },
};

// ─── Auth simple ───────────────────────────────────────────────────────────

export const auth = {
  login: async (nombre, pin) => {
    const { data, error } = await supabase.rpc('login_user', {
      p_nombre: nombre,
      p_pin: pin,
    });
    if (error || !data || data.length === 0) throw new Error('Nombre o contraseña incorrectos');
    localStorage.setItem('lda_user', JSON.stringify(data[0]));
    return data[0];
  },

  me: () => {
    const raw = localStorage.getItem('lda_user');
    return raw ? JSON.parse(raw) : null;
  },

  logout: () => {
    localStorage.removeItem('lda_user');
  },
};

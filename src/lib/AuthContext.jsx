import React, { createContext, useState, useContext, useEffect } from 'react';
import { supabase } from '@/api/supabaseClient';
import { auth, setAdminMode } from '@/api/db';
import { queryClientInstance } from '@/lib/query-client';

const PLAYER_QUERY_KEYS = [['players'], ['teams'], ['allTeams'], ['torneo-jugadores']];
function invalidatePlayerQueries() {
  PLAYER_QUERY_KEYS.forEach(key => queryClientInstance.invalidateQueries({ queryKey: key }));
}

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadProfile = async () => {
    const { data } = await supabase.rpc('get_current_user');
    const profile = data?.[0] ?? null;
    setAdminMode(profile?.es_admin === true);
    setUser(profile);
    invalidatePlayerQueries();
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        loadProfile().finally(() => setIsLoading(false));
      } else {
        setIsLoading(false);
      }
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session) {
        loadProfile();
      } else {
        setAdminMode(false);
        setUser(null);
        invalidatePlayerQueries();
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const login = async (nombre, contrasena) => {
    const u = await auth.login(nombre, contrasena);
    setAdminMode(u?.es_admin === true);
    setUser(u);
    invalidatePlayerQueries();
    return u;
  };

  const logout = async () => {
    await auth.logout();
    setAdminMode(false);
    setUser(null);
    invalidatePlayerQueries();
  };

  const navigateToLogin = () => {
    window.location.href = '/Login';
  };

  return (
    <AuthContext.Provider value={{
      user,
      isLoading,
      isLoadingAuth: isLoading,
      isLoadingPublicSettings: false,
      authError: null,
      isAuthenticated: !!user,
      isAdmin: user?.es_admin === true,
      login,
      logout,
      navigateToLogin,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};

import React, { createContext, useState, useContext, useEffect } from 'react';
import { auth } from '@/api/db';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const stored = auth.me();
    setUser(stored);
    setIsLoading(false);
  }, []);

  const login = async (nombre, pin) => {
    const u = await auth.login(nombre, pin);
    setUser(u);
    return u;
  };

  const logout = () => {
    auth.logout();
    setUser(null);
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

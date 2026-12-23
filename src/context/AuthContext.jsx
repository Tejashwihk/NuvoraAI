import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { api } from '../lib/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [settings, setSettings] = useState(null);
  const [aiStatus, setAiStatus] = useState({ configured: false, models: [] });
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    try {
      const data = await api.me();
      setUser(data.user || null);
      setSettings(data.settings || null);
      if (data.aiStatus) setAiStatus(data.aiStatus);
    } catch {
      setUser(null);
      setSettings(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  const login = useCallback(async (email, password) => {
    const data = await api.login({ email, password });
    setUser(data.user);
    setSettings(data.settings);
    if (data.aiStatus) setAiStatus(data.aiStatus);
    return data;
  }, []);

  const signup = useCallback(async (name, email, password) => {
    const data = await api.signup({ name, email, password });
    setUser(data.user);
    setSettings(data.settings);
    if (data.aiStatus) setAiStatus(data.aiStatus);
    return data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setUser(null);
      setSettings(null);
    }
  }, []);

  const updateSettings = useCallback(async (patch) => {
    const data = await api.updateSettings(patch);
    setSettings(data.settings);
    if (data.aiStatus) setAiStatus(data.aiStatus);
    return data.settings;
  }, []);

  const updateProfile = useCallback(async (name) => {
    const data = await api.updateProfile({ name });
    setUser(data.user);
    return data.user;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        settings,
        aiStatus,
        loading,
        login,
        signup,
        logout,
        updateSettings,
        updateProfile,
        refreshMe,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

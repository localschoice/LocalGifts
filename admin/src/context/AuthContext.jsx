"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { authService } from "@/services/authService";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);   // { name, email, role, ...rest }
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    authService.resolveSession().then((session) => {
      setUser(session);
      setLoading(false);
    });
  }, []);

  const login = useCallback(async (credentials) => {
    const session = await authService.login(credentials);
    setUser(session);
    return session; // caller uses session.role to redirect
  }, []);

  const logout = useCallback(async () => {
    try { await authService.logout(user?.role); } catch { /* best-effort */ }
    setUser(null);
  }, [user?.role]);

  return (
    <AuthContext.Provider value={{ user, role: user?.role ?? null, scope: user?.scope ?? null, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuthContext() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuthContext must be used inside AuthProvider");
  return ctx;
}

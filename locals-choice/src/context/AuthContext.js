import React, { createContext, useContext, useState } from 'react';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [isOpen, setIsOpen] = useState(false);
  const [tab, setTab]       = useState('login');

  const open  = (initialTab = 'login') => { setTab(initialTab); setIsOpen(true); };
  const close = () => setIsOpen(false);

  return (
    <AuthContext.Provider value={{ isOpen, tab, setTab, open, close }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuthModal() {
  return useContext(AuthContext);
}

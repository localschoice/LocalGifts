'use client';

import { createContext, useContext } from 'react';

// True inside the customer (shell) group, whose TopNav already carries the NL | EN switch; PageHeader then leaves out its own.
const InShellContext = createContext(false);

export function InShellProvider({ children }) {
  return <InShellContext.Provider value>{children}</InShellContext.Provider>;
}

export const useInShell = () => useContext(InShellContext);

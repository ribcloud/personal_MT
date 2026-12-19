import React, { createContext, useContext, useEffect, useState } from 'react';

export type Theme = 'light' | 'dark' | 'classic';

export const THEME_OPTIONS: { id: Theme; label: string }[] = [
  { id: 'light', label: 'Claro' },
  { id: 'dark', label: 'Escuro' },
  { id: 'classic', label: 'Clássico' },
];

export const THEME_STORAGE_KEY = 'financas-mt-theme';

function readStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return stored === 'dark' || stored === 'classic' ? stored : 'light';
  } catch {
    return 'light';
  }
}

function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.classList.toggle('classic', theme === 'classic');
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    const color = theme === 'dark' ? '#1B110E' : theme === 'classic' ? '#090A1A' : '#FFF8F6';
    meta.setAttribute('content', color);
  }
}

interface ThemeContextValue {
  theme: Theme;
  cycleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  cycleTheme: () => undefined,
  setTheme: () => undefined,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>(readStoredTheme);

  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      /* theme still applies for this session */
    }
  }, [theme]);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        setTheme,
        cycleTheme: () => {
          const currentIndex = THEME_OPTIONS.findIndex((option) => option.id === theme);
          setTheme(THEME_OPTIONS[(currentIndex + 1) % THEME_OPTIONS.length].id);
        },
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

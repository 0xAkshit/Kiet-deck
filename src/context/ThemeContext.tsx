import React, { createContext, useContext, useEffect, useState } from 'react';
import { ThemeAccent } from '../types';

interface ThemeContextValue {
  isDark: boolean;
  accent: ThemeAccent;
  toggleDark: () => void;
  setAccent: (accent: ThemeAccent) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  isDark: false,
  accent: 'emerald',
  toggleDark: () => {},
  setAccent: () => {},
});

const ACCENT_TOKENS: Record<ThemeAccent, { solid: string; hover: string; soft: string; darkSolid: string }> = {
  emerald: {
    solid: '#EA580C', // Warm Burnt Orange (authentic college/editorial accent)
    hover: '#C2410C',
    soft: 'rgba(234, 88, 12, 0.11)',
    darkSolid: '#F97316',
  },
  ocean: {
    solid: '#2563EB', // Cobalt Blue
    hover: '#1D4ED8',
    soft: 'rgba(37, 99, 235, 0.11)',
    darkSolid: '#3B82F6',
  },
  coral: {
    solid: '#0F766E', // Deep Pine Teal
    hover: '#115E59',
    soft: 'rgba(15, 118, 110, 0.11)',
    darkSolid: '#14B8A6',
  },
};

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('cp_dark');
    if (saved !== null) return saved === 'true';
    return false;
  });

  const [accent, setAccentState] = useState<ThemeAccent>(() => {
    const saved = localStorage.getItem('cp_accent') as ThemeAccent | null;
    return saved && ACCENT_TOKENS[saved] ? saved : 'emerald';
  });

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', isDark ? 'dark' : 'light');
    const tokens = ACCENT_TOKENS[accent];
    root.style.setProperty('--accent', isDark ? tokens.darkSolid : tokens.solid);
    root.style.setProperty('--accent-solid', tokens.solid);
    root.style.setProperty('--accent-hover', tokens.hover);
    root.style.setProperty('--accent-soft', tokens.soft);
    localStorage.setItem('cp_dark', String(isDark));
    localStorage.setItem('cp_accent', accent);
  }, [isDark, accent]);

  const toggleDark = () => setIsDark((prev) => !prev);
  const setAccent = (next: ThemeAccent) => setAccentState(next);

  return (
    <ThemeContext.Provider value={{ isDark, accent, toggleDark, setAccent }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);

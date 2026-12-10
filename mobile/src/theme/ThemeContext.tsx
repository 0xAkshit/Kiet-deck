import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SystemUI from 'expo-system-ui';
import { ThemeAccent } from '../types';

export interface ThemeColors {
  canvas: string;
  surface: string;
  elevated: string;
  subtle: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentBg: string;
  accentSoft: string;
  safe: string;
  safeSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  onAccent: string;
  backdrop: string;
}

interface AccentDef {
  id: ThemeAccent;
  label: string;
  dark: string;
  light: string;
  softDark: string;
  softLight: string;
}

export const ACCENT_OPTIONS: AccentDef[] = [
  {
    id: 'emerald',
    label: 'Ember',
    dark: '#FF6B1A',
    light: '#EA580C',
    softDark: 'rgba(255, 107, 26, 0.16)',
    softLight: 'rgba(234, 88, 12, 0.11)',
  },
  {
    id: 'ocean',
    label: 'Cobalt',
    dark: '#4F8CFF',
    light: '#2563EB',
    softDark: 'rgba(79, 140, 255, 0.16)',
    softLight: 'rgba(37, 99, 235, 0.11)',
  },
  {
    id: 'coral',
    label: 'Jade',
    dark: '#10B981',
    light: '#0F766E',
    softDark: 'rgba(16, 185, 129, 0.16)',
    softLight: 'rgba(15, 118, 110, 0.11)',
  },
];

interface ThemeContextValue {
  isDark: boolean;
  accent: ThemeAccent;
  colors: ThemeColors;
  toggleDark: () => void;
  setAccent: (accent: ThemeAccent) => void;
}

const DARK_BASE = {
  canvas: '#000000',
  surface: '#0B0C10',
  elevated: '#12141B',
  subtle: '#1A1D27',
  border: '#1E222E',
  borderStrong: '#2D3244',
  textPrimary: '#FAFAFC',
  textSecondary: '#C5CAD8',
  textMuted: '#7E8599',
  safe: '#22C55E',
  safeSoft: 'rgba(34, 197, 94, 0.14)',
  warning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.15)',
  danger: '#EF4444',
  dangerSoft: 'rgba(239, 68, 68, 0.15)',
  onAccent: '#FFFFFF',
  backdrop: 'rgba(0, 0, 0, 0.76)',
};

const LIGHT_BASE = {
  canvas: '#F4F5F8',
  surface: '#FFFFFF',
  elevated: '#F8F9FC',
  subtle: '#EBEDF2',
  border: '#E2E5EE',
  borderStrong: '#CBD0DE',
  textPrimary: '#101116',
  textSecondary: '#434652',
  textMuted: '#6C7080',
  safe: '#16A34A',
  safeSoft: 'rgba(22, 163, 74, 0.11)',
  warning: '#D97706',
  warningSoft: 'rgba(217, 119, 6, 0.12)',
  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.11)',
  onAccent: '#FFFFFF',
  backdrop: 'rgba(10, 12, 18, 0.56)',
};

const ThemeContext = createContext<ThemeContextValue>({
  isDark: true,
  accent: 'emerald',
  colors: {
    ...DARK_BASE,
    accent: ACCENT_OPTIONS[0].dark,
    accentBg: ACCENT_OPTIONS[0].dark,
    accentSoft: ACCENT_OPTIONS[0].softDark,
  },
  toggleDark: () => {},
  setAccent: () => {},
});

const DARK_STORAGE_KEY = 'kd_mobile_dark';
const ACCENT_STORAGE_KEY = 'kd_mobile_accent';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // AMOLED Dark First by default
  const [isDark, setIsDark] = useState(true);
  const [accent, setAccentState] = useState<ThemeAccent>('emerald');

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(DARK_STORAGE_KEY),
      AsyncStorage.getItem(ACCENT_STORAGE_KEY),
    ]).then(([savedDark, savedAccent]) => {
      if (savedDark !== null) {
        setIsDark(savedDark === 'true');
      }
      if (
        savedAccent === 'emerald' ||
        savedAccent === 'ocean' ||
        savedAccent === 'coral'
      ) {
        setAccentState(savedAccent);
      }
    });
  }, []);

  const toggleDark = () => {
    setIsDark((prev) => {
      const next = !prev;
      AsyncStorage.setItem(DARK_STORAGE_KEY, String(next)).catch(() => {});
      return next;
    });
  };

  const setAccent = (next: ThemeAccent) => {
    setAccentState(next);
    AsyncStorage.setItem(ACCENT_STORAGE_KEY, next).catch(() => {});
  };

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(isDark ? DARK_BASE.canvas : LIGHT_BASE.canvas).catch(() => {});
  }, [isDark]);

  const colors = useMemo<ThemeColors>(() => {
    const base = isDark ? DARK_BASE : LIGHT_BASE;
    const def = ACCENT_OPTIONS.find((a) => a.id === accent) || ACCENT_OPTIONS[0];
    const activeAccent = isDark ? def.dark : def.light;
    return {
      ...base,
      accent: activeAccent,
      accentBg: def.light,
      accentSoft: isDark ? def.softDark : def.softLight,
    };
  }, [isDark, accent]);

  return (
    <ThemeContext.Provider value={{ isDark, accent, colors, toggleDark, setAccent }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);

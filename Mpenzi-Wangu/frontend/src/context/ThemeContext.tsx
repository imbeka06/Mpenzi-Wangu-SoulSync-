import React, { createContext, useContext, useEffect, useState } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export type ThemeKey =
  | 'system'
  | 'light'
  | 'dark'
  | 'pink'
  | 'gold'
  | 'blue'
  | 'green'
  | 'lavender';

export interface ThemeColors {
  background: string;
  cardBg: string;
  primary: string;
  headerText: string;
  subText: string;
  border: string;
  inputText: string;
}

export const THEMES: Record<Exclude<ThemeKey, 'system'>, ThemeColors> = {
  light: {
    background: '#F7F7FA',
    cardBg: '#FFFFFF',
    primary: '#FF6B8B',
    headerText: '#1F2937',
    subText: '#6B7280',
    border: '#E5E7EB',
    inputText: '#111827',
  },
  pink: {
    background: '#FFF5F7',
    cardBg: '#FFFFFF',
    primary: '#FF6B8B',
    headerText: '#D81B60',
    subText: '#718096',
    border: '#FFD1DC',
    inputText: '#2D3748',
  },
  dark: {
    background: '#121212',
    cardBg: '#1E1E1E',
    primary: '#FF6B8B',
    headerText: '#FF8DA1',
    subText: '#A0AEC0',
    border: '#333333',
    inputText: '#FFFFFF',
  },
  gold: {
    background: '#1A1813',
    cardBg: '#2A261F',
    primary: '#D4AF37',
    headerText: '#F3E5AB',
    subText: '#C5A059',
    border: '#4A3E2C',
    inputText: '#F3E5AB',
  },
  blue: {
    background: '#F0F8FF',
    cardBg: '#FFFFFF',
    primary: '#3182CE',
    headerText: '#2B6CB0',
    subText: '#4A5568',
    border: '#BEE3F8',
    inputText: '#2D3748',
  },
  green: {
    background: '#F0FDF4',
    cardBg: '#FFFFFF',
    primary: '#10B981',
    headerText: '#047857',
    subText: '#4B5563',
    border: '#A7F3D0',
    inputText: '#1F2937',
  },
  lavender: {
    background: '#FAF5FF',
    cardBg: '#FFFFFF',
    primary: '#8B5CF6',
    headerText: '#6D28D9',
    subText: '#6B7280',
    border: '#DDD6FE',
    inputText: '#1F2937',
  },
};

const STORAGE_KEY = 'mpenzi_theme';

const isThemeKey = (value: any): value is ThemeKey =>
  value === 'system' || (typeof value === 'string' && value in THEMES);

export const resolveTheme = (
  key: ThemeKey,
  scheme: 'light' | 'dark' | null | undefined
): ThemeColors => {
  if (key === 'system') {
    return scheme === 'dark' ? THEMES.dark : THEMES.light;
  }
  return THEMES[key] || THEMES.light;
};

interface ThemeContextValue {
  themeKey: ThemeKey;
  colors: ThemeColors;
  isDark: boolean;
  setThemeKey: (key: ThemeKey) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  themeKey: 'system',
  colors: THEMES.light,
  isDark: false,
  setThemeKey: () => {},
});

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const systemScheme = useColorScheme();
  const [themeKey, setThemeKeyState] = useState<ThemeKey>('system');

  // Load saved choice. Default is "system" (follows the phone theme).
  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((saved) => {
        if (mounted && isThemeKey(saved)) setThemeKeyState(saved);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const setThemeKey = (key: ThemeKey) => {
    setThemeKeyState(key);
    AsyncStorage.setItem(STORAGE_KEY, key).catch(() => {});
  };

  const colors = resolveTheme(themeKey, systemScheme);
  const isDark = themeKey === 'system' ? systemScheme === 'dark' : themeKey !== 'light' && themeKey !== 'pink' && themeKey !== 'blue' && themeKey !== 'green' && themeKey !== 'lavender';

  return (
    <ThemeContext.Provider value={{ themeKey, colors, isDark, setThemeKey }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);

import { createContext } from 'react';

export type Theme = 'light' | 'dark';
export const ThemeContext = createContext<Theme>('light');
export const themeKey = 'resiliolab.theme';
export const darkPreference = window.matchMedia('(prefers-color-scheme: dark)');

export function savedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(themeKey);
    return value === 'dark' || value === 'light' ? value : null;
  } catch {
    return null;
  }
}

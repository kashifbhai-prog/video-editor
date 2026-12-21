import { create } from 'zustand';

// ---------------------------------------------------------------------------
// Editor colour theme (dark / light). The choice is kept in localStorage and
// applied as data-theme on <html>; editor/index.html applies it before the
// first paint, so the page never flashes the wrong theme. Dark is the default.
// ---------------------------------------------------------------------------

export type Theme = 'dark' | 'light';

const KEY = 'cutistic:theme';

function stored(): Theme {
  try {
    return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function apply(theme: Theme) {
  if (theme === 'light') document.documentElement.dataset.theme = 'light';
  else delete document.documentElement.dataset.theme;
}

export const useTheme = create<{ theme: Theme }>()(() => ({ theme: stored() }));

export function setTheme(theme: Theme) {
  apply(theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* storage unavailable: the theme still applies for this visit */
  }
  useTheme.setState({ theme });
}

export const toggleTheme = () => setTheme(useTheme.getState().theme === 'dark' ? 'light' : 'dark');

// Keep <html> in step with the stored choice (e.g. if the inline script did not run).
apply(useTheme.getState().theme);

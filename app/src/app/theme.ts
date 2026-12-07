import { Injectable, effect, signal } from '@angular/core';

export type ThemePref = 'system' | 'light' | 'dark';

const KEY = 'budget.theme';
// Status-bar colour matches the banknote band in each scheme.
const BAND = { light: '#7d3743', dark: '#57232e' };

// Storage can be blocked (private modes); the theme then simply follows the system.
function read(): ThemePref {
  try {
    return (localStorage.getItem(KEY) as ThemePref) || 'system';
  } catch {
    return 'system';
  }
}

function write(p: ThemePref) {
  try {
    if (p === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, p);
  } catch {
    /* not remembered, still applied */
  }
}

/** System by default; a manual Light or Dark override is remembered on this phone. */
@Injectable({ providedIn: 'root' })
export class Theme {
  readonly pref = signal<ThemePref>(read());

  constructor() {
    effect(() => {
      const p = this.pref();
      const root = document.documentElement;
      if (p === 'system') delete root.dataset['theme'];
      else root.dataset['theme'] = p;
      write(p);
      // index.html has one theme-color per scheme; a forced theme pins both to its colour.
      document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
        m.content = p === 'system' ? (m.media.includes('dark') ? BAND.dark : BAND.light) : BAND[p];
      });
    });
  }
}

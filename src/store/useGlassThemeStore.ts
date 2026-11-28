import { create } from 'zustand';
import { DesktopIslandDockMode, GlassThemeMode } from '../types/music';

interface GlassThemeState {
  glassTheme: GlassThemeMode;
  bassReactive: boolean;
  lowGpuGlass: boolean;
  islandDockMode: DesktopIslandDockMode;
  setGlassTheme: (mode: GlassThemeMode) => void;
  toggleGlassTheme: () => void;
  setBassReactive: (enabled: boolean) => void;
  setLowGpuGlass: (enabled: boolean) => void;
  setIslandDockMode: (mode: DesktopIslandDockMode) => void;
}

const STORAGE_KEY = 'aether-glass-theme-v1';

interface PersistedGlassPrefs {
  glassTheme: GlassThemeMode;
  bassReactive: boolean;
  lowGpuGlass: boolean;
  islandDockMode: DesktopIslandDockMode;
}

function readPersistedPrefs(): PersistedGlassPrefs {
  const defaults: PersistedGlassPrefs = {
    glassTheme: 'dark',
    bassReactive: true,
    lowGpuGlass: false,
    islandDockMode: 'taskbar',
  };
  try {
    if (typeof window === 'undefined' || !window.localStorage) return defaults;
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedGlassPrefs>;
    return {
      glassTheme: parsed.glassTheme === 'frost' ? 'frost' : 'dark',
      bassReactive: typeof parsed.bassReactive === 'boolean' ? parsed.bassReactive : true,
      lowGpuGlass: typeof parsed.lowGpuGlass === 'boolean' ? parsed.lowGpuGlass : false,
      islandDockMode: parsed.islandDockMode === 'top' ? 'top' : 'taskbar',
    };
  } catch {
    return defaults;
  }
}

function savePersistedPrefs(prefs: PersistedGlassPrefs): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    }
  } catch {
    // Ignore storage quota or sandbox errors
  }
}

const initial = readPersistedPrefs();

export const useGlassThemeStore = create<GlassThemeState>((set, get) => ({
  glassTheme: initial.glassTheme,
  bassReactive: initial.bassReactive,
  lowGpuGlass: initial.lowGpuGlass,
  islandDockMode: initial.islandDockMode,

  setGlassTheme: (glassTheme) => {
    set({ glassTheme });
    const { bassReactive, lowGpuGlass, islandDockMode } = get();
    savePersistedPrefs({ glassTheme, bassReactive, lowGpuGlass, islandDockMode });
  },

  toggleGlassTheme: () => {
    const next: GlassThemeMode = get().glassTheme === 'dark' ? 'frost' : 'dark';
    set({ glassTheme: next });
    const { bassReactive, lowGpuGlass, islandDockMode } = get();
    savePersistedPrefs({ glassTheme: next, bassReactive, lowGpuGlass, islandDockMode });
  },

  setBassReactive: (bassReactive) => {
    set({ bassReactive });
    const { glassTheme, lowGpuGlass, islandDockMode } = get();
    savePersistedPrefs({ glassTheme, bassReactive, lowGpuGlass, islandDockMode });
  },

  setLowGpuGlass: (lowGpuGlass) => {
    set({ lowGpuGlass });
    const { glassTheme, bassReactive, islandDockMode } = get();
    savePersistedPrefs({ glassTheme, bassReactive, lowGpuGlass, islandDockMode });
  },

  setIslandDockMode: (islandDockMode) => {
    set({ islandDockMode });
    const { glassTheme, bassReactive, lowGpuGlass } = get();
    savePersistedPrefs({ glassTheme, bassReactive, lowGpuGlass, islandDockMode });
  },
}));

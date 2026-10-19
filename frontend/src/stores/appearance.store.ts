import { create } from 'zustand';

/** A person's own look for the app and the public site. Branded event pages keep the organizer's look. */
export type Mode = 'light' | 'dark' | 'system';
export type PaletteKey = 'sunset' | 'ocean' | 'forest' | 'berry';

export interface Palette { key: PaletteKey; label: string; primary: string; secondary: string; accent: string }

/** "Sunset" is the platform brand: choosing it changes nothing, so an organization's own brand colours still show. */
export const PALETTES: Palette[] = [
  { key: 'sunset', label: 'Sunset', primary: '#E4572E', secondary: '#1F2A44', accent: '#F2B84B' },
  { key: 'ocean', label: 'Ocean', primary: '#0B7DC2', secondary: '#0A2A4A', accent: '#22D3EE' },
  { key: 'forest', label: 'Forest', primary: '#12803F', secondary: '#0E2E20', accent: '#FACC15' },
  { key: 'berry', label: 'Berry', primary: '#B02BC4', secondary: '#2A1146', accent: '#FB7185' },
];

const KEY = 'ek-appearance';

function read(): { mode: Mode; palette: PaletteKey } {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<{ mode: Mode; palette: PaletteKey }>;
    return {
      mode: v.mode === 'dark' || v.mode === 'system' ? v.mode : 'light',
      palette: PALETTES.some((p) => p.key === v.palette) ? (v.palette as PaletteKey) : 'sunset',
    };
  } catch { return { mode: 'light', palette: 'sunset' }; }
}

interface AppearanceState { mode: Mode; palette: PaletteKey; setMode: (m: Mode) => void; setPalette: (p: PaletteKey) => void }

export const useAppearance = create<AppearanceState>((set, get) => ({
  ...read(),
  setMode: (mode) => { set({ mode }); save(get()); },
  setPalette: (palette) => { set({ palette }); save(get()); },
}));

function save(s: { mode: Mode; palette: PaletteKey }) {
  try { localStorage.setItem(KEY, JSON.stringify({ mode: s.mode, palette: s.palette })); } catch { /* private mode: the choice just lasts for this visit */ }
}

export const paletteOf = (key: PaletteKey) => PALETTES.find((p) => p.key === key) ?? PALETTES[0]!;

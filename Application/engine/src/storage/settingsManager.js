// Application & Game Settings Manager
const SETTINGS_KEY = 'world_editor_game_settings';

export const DEFAULT_SETTINGS = {
  renderDistance: 5, // 3: 7x7 (min), 4: 9x9, 5: 11x11 (default), 7: 15x15, 10: 20x20 (max)
  speed: 14,         // 14: Normal, 20: Fast, 28: Turbo
  fov: 70,           // 60, 70 (default), 85
  showCoords: true,
  showFps: true,
  fogEnabled: true,
  fullbright: false,
  includeAirBlocks: false,
  structureIntegrity: 100
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch (e) {
    console.warn('Failed to parse settings from localStorage, using defaults', e);
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(newSettings) {
  try {
    const current = loadSettings();
    const updated = { ...current, ...newSettings };
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(updated));
    return updated;
  } catch (e) {
    console.warn('Failed to persist settings to localStorage', e);
    return { ...DEFAULT_SETTINGS, ...newSettings };
  }
}

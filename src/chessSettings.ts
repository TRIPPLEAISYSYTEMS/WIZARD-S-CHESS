import type { VoiceEngineMode } from './soundFX';

export type PieceFinish = 'stone' | 'marble' | 'metallic';
export type GraphicsQuality = 'high' | 'balanced' | 'performance' | 'battery_saver';
export type DuelCameraMode = 'cinematic' | 'subtle' | 'off';
export type LocationId =
  | 'cathedral'
  | 'moon'
  | 'battlefield'
  | 'ocean'
  | 'desert'
  | 'other_realm';

export interface LocationPreset {
  id: LocationId;
  name: string;
  subtitle: string;
  skyTop: string;
  skyBottom: string;
  fogColor: string;
  accentColor: string;
  tag: string;
}

export const LOCATION_PRESETS: LocationPreset[] = [
  {
    id: 'cathedral',
    name: 'Gothic Cathedral',
    subtitle: 'Vaulted arches, rose window & twin braziers',
    skyTop: '#0b1020',
    skyBottom: '#1c1824',
    fogColor: '#0b0e18',
    accentColor: '#d4af37',
    tag: 'Sanctum',
  },
  {
    id: 'moon',
    name: 'Lunar Mare',
    subtitle: 'Cratered regolith, monoliths & Earth in starfield',
    skyTop: '#02040a',
    skyBottom: '#101829',
    fogColor: '#090d16',
    accentColor: '#8ec5ff',
    tag: 'Low-G',
  },
  {
    id: 'battlefield',
    name: 'Siege Battlefield',
    subtitle: 'Ruined bastions, war banners, catapults & ash',
    skyTop: '#1f1010',
    skyBottom: '#4b2316',
    fogColor: '#26130e',
    accentColor: '#f58442',
    tag: 'Dusk War',
  },
  {
    id: 'ocean',
    name: 'Open Ocean',
    subtitle: 'Animated rolling waves, stone sea altar & beacons',
    skyTop: '#071b2b',
    skyBottom: '#16465c',
    fogColor: '#0e2d3d',
    accentColor: '#63d7eb',
    tag: 'Tides',
  },
  {
    id: 'desert',
    name: 'Desert Dunes',
    subtitle: 'Golden sand ridges, obelisks & sunset haze',
    skyTop: '#2e1d26',
    skyBottom: '#c97b3a',
    fogColor: '#6b4228',
    accentColor: '#f0b84d',
    tag: 'Sands',
  },
  {
    id: 'other_realm',
    name: 'Astral Realm',
    subtitle: 'Floating obsidian shards, portals & roaming beasts',
    skyTop: '#110621',
    skyBottom: '#31144d',
    fogColor: '#1a0a2d',
    accentColor: '#c084fc',
    tag: 'Creatures',
  },
];

export function getLocationById(id: string | undefined): LocationPreset {
  return LOCATION_PRESETS.find((loc) => loc.id === id) || LOCATION_PRESETS[0];
}

export interface AILevelConfig {
  id: number;
  slug: string;
  name: string;
  elo: number;
  tagline: string;
  depth: number;
  quiescenceDepth: number;
  blunderRate: number;
  noiseCp: number;
  timeBudgetMs: number;
  maxNodes: number;
}

export interface ThemeColors {
  lightPiece: string;
  darkPiece: string;
  lightFinish: PieceFinish;
  darkFinish: PieceFinish;
  lightSquare: string;
  darkSquare: string;
  trimMetal: string;
  flameAccent: string;
  ambientTint: string;
  fogColor: string;
  uiAccent: string;
}

export interface ThemePreset {
  id: string;
  name: string;
  subtitle: string;
  colors: ThemeColors;
}

export interface WizardChessSettings {
  aiLevelId: number;
  aiMoveDelayMs: number;
  themePresetId: string;
  locationId: LocationId;
  colors: ThemeColors;
  graphicsQuality: GraphicsQuality;
  soundEnabled: boolean;
  pieceVoicesEnabled: boolean;
  voiceEngine: VoiceEngineMode;
  voiceDucking: boolean;
  duelCameraMode: DuelCameraMode;
  kingFallDramatic: boolean;
  confirmBeforeBlunder: boolean;
}

export const AI_LEVELS: AILevelConfig[] = [
  {
    id: 1,
    slug: 'beginner',
    name: 'Beginner',
    elo: 400,
    tagline: 'Learns basic captures with frequent openings for you',
    depth: 1,
    quiescenceDepth: 0,
    blunderRate: 0.42,
    noiseCp: 240,
    timeBudgetMs: 40,
    maxNodes: 250,
  },
  {
    id: 2,
    slug: 'casual',
    name: 'Casual',
    elo: 650,
    tagline: 'Spots immediate threats while leaving tactical chances',
    depth: 1,
    quiescenceDepth: 1,
    blunderRate: 0.24,
    noiseCp: 130,
    timeBudgetMs: 60,
    maxNodes: 600,
  },
  {
    id: 3,
    slug: 'novice',
    name: 'Novice',
    elo: 900,
    tagline: 'Defends loose pieces and looks one reply ahead',
    depth: 2,
    quiescenceDepth: 1,
    blunderRate: 0.12,
    noiseCp: 75,
    timeBudgetMs: 90,
    maxNodes: 1500,
  },
  {
    id: 4,
    slug: 'apprentice',
    name: 'Apprentice',
    elo: 1150,
    tagline: 'Fights for central squares with solid piece placement',
    depth: 2,
    quiescenceDepth: 2,
    blunderRate: 0.05,
    noiseCp: 38,
    timeBudgetMs: 120,
    maxNodes: 3500,
  },
  {
    id: 5,
    slug: 'tactician',
    name: 'Tactician',
    elo: 1400,
    tagline: 'Calculates forks, pins, and sharp combinations',
    depth: 3,
    quiescenceDepth: 2,
    blunderRate: 0.0,
    noiseCp: 20,
    timeBudgetMs: 180,
    maxNodes: 9000,
  },
  {
    id: 6,
    slug: 'knight',
    name: 'Knight',
    elo: 1650,
    tagline: 'Disciplined positional play with active piece pressure',
    depth: 3,
    quiescenceDepth: 3,
    blunderRate: 0.0,
    noiseCp: 10,
    timeBudgetMs: 240,
    maxNodes: 18000,
  },
  {
    id: 7,
    slug: 'master',
    name: 'Master',
    elo: 1900,
    tagline: 'Punishes inaccuracies with deep exchange evaluation',
    depth: 3,
    quiescenceDepth: 4,
    blunderRate: 0.0,
    noiseCp: 5,
    timeBudgetMs: 320,
    maxNodes: 32000,
  },
  {
    id: 8,
    slug: 'international-master',
    name: 'International Master',
    elo: 2150,
    tagline: 'Strong strategic foresight and endgame king activity',
    depth: 4,
    quiescenceDepth: 4,
    blunderRate: 0.0,
    noiseCp: 2,
    timeBudgetMs: 420,
    maxNodes: 55000,
  },
  {
    id: 9,
    slug: 'grandmaster',
    name: 'Grandmaster',
    elo: 2400,
    tagline: 'Relentless deep pruning and surgical endgame technique',
    depth: 4,
    quiescenceDepth: 5,
    blunderRate: 0.0,
    noiseCp: 0,
    timeBudgetMs: 560,
    maxNodes: 85000,
  },
  {
    id: 10,
    slug: 'champion',
    name: 'Champion',
    elo: 2650,
    tagline: 'Maximum Sanctum strength with deep tactical precision',
    depth: 5,
    quiescenceDepth: 6,
    blunderRate: 0.0,
    noiseCp: 0,
    timeBudgetMs: 780,
    maxNodes: 130000,
  },
];

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'gothic-sanctum',
    name: 'Gothic Sanctum',
    subtitle: 'Warm candlelight, alabaster ivory & obsidian',
    colors: {
      lightPiece: '#e6dfd0',
      darkPiece: '#222630',
      lightFinish: 'marble',
      darkFinish: 'stone',
      lightSquare: '#dcd3c2',
      darkSquare: '#14171f',
      trimMetal: '#d4af37',
      flameAccent: '#ff8e32',
      ambientTint: '#9bc4ff',
      fogColor: '#080b14',
      uiAccent: '#d4af37',
    },
  },
  {
    id: 'moonlit-abbey',
    name: 'Moonlit Abbey',
    subtitle: 'Silver moonlight, frost marble & midnight slate',
    colors: {
      lightPiece: '#eef3f8',
      darkPiece: '#273142',
      lightFinish: 'marble',
      darkFinish: 'marble',
      lightSquare: '#cfd9e6',
      darkSquare: '#18212e',
      trimMetal: '#c6d1de',
      flameAccent: '#74b9ff',
      ambientTint: '#b4d4ff',
      fogColor: '#08101c',
      uiAccent: '#8ec5ff',
    },
  },
  {
    id: 'obsidian-forge',
    name: 'Obsidian Forge',
    subtitle: 'Ember-forged bronze, charcoal steel & basalt',
    colors: {
      lightPiece: '#d6a468',
      darkPiece: '#1b1718',
      lightFinish: 'metallic',
      darkFinish: 'stone',
      lightSquare: '#8e6b4f',
      darkSquare: '#141012',
      trimMetal: '#e07a38',
      flameAccent: '#ff5722',
      ambientTint: '#ff9e64',
      fogColor: '#120908',
      uiAccent: '#f58442',
    },
  },
  {
    id: 'emerald-cloister',
    name: 'Emerald Cloister',
    subtitle: 'Verdigris stone, sage jade & walnut marble',
    colors: {
      lightPiece: '#d7e6d6',
      darkPiece: '#1a2d26',
      lightFinish: 'marble',
      darkFinish: 'marble',
      lightSquare: '#b9ccb9',
      darkSquare: '#15251f',
      trimMetal: '#c9a653',
      flameAccent: '#3fd498',
      ambientTint: '#8fe3bf',
      fogColor: '#07120e',
      uiAccent: '#52d19c',
    },
  },
  {
    id: 'royal-ivory',
    name: 'Royal Ivory & Gold',
    subtitle: 'Sunlit limestone, pearl ivory & burnished gold',
    colors: {
      lightPiece: '#f4ecdb',
      darkPiece: '#3a2a24',
      lightFinish: 'marble',
      darkFinish: 'marble',
      lightSquare: '#eae0cc',
      darkSquare: '#33251f',
      trimMetal: '#e6be4c',
      flameAccent: '#ffb84d',
      ambientTint: '#ffe8bf',
      fogColor: '#130f0b',
      uiAccent: '#f0c44d',
    },
  },
  {
    id: 'frost-citadel',
    name: 'Frost Citadel',
    subtitle: 'Glacial quartz, sapphire stone & platinum',
    colors: {
      lightPiece: '#e1f2f7',
      darkPiece: '#1a2c47',
      lightFinish: 'marble',
      darkFinish: 'metallic',
      lightSquare: '#cce2eb',
      darkSquare: '#16253b',
      trimMetal: '#9fd8eb',
      flameAccent: '#5ce1e6',
      ambientTint: '#9de5f5',
      fogColor: '#07111a',
      uiAccent: '#63d7eb',
    },
  },
];

export function isLikelyMobileDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = Boolean(window.matchMedia?.('(pointer: coarse)')?.matches);
  const narrow = window.innerWidth <= 900;
  const uaMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
  return coarse || uaMobile || (narrow && 'ontouchstart' in window);
}

export function getDefaultGraphicsQuality(): GraphicsQuality {
  return isLikelyMobileDevice() ? 'performance' : 'high';
}

export const DEFAULT_SETTINGS: WizardChessSettings = {
  aiLevelId: 5,
  aiMoveDelayMs: 550,
  themePresetId: 'gothic-sanctum',
  locationId: 'cathedral',
  colors: { ...THEME_PRESETS[0].colors },
  graphicsQuality: getDefaultGraphicsQuality(),
  soundEnabled: true,
  pieceVoicesEnabled: true,
  voiceEngine: 'auto',
  voiceDucking: true,
  duelCameraMode: 'cinematic',
  kingFallDramatic: true,
  confirmBeforeBlunder: true,
};

const STORAGE_KEY = 'wizard_chess_settings_v1';

export function getAILevelById(id: number): AILevelConfig {
  return AI_LEVELS.find((lvl) => lvl.id === id) || AI_LEVELS[4];
}

export function loadWizardSettings(): WizardChessSettings {
  const defaultQuality = getDefaultGraphicsQuality();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...DEFAULT_SETTINGS,
        graphicsQuality: defaultQuality,
        colors: { ...DEFAULT_SETTINGS.colors },
      };
    }
    const parsed = JSON.parse(raw) as Partial<WizardChessSettings>;
    const aiLevel = getAILevelById(Number(parsed.aiLevelId) || DEFAULT_SETTINGS.aiLevelId);
    const preset = THEME_PRESETS.find((p) => p.id === parsed.themePresetId);
    const baseColors = preset ? preset.colors : DEFAULT_SETTINGS.colors;
    const rawDelay = typeof parsed.aiMoveDelayMs === 'number' ? parsed.aiMoveDelayMs : DEFAULT_SETTINGS.aiMoveDelayMs;

    return {
      aiLevelId: aiLevel.id,
      aiMoveDelayMs: Math.max(0, Math.min(2000, Math.round(rawDelay))),
      themePresetId: parsed.themePresetId || DEFAULT_SETTINGS.themePresetId,
      locationId: getLocationById(parsed.locationId).id,
      colors: {
        ...baseColors,
        ...(parsed.colors || {}),
      },
      graphicsQuality:
        parsed.graphicsQuality === 'performance' ||
        parsed.graphicsQuality === 'balanced' ||
        parsed.graphicsQuality === 'battery_saver' ||
        parsed.graphicsQuality === 'high'
          ? parsed.graphicsQuality
          : defaultQuality,
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      pieceVoicesEnabled: typeof parsed.pieceVoicesEnabled === 'boolean' ? parsed.pieceVoicesEnabled : true,
      voiceEngine:
        parsed.voiceEngine === 'neural' || parsed.voiceEngine === 'device' ? parsed.voiceEngine : 'auto',
      voiceDucking: typeof parsed.voiceDucking === 'boolean' ? parsed.voiceDucking : true,
      duelCameraMode:
        parsed.duelCameraMode === 'subtle' || parsed.duelCameraMode === 'off'
          ? parsed.duelCameraMode
          : 'cinematic',
      kingFallDramatic: typeof parsed.kingFallDramatic === 'boolean' ? parsed.kingFallDramatic : true,
      confirmBeforeBlunder:
        typeof parsed.confirmBeforeBlunder === 'boolean' ? parsed.confirmBeforeBlunder : true,
    };
  } catch {
    return {
      ...DEFAULT_SETTINGS,
      graphicsQuality: defaultQuality,
      colors: { ...DEFAULT_SETTINGS.colors },
    };
  }
}

export function saveWizardSettings(settings: WizardChessSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors in restricted webviews
  }
}

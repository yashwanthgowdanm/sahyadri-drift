// Everything that is remembered between visits lives in localStorage under one key. Private windows may refuse it: then we just forget.
import type { QualityId } from '../render/quality';
import type { DifficultyId } from '../data/race';
import type { Tune } from '../data/cars';

export type Action = 'up' | 'down' | 'left' | 'right' | 'handbrake' | 'boost' | 'camera' | 'reset' | 'pause' | 'mute';
export const DEFAULT_KEYS: Record<Action, string[]> = { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], handbrake: ['Space'], boost: ['ShiftLeft', 'KeyE'], camera: ['KeyC'], reset: ['KeyR'], pause: ['Escape', 'KeyP'], mute: ['KeyM'] };
export const ACTION_NAMES: Record<Action, string> = { up: 'Accelerate', down: 'Brake / reverse', left: 'Steer left', right: 'Steer right', handbrake: 'Handbrake', boost: 'Boost', camera: 'Change camera', reset: 'Put car back on road', pause: 'Pause', mute: 'Mute' };

export interface RouteRecord { time?: number; splits?: number[]; car?: string; drift?: number; place?: number }
export interface Save {
  setup: { route: string; difficulty: DifficultyId; grid: number; car: string; livery: string; color: number; tune: Tune; assist: boolean; cones: boolean };
  settings: { quality: QualityId; probed: boolean; autoQuality: boolean; master: number; engine: number; effects: number; mute: boolean; camera: number; units: 'km/h' | 'mph' };
  keys: Record<Action, string[]>; records: Record<string, RouteRecord>; unlocked: string[]; bestDrift: number; wins: number; races: number;
}
const KEY = 'sahyadri-drift/v1';
const fresh = (): Save => ({
  setup: { route: 'tamhini', difficulty: 'club', grid: 8, car: 'ghatrunner', livery: 'works', color: 0, tune: { bias: 0, suspension: 'Sport' }, assist: true, cones: false },
  settings: { quality: /Mobi|Android|iPhone|iPad/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && innerWidth < 1100) ? 'low' : 'medium', probed: false, autoQuality: true, master: 0.7, engine: 0.8, effects: 0.9, mute: false, camera: 0, units: 'km/h' },
  keys: structuredClone(DEFAULT_KEYS), records: {}, unlocked: [], bestDrift: 0, wins: 0, races: 0,
});
function load(): Save { const f = fresh(); try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { ...f, ...s, setup: { ...f.setup, ...s.setup, tune: { ...f.setup.tune, ...s.setup?.tune } }, settings: { ...f.settings, ...s.settings }, keys: { ...f.keys, ...s.keys } }; } catch { return f; } }
export const save = load();
/** Exotics keep their own times, so a hypercar never wipes out a hatchback's record. */
export const recordKey = (route: string, cls: string) => (cls === 'exotic' ? route + ':exotic' : route);
export function store() { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* storage refused or full */ } }
export function clearRecords() { save.records = {}; save.unlocked = []; save.bestDrift = 0; save.wins = 0; save.races = 0; store(); }

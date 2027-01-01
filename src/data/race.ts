export type DifficultyId = 'chill' | 'club' | 'pro' | 'ace';
export interface Difficulty {
  id: DifficultyId; name: string; note: string;
  skill: number;      // corner speed as a share of what the tyres allow
  precision: number;  // how closely rivals hold the racing line, 0..1
  exit: number;       // share of engine power used out of bends
  bandUp: number;     // most a rival may speed up when far behind you
  bandDown: number;   // most a rival may ease off when far ahead
  mistakes: number;   // slides per minute
  recovery: number;   // seconds lost in a slide
}
export const DIFFICULTIES: Difficulty[] = [
  { id: 'chill', name: 'Chill', note: 'Rivals leave room, brake early and wait for you.', skill: 0.7, precision: 0.45, exit: 0.66, bandUp: 0.05, bandDown: 0.16, mistakes: 1.3, recovery: 1.8 },
  { id: 'club', name: 'Club', note: 'A fair fight. Clean laps win it.', skill: 0.8, precision: 0.7, exit: 0.8, bandUp: 0.05, bandDown: 0.1, mistakes: 0.8, recovery: 1.3 },
  { id: 'pro', name: 'Pro', note: 'They hold the line and punish every lift.', skill: 0.89, precision: 0.88, exit: 0.92, bandUp: 0.04, bandDown: 0.05, mistakes: 0.4, recovery: 0.9 },
  { id: 'ace', name: 'Monsoon Ace', note: 'Near-perfect lines, hardly any waiting. Use your boost.', skill: 0.96, precision: 0.97, exit: 1, bandUp: 0.03, bandDown: 0.02, mistakes: 0.15, recovery: 0.6 },
];
export const difficultyById = (id: string) => DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[1];

export interface Rival { name: string; short: string; car: string; /** what they bring to an exotics race */ exotic: string; base: string; second: string; pattern: number; number: number; nerve: number }
/** Invented drivers. nerve -1..1 shifts pace a little, so the order is different every time but never random. */
export const RIVALS: Rival[] = [
  { name: 'Vikram Salunkhe', short: 'VIK', car: 'konkan', exotic: 'indra', base: '#e8e6df', second: '#d6402a', pattern: 3, number: 21, nerve: 0.9 },
  { name: 'Ananya Shetty', short: 'ANA', car: 'ghatrunner', exotic: 'vayu', base: '#0f6e66', second: '#f4d35e', pattern: 1, number: 7, nerve: 0.7 },
  { name: 'Zubin Mistry', short: 'ZUB', car: 'deccan', exotic: 'arka', base: '#5b1220', second: '#d9b166', pattern: 2, number: 44, nerve: 0.4 },
  { name: 'Kaveri Gowda', short: 'KAV', car: 'sahyadri', exotic: 'vidyut', base: '#e26a1c', second: '#14233a', pattern: 5, number: 18, nerve: 0.5 },
  { name: 'Rohan D\'Souza', short: 'ROH', car: 'chikki', exotic: 'moti', base: '#f2c218', second: '#1b4b8f', pattern: 1, number: 33, nerve: 0.1 },
  { name: 'Meera Joshi', short: 'MEE', car: 'padmini', exotic: 'arka', base: '#8fb8ad', second: '#fbf6e9', pattern: 2, number: 62, nerve: -0.1 },
  { name: 'Imran Shaikh', short: 'IMR', car: 'konkan', exotic: 'gaur', base: '#173d7a', second: '#f0c02e', pattern: 3, number: 5, nerve: -0.3 },
  { name: 'Tara Naik', short: 'TAR', car: 'chikki', exotic: 'moti', base: '#c8331f', second: '#f4efe2', pattern: 4, number: 90, nerve: -0.5 },
  { name: 'Suresh Poojary', short: 'SUR', car: 'padmini', exotic: 'vayu', base: '#1d1d1f', second: '#f0c02e', pattern: 2, number: 11, nerve: -0.8 },
];

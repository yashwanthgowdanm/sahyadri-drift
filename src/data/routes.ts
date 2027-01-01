// The ten ghats. Real climbs run 10 km and more; each is compressed to 3-4.5 km so a race lasts
// two to four minutes, keeping what makes the road itself: its rhythm, weather, rock and landmarks.
export type LandmarkKind =
  | 'waterfall' | 'viaduct' | 'railbridge' | 'gallery' | 'checkpost' | 'teastall' | 'shrine'
  | 'fort' | 'windmills' | 'lake' | 'viewpoint' | 'village' | 'hoarding' | 'mast';

/** at = fraction of the route, side = -1 left / +1 right, size = scale, text = words on signs */
export interface Landmark { kind: LandmarkKind; at: number; side?: -1 | 1; size?: number; text?: string }

export interface Mood {
  /** sun height and compass direction in degrees (0 = east = ahead, 180 = west = behind, 90 = south) */
  sunEl: number; sunAz: number; sunPower: number;
  sunColor: string; zenith: string; horizon: string; glow: string; cloud: string; ground: string;
  /** cloud cover 0..1 and overall sky light */
  cover: number; light: number; exposure: number;
  /** fog density at start, middle and top of the climb, and how high the layer reaches above the road */
  fog: [number, number, number]; fogTop: number; fogTint: string;
  rain: number; wet: number; warm: number;
}

export interface RouteDef {
  id: string; no: number; name: string; native: string; from: string; to: string; state: string;
  blurb: string; tags: string[];
  /** path notation is explained in sim/track.ts */
  path: string;
  /** [fraction of route, metres above sea] */
  elevation: [number, number][];
  width: number; wide?: [number, number, number][]; bridges?: [number, number][]; roll?: number;
  /** which side the mountain stands on while heading east: -1 north, +1 south; tilt = steepness across */
  mountain: -1 | 1; tilt: number; relief: number; mesa: number;
  grip: number; seed: number;
  /** vegetation 0..1: palms and village near the coast, forest, shola-grassland near the top */
  palms: number; forest: number; grass: number; rock: 'laterite' | 'basalt' | 'mixed';
  mood: Mood; /** humps on the straights that throw a fast car into the air */ crests?: number; night?: boolean; landmarks: Landmark[];
}

const gold: Mood = { sunEl: 11, sunAz: 28, sunPower: 3.4, sunColor: '#ffc78a', zenith: '#4d7fae', horizon: '#f0c9a0', glow: '#ffb469', cloud: '#fff1e2', ground: '#5d5a48', cover: 0.42, light: 1, exposure: 1.05, fog: [0.0016, 0.0022, 0.0012], fogTop: 70, fogTint: '#fff4e6', rain: 0, wet: 0.12, warm: 0.02 };
const mist: Mood = { sunEl: 16, sunAz: -35, sunPower: 1.5, sunColor: '#ffe9cf', zenith: '#8ea3b0', horizon: '#d8dcd6', glow: '#fff0d8', cloud: '#eef1f0', ground: '#4f5648', cover: 0.8, light: 1.05, exposure: 1.08, fog: [0.0036, 0.0066, 0.0034], fogTop: 34, fogTint: '#f4f8f8', rain: 0, wet: 0.45, warm: 0 };
const monsoon: Mood = { sunEl: 22, sunAz: 150, sunPower: 0.9, sunColor: '#e9eef2', zenith: '#66747d', horizon: '#b9c3c4', glow: '#dfe6e4', cloud: '#c9d1d3', ground: '#3f473d', cover: 0.97, light: 1.05, exposure: 1.1, fog: [0.0035, 0.006, 0.0045], fogTop: 60, fogTint: '#eef4f6', rain: 1, wet: 0.62, warm: -0.015 };

/** Clear night with a moon: the sky picture is already dark, lamps do the rest. */
const night: Mood = { sunEl: 26, sunAz: -50, sunPower: 0.34, sunColor: '#a9c6ff', zenith: '#0a1020', horizon: '#1a2638', glow: '#2b3a54', cloud: '#1b2536', ground: '#0c0f0d', cover: 0.35, light: 1, exposure: 1.75, fog: [0.0035, 0.005, 0.003], fogTop: 42, fogTint: '#ffffff', rain: 0, wet: 0.3, warm: 0 };

export const ROUTES: RouteDef[] = [
  {
    id: 'tamhini', no: 1, name: 'Tamhini Ghat', native: 'ताम्हिणी घाट', from: 'Konkan', to: 'Mulshi', state: 'Maharashtra',
    blurb: 'Hairpins strung through a misted valley, then the lake opens out at the top.',
    tags: ['Mist', 'Hairpins', 'Damp'],
    path: 's230 h28/130 s90 h-30/90 s70 h-82/45 s120 h80/17 s150 h-80/17 s130 h78/18 s110 h20/40 s120 h-45/60 s100 h40/55 s90 h84/34 s100 h-82/18 s140 h82/18 s120 h-20/42 s130 h35/90 s110 h-40/75 s120 h-78/40 s90 h70/20 s130 h0/60 s120 h-30/110 s150 h25/120 s170 h0/140 s260',
    elevation: [[0, 9], [0.08, 14], [0.2, 48], [0.5, 142], [0.75, 214], [0.88, 232], [1, 234]],
    width: 9.6, mountain: -1, tilt: 0.55, relief: 46, mesa: 0.35, grip: 0.95, seed: 11, palms: 0.5, forest: 0.95, grass: 0.5, rock: 'mixed',
    mood: mist,
    landmarks: [{ kind: 'village', at: 0.03, side: 1 }, { kind: 'waterfall', at: 0.27, side: -1, size: 1 }, { kind: 'teastall', at: 0.41, side: 1, text: 'गरम चहा · HOT CHAI' }, { kind: 'waterfall', at: 0.56, side: -1, size: 1.3 }, { kind: 'shrine', at: 0.69, side: -1 }, { kind: 'lake', at: 0.95, side: 1 }, { kind: 'viewpoint', at: 0.86, side: 1 }],
  },
  {
    crests: 1, id: 'malshej', no: 2, name: 'Malshej Ghat', native: 'माळशेज घाट', from: 'Kalyan', to: 'Junnar plateau', state: 'Maharashtra',
    blurb: 'A ledge cut into sheer basalt. Waterfalls land beside the road, and sometimes on it.',
    tags: ['Waterfalls', 'Cliff ledge', 'Wet patches'],
    path: 's260 h-25/140 s140 h22/120 s120 h62/70 s110 h10/60 s90 h-48/55 s120 h-5/70 s140 h50/60 s90 h85/32 s110 h-70/19 s120 h-20/50 s100 h38/58 s120 h-15/64 s90 h-60/48 s110 h15/42 s120 h66/52 s100 h15/46 s130 h-35/80 s130 h20/85 s120 h60/60 s100 h0/55 s160 h-20/140 s180 h0/160 s250',
    elevation: [[0, 12], [0.1, 22], [0.25, 74], [0.55, 176], [0.8, 262], [0.9, 276], [1, 278]],
    width: 10, mountain: -1, tilt: 1.15, relief: 60, mesa: 0.85, grip: 0.95, seed: 22, palms: 0.25, forest: 0.55, grass: 0.85, rock: 'basalt',
    mood: { ...mist, sunEl: 24, sunAz: 60, sunPower: 2.1, cover: 0.68, zenith: '#6f93ab', horizon: '#dfe3dc', fog: [0.0022, 0.004, 0.0026], fogTop: 55, wet: 0.5 },
    landmarks: [{ kind: 'village', at: 0.03, side: 1 }, { kind: 'waterfall', at: 0.22, side: -1, size: 1.5 }, { kind: 'gallery', at: 0.335, side: -1, size: 70 }, { kind: 'waterfall', at: 0.44, side: -1, size: 2 }, { kind: 'waterfall', at: 0.6, side: -1, size: 1.6 }, { kind: 'viewpoint', at: 0.67, side: 1 }, { kind: 'waterfall', at: 0.74, side: -1, size: 1.3 }, { kind: 'lake', at: 0.93, side: -1 }],
  },
  {
    id: 'amboli', no: 3, name: 'Amboli Ghat', native: 'आंबोली घाट', from: 'Sawantwadi', to: 'Belagavi', state: 'Maharashtra',
    blurb: 'Full monsoon. Fast sweepers in heavy spray, with a great fall at two-thirds height.',
    tags: ['Heavy rain', 'Sweepers', 'Standing water'],
    path: 's250 h30/170 s150 h-32/150 s160 h18/180 s110 h58/85 s130 h-28/80 s150 h30/110 s120 h-42/95 s140 h10/120 s110 h64/62 s100 h-30/56 s130 h20/120 s150 h-50/78 s120 h6/74 s140 h48/92 s120 h-18/88 s160 h30/130 s150 h-24/140 s170 h0/170 s260',
    elevation: [[0, 10], [0.1, 18], [0.3, 78], [0.6, 168], [0.82, 236], [0.92, 246], [1, 247]],
    width: 10.4, mountain: 1, tilt: 0.6, relief: 50, mesa: 0.3, grip: 0.84, seed: 33, palms: 0.8, forest: 1, grass: 0.35, rock: 'laterite',
    mood: monsoon,
    landmarks: [{ kind: 'village', at: 0.03, side: -1 }, { kind: 'hoarding', at: 0.12, side: 1, text: 'RAIN AHEAD · ALSO RAIN BEHIND' }, { kind: 'waterfall', at: 0.31, side: 1, size: 1.1 }, { kind: 'teastall', at: 0.47, side: -1, text: 'भजी · BHAJI · CHAI' }, { kind: 'waterfall', at: 0.65, side: 1, size: 2.4 }, { kind: 'shrine', at: 0.78, side: 1 }, { kind: 'mast', at: 0.94, side: 1 }],
  },
  {
    crests: 2, id: 'bhor', no: 4, name: 'Bhor Ghat', native: 'बोर घाट', from: 'Khopoli', to: 'Khandala', state: 'Maharashtra',
    blurb: 'The old trunk road. Fast and steep, under and over the stone viaducts of the railway incline.',
    tags: ['Viaducts', 'Fast climb', 'Golden hour'],
    path: 's300 h-20/200 s160 h26/170 s180 h-12/160 s120 h-58/70 s130 h10/64 s170 h52/72 s110 h-82/22 s130 h62/24 s120 h0/70 s190 h-36/110 s150 h28/100 s170 h72/50 s90 h-20/48 s150 h34/130 s170 h-28/120 s160 h12/190 s190 h0/200 s270',
    elevation: [[0, 14], [0.09, 20], [0.28, 92], [0.58, 196], [0.8, 262], [0.9, 272], [1, 273]],
    width: 11, bridges: [[0.215, 90], [0.63, 110]], mountain: -1, tilt: 0.75, relief: 62, mesa: 0.8, grip: 1, seed: 44, palms: 0.35, forest: 0.6, grass: 0.75, rock: 'basalt',
    mood: gold,
    landmarks: [{ kind: 'village', at: 0.03, side: 1 }, { kind: 'checkpost', at: 0.085, text: 'KHOPOLI TOLL · खोपोली' }, { kind: 'viaduct', at: 0.335, side: 1, size: 1.1 }, { kind: 'gallery', at: 0.5, side: -1, size: 60 }, { kind: 'viaduct', at: 0.72, side: -1, size: 1 }, { kind: 'teastall', at: 0.79, side: 1, text: 'CHIKKI · चिक्की' }, { kind: 'viewpoint', at: 0.9, side: 1 }, { kind: 'village', at: 0.965, side: -1 }],
  },
  {
    night: true, id: 'kumbharli', no: 5, name: 'Kumbharli Ghat', native: 'कुंभार्ली घाट', from: 'Chiplun', to: 'Karad', state: 'Maharashtra',
    blurb: 'Night. Eight switchbacks stacked one above the next, and the headlamps of the field climbing above you.',
    tags: ['Night', 'Switchbacks', 'Technical'],
    path: 's230 h35/110 s90 h-60/50 s90 h84/16 s135 h-84/16 s140 h84/17 s130 h-84/16 s140 h80/17 s120 h10/36 s110 h-40/60 s80 h-86/30 s110 h84/16 s130 h-84/17 s140 h82/16 s120 h-50/28 s100 h20/60 s110 h-20/90 s130 h40/80 s110 h0/90 s160 h-15/150 s140 h0/170 s250',
    elevation: [[0, 8], [0.08, 14], [0.25, 72], [0.5, 166], [0.75, 250], [0.87, 272], [1, 274]],
    width: 9.4, mountain: -1, tilt: 0.5, relief: 48, mesa: 0.55, grip: 1, seed: 55, palms: 0.5, forest: 0.75, grass: 0.7, rock: 'laterite',
    mood: { ...night, sunEl: 26, sunAz: -50, fog: [0.003, 0.004, 0.0026], wet: 0.22 },
    landmarks: [{ kind: 'village', at: 0.03, side: -1 }, { kind: 'shrine', at: 0.14, side: 1 }, { kind: 'hoarding', at: 0.3, side: 1, text: 'EIGHT BENDS · ONE BRAKE PEDAL' }, { kind: 'teastall', at: 0.505, side: 1, text: 'वडा पाव · VADA PAV' }, { kind: 'viewpoint', at: 0.77, side: 1 }, { kind: 'windmills', at: 0.95, side: -1 }],
  },
  {
    night: true, id: 'chorla', no: 6, name: 'Chorla Ghat', native: 'चोर्ला घाट', from: 'Goa border', to: 'Belagavi', state: 'Goa / Karnataka',
    blurb: 'Black forest, fireflies, and a tunnel of your own light. Left-right-left until your hands find the beat.',
    tags: ['Night', 'Deep canopy', 'Chicanes'],
    path: 's230 h-35/80 s60 h30/60 s60 h-32/55 s60 h35/55 s70 h-30/60 s90 h48/50 s60 h-20/46 s60 h42/48 s60 h-40/46 s90 h-80/34 s90 h60/20 s90 h-10/46 s60 h45/44 s60 h-25/44 s60 h38/46 s70 h-44/48 s90 h20/52 s60 h-38/50 s60 h34/50 s80 h78/36 s80 h-60/21 s110 h0/50 s60 h35/60 s60 h-30/56 s70 h28/64 s90 h-18/90 s130 h0/120 s250',
    elevation: [[0, 16], [0.08, 22], [0.3, 82], [0.6, 168], [0.84, 228], [0.92, 236], [1, 237]],
    width: 9.4, mountain: 1, tilt: 0.55, relief: 44, mesa: 0.25, grip: 0.97, seed: 66, palms: 0.7, forest: 1, grass: 0.3, rock: 'laterite',
    mood: { ...night, sunEl: 34, sunAz: 40, sunPower: 0.2, sunColor: '#9fc4ee', exposure: 1.95, fog: [0.005, 0.007, 0.004], fogTop: 30, wet: 0.34 },
    landmarks: [{ kind: 'checkpost', at: 0.07, text: 'GOA BORDER · गोंय' }, { kind: 'shrine', at: 0.24, side: 1 }, { kind: 'waterfall', at: 0.4, side: 1, size: 1 }, { kind: 'teastall', at: 0.55, side: -1, text: 'CHAI · KOKUM · सरबत' }, { kind: 'hoarding', at: 0.7, side: -1, text: 'TIGERS DO NOT USE INDICATORS' }, { kind: 'viewpoint', at: 0.9, side: -1 }],
  },
  {
    id: 'agumbe', no: 7, name: 'Agumbe Ghat', native: 'ಆಗುಂಬೆ ಘಾಟಿ', from: 'Udupi coast', to: 'Agumbe', state: 'Karnataka',
    blurb: 'Tight blind hairpins through rainforest to the sunset point. Sound the horn, then commit.',
    tags: ['Blind hairpins', 'Rainforest', 'Sunset'],
    path: 's210 h-30/70 s70 h50/46 s70 h-84/15 s95 h84/14 s90 h-86/14 s110 h86/14 s95 h-80/15 s90 h-10/30 s80 h55/34 s60 h-82/14 s100 h86/14 s100 h-86/14 s95 h84/14 s105 h-84/15 s90 h10/26 s90 h-45/40 s70 h80/18 s90 h-82/14 s100 h40/20 s90 h-25/50 s100 h20/80 s130 h0/120 s240',
    elevation: [[0, 9], [0.08, 14], [0.25, 72], [0.55, 172], [0.82, 250], [0.91, 262], [1, 263]],
    width: 9, mountain: 1, tilt: 0.6, relief: 46, mesa: 0.15, grip: 0.93, seed: 77, palms: 0.9, forest: 1, grass: 0.2, rock: 'laterite',
    mood: { ...gold, sunEl: 7, sunAz: 168, sunPower: 3.3, sunColor: '#ffab66', zenith: '#50648c', horizon: '#eeb083', glow: '#ff9347', cloud: '#ffdcc0', cover: 0.55, fog: [0.003, 0.0045, 0.0018], fogTop: 36, fogTint: '#ffeadd', wet: 0.4, exposure: 1.12, warm: 0.03 },
    landmarks: [{ kind: 'village', at: 0.03, side: 1 }, { kind: 'hoarding', at: 0.11, side: 1, text: 'HORN OK · BEND NOT OK' }, { kind: 'shrine', at: 0.3, side: 1 }, { kind: 'waterfall', at: 0.46, side: 1, size: 1.1 }, { kind: 'teastall', at: 0.6, side: -1, text: 'KASHAYA · BAJJI' }, { kind: 'viewpoint', at: 0.88, side: -1, text: 'SUNSET POINT' }],
  },
  {
    crests: 3, id: 'charmadi', no: 8, name: 'Charmadi Ghat', native: 'ಚಾರ್ಮಾಡಿ ಘಾಟಿ', from: 'Mangaluru', to: 'Chikkamagaluru', state: 'Karnataka',
    blurb: 'Long straights that vanish over crests into bends you must already know.',
    tags: ['High speed', 'Crests', 'Grassland'],
    path: 's340 h22/160 s260 h-26/130 s280 h34/110 s240 h-38/90 s90 h-76/50 s210 h48/40 s250 h-22/110 s280 h30/120 s230 h-50/76 s240 h20/90 s260 h-24/130 s250 h0/180 s280',
    elevation: [[0, 11], [0.08, 17], [0.3, 92], [0.6, 198], [0.84, 276], [0.93, 288], [1, 289]],
    width: 10.6, roll: 1.35, mountain: -1, tilt: 0.6, relief: 74, mesa: 0.1, grip: 1, seed: 88, palms: 0.5, forest: 0.5, grass: 1, rock: 'mixed',
    mood: { ...gold, sunEl: 15, sunAz: -24, sunPower: 3.6, sunColor: '#ffd49c', zenith: '#3f78ad', horizon: '#ecd7b4', glow: '#ffc680', cover: 0.5, fog: [0.0014, 0.0016, 0.0008], fogTop: 90, wet: 0.06 },
    landmarks: [{ kind: 'village', at: 0.03, side: 1 }, { kind: 'waterfall', at: 0.28, side: -1, size: 1.2 }, { kind: 'hoarding', at: 0.4, side: 1, text: 'CREST AHEAD · FAITH REQUIRED' }, { kind: 'waterfall', at: 0.53, side: -1, size: 1.4 }, { kind: 'teastall', at: 0.68, side: 1, text: 'NEER DOSE · COFFEE' }, { kind: 'mast', at: 0.85, side: -1 }, { kind: 'viewpoint', at: 0.92, side: 1 }],
  },
  {
    crests: 2, night: true, id: 'shiradi', no: 9, name: 'Shiradi Ghat', native: 'ಶಿರಾಡಿ ಘಾಟಿ', from: 'Gundya', to: 'Sakleshpur', state: 'Karnataka',
    blurb: 'A moonlit canyon highway under the railway bridges. Room to hold it sideways in fourth while the night train passes.',
    tags: ['Night', 'Wide', 'Drift zones'],
    path: 's300 h30/150 s150 h-30/120 s170 h40/95 s140 h-44/85 s160 h26/100 s180 h74/60 s120 h-40/52 s160 h20/110 s170 h-52/80 s150 h30/72 s170 h-26/120 s190 h48/80 s140 h-30/76 s180 h16/160 s200 h0/190 s280',
    elevation: [[0, 20], [0.08, 26], [0.3, 78], [0.6, 150], [0.84, 208], [0.93, 216], [1, 217]],
    width: 12.6, wide: [[0.16, 0.24, 2], [0.4, 0.5, 2.4], [0.7, 0.78, 2]], bridges: [[0.58, 80]], mountain: 1, tilt: 0.85, relief: 58, mesa: 0.2, grip: 0.98, seed: 99, palms: 0.6, forest: 0.95, grass: 0.4, rock: 'mixed',
    mood: { ...night, sunEl: 19, sunAz: 52, sunPower: 0.42, fog: [0.0045, 0.0055, 0.0032], fogTop: 46, wet: 0.42 },
    landmarks: [{ kind: 'village', at: 0.03, side: -1 }, { kind: 'railbridge', at: 0.205, size: 1 }, { kind: 'waterfall', at: 0.35, side: 1, size: 1.3 }, { kind: 'railbridge', at: 0.47, size: 1.15 }, { kind: 'teastall', at: 0.64, side: -1, text: 'FILTER COFFEE · ಕಾಫಿ' }, { kind: 'railbridge', at: 0.735, size: 1.05 }, { kind: 'checkpost', at: 0.915, text: 'FOREST CHECKPOST · ಅರಣ್ಯ' }],
  },
  {
    crests: 3, id: 'gaganbawda', no: 10, name: 'Gaganbawda · Karul', native: 'गगनबावडा घाट', from: 'Vaibhavwadi', to: 'Gaganbawda', state: 'Maharashtra',
    blurb: 'Climb hard, then run the rim: the whole Konkan below your left door and the fort above.',
    tags: ['Rim run', 'Exposure', 'Fort'],
    path: 's230 h36/100 s100 h-50/56 s90 h82/24 s130 h-82/17 s140 h80/18 s120 h-30/40 s110 h-84/36 s110 h78/18 s120 h-10/40 s120 h-40/70 s140 h-8/120 s160 h24/130 s140 h-22/110 s170 h18/130 s150 h-28/100 s160 h20/95 s170 h-15/140 s180 h0/170 s250',
    elevation: [[0, 10], [0.07, 16], [0.24, 86], [0.46, 196], [0.6, 252], [0.78, 282], [0.9, 292], [1, 294]],
    width: 9.8, mountain: 1, tilt: 1.0, relief: 56, mesa: 0.9, grip: 1, seed: 110, palms: 0.45, forest: 0.45, grass: 1, rock: 'basalt',
    mood: { ...gold, sunEl: 9, sunAz: -140, sunPower: 3.5, sunColor: '#ffb877', zenith: '#47699a', horizon: '#f2bf92', glow: '#ffa055', cover: 0.48, fog: [0.0026, 0.0022, 0.0008], fogTop: 110, fogTint: '#fff0e2', wet: 0, exposure: 1.1, warm: 0.025 },
    landmarks: [{ kind: 'village', at: 0.03, side: 1 }, { kind: 'waterfall', at: 0.3, side: 1, size: 1.4 }, { kind: 'teastall', at: 0.46, side: 1, text: 'मिसळ पाव · MISAL PAV' }, { kind: 'viewpoint', at: 0.6, side: -1 }, { kind: 'fort', at: 0.74, side: 1, size: 1.2 }, { kind: 'windmills', at: 0.9, side: 1 }],
  },
];

/** The lay-by behind the menu: a short piece of rim road high above the sea. Not a race. */
export const LOBBY: RouteDef = {
  id: 'lobby', no: 0, name: 'Lay-by', native: '', from: '', to: '', state: 'Maharashtra', blurb: '', tags: [],
  path: 's150 h-24/110 s60 h30/90 s70 h0/120 s140', elevation: [[0, 118], [0.5, 126], [1, 130]],
  width: 11, mountain: -1, tilt: 0.95, relief: 52, mesa: 0.7, grip: 1, seed: 203, palms: 0.15, forest: 0.7, grass: 0.8, rock: 'laterite',
  mood: { ...gold, sunEl: 8, sunAz: 128, sunPower: 3.6, sunColor: '#ffb36e', zenith: '#4a6d9c', horizon: '#f2bd8e', glow: '#ff9c50', cover: 0.5, fog: [0.0016, 0.0016, 0.0016], fogTop: 90, fogTint: '#fff0e0', wet: 0.34, exposure: 1.12, warm: 0.02 },
  landmarks: [{ kind: 'viewpoint', at: 0.72, side: 1 }, { kind: 'teastall', at: 0.36, side: -1, text: 'गरम चहा · HOT CHAI' }],
};
export const routeById = (id: string) => (id === 'lobby' ? LOBBY : ROUTES.find((r) => r.id === id) ?? ROUTES[0]);

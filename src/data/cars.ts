// Twelve cars of our own design, in two classes that race separately. Numbers are plain physics (kg, kW, metres), so tuning stays honest.
export type CarClass = 'street' | 'exotic';
export interface CarSpec {
  id: string; name: string; kind: string; blurb: string; cls: CarClass;
  mass: number; power: number; topSpeed: number;        // kg, kW, m/s
  grip: number;                                         // tyre friction on dry tarmac
  frontBias: number;                                    // share of weight on the front axle
  drive: number;                                        // share of power sent to the REAR wheels
  wheelbase: number; cgH: number; inertia: number;      // inertia = factor on m * a * b
  steer: number;                                        // max steering angle, radians
  rearSlide: number;                                    // rear grip kept once sliding: lower = looser, longer drifts
  brake: number; gears: number; idle: number; redline: number; cyl: number; turbo: number;
  colors: string[];
  cda?: number;                                         // drag area in m2: how big a hole it makes in the air
  aero?: number;                                        // extra grip from wings at 60 m/s, as a share
  electric?: boolean;                                   // one gear, no flywheel, no exhaust
  offroad?: number;                                     // grip kept on gravel, 1 = as good as tarmac (default 0.7)
}

export const CARS: CarSpec[] = [
  { id: 'chikki', name: 'Chikki 1.3', kind: 'Hot hatch', blurb: 'Light, eager, forgiving. Pulls itself out of trouble by the front wheels.', cls: 'street', mass: 940, power: 104, topSpeed: 50, grip: 1.3, frontBias: 0.6, drive: 0.3, wheelbase: 2.4, cda: 0.66, cgH: 0.5, inertia: 0.95, steer: 0.62, rearSlide: 0.8, brake: 10.5, gears: 5, idle: 950, redline: 7400, cyl: 4, turbo: 0, colors: ['#d8452b', '#1e5f8a', '#e0b23a'] },
  { id: 'ghatrunner', name: 'Ghatrunner S', kind: 'Rear-drive coupe', blurb: 'The drift car. Long slides, clean exits, tail always willing.', cls: 'street', mass: 1140, power: 158, topSpeed: 56, grip: 1.28, frontBias: 0.52, drive: 1, wheelbase: 2.55, cda: 0.62, cgH: 0.46, inertia: 1.0, steer: 0.72, rearSlide: 0.72, brake: 10.5, gears: 5, idle: 900, redline: 7600, cyl: 4, turbo: 0.5, colors: ['#e9e4d6', '#22345c', '#b23a2e'] },
  { id: 'konkan', name: 'Konkan RS4', kind: 'Rally sedan', blurb: 'Four driven wheels and a big turbo. Fastest out of a wet hairpin.', cls: 'street', mass: 1260, power: 192, topSpeed: 58, grip: 1.33, frontBias: 0.56, drive: 0.58, wheelbase: 2.6, cda: 0.74, cgH: 0.48, inertia: 1.02, steer: 0.64, rearSlide: 0.78, brake: 11, gears: 6, idle: 950, redline: 7000, cyl: 4, turbo: 1, colors: ['#1f4fa0', '#e8e6df', '#2f5d3c'] },
  { id: 'sahyadri', name: 'Sahyadri P1', kind: 'Hillclimb prototype', blurb: 'Wings and a kilo per horsepower. Enormous grip until it is not.', cls: 'street', mass: 820, power: 205, topSpeed: 62, grip: 1.46, frontBias: 0.45, drive: 1, wheelbase: 2.5, cda: 0.98, cgH: 0.36, inertia: 0.92, steer: 0.56, rearSlide: 0.7, brake: 12.5, gears: 6, idle: 1300, redline: 8800, cyl: 6, turbo: 0.6, aero: 0.16, colors: ['#e7a21b', '#d9dcdc', '#b5271f'] },
  { id: 'padmini', name: 'Rani 1100', kind: 'Sixties saloon', blurb: 'Your grandfather\'s saloon with a secret under the bonnet. Soft, slow, glorious sideways.', cls: 'street', mass: 980, power: 112, topSpeed: 49, grip: 1.16, frontBias: 0.53, drive: 1, wheelbase: 2.35, cda: 0.8, cgH: 0.55, inertia: 0.98, steer: 0.72, rearSlide: 0.77, brake: 9.5, gears: 4, idle: 850, redline: 6600, cyl: 4, turbo: 0, colors: ['#1d1d1f', '#7fa39a', '#f0c02e'] },
  { id: 'deccan', name: 'Deccan V8', kind: 'Grand tourer', blurb: 'Heavy, loud and very fast. Turn in early and let the torque do the steering.', cls: 'street', mass: 1480, power: 262, topSpeed: 64, grip: 1.3, frontBias: 0.53, drive: 1, wheelbase: 2.72, cda: 0.66, cgH: 0.47, inertia: 1.05, steer: 0.66, rearSlide: 0.71, brake: 11, gears: 6, idle: 750, redline: 6800, cyl: 8, turbo: 0, colors: ['#3a0f14', '#6b7278', '#0f3b37'] },
  { id: 'vayu', name: 'Vayu V12', kind: 'Nineties supercar', blurb: 'No helpers, no excuses. A screaming twelve behind your shoulders and very little weight.', cls: 'exotic', mass: 1130, power: 455, topSpeed: 82, grip: 1.47, frontBias: 0.43, drive: 1, wheelbase: 2.64, cda: 0.7, cgH: 0.42, inertia: 0.95, steer: 0.58, rearSlide: 0.7, brake: 13, gears: 6, idle: 1100, redline: 8200, cyl: 12, turbo: 0, colors: ['#4b2a63', '#d2a62c', '#17383f'] },
  { id: 'arka', name: 'Arka 66', kind: 'Sixties endurance racer', blurb: 'Knee-high, loud, built to run all night. Slides early and tells you all about it.', cls: 'exotic', mass: 1010, power: 360, topSpeed: 78, grip: 1.37, frontBias: 0.44, drive: 1, wheelbase: 2.4, cda: 0.6, cgH: 0.38, inertia: 0.94, steer: 0.64, rearSlide: 0.74, brake: 11.5, gears: 5, idle: 900, redline: 7200, cyl: 8, turbo: 0, colors: ['#1d5136', '#a5251d', '#e8dfc8'] },
  { id: 'moti', name: 'Moti Barchetta', kind: 'Fifties open racer', blurb: 'The pearl. No roof, thin tyres, hardly heavier than its driver. All balance.', cls: 'exotic', mass: 640, power: 232, topSpeed: 72, grip: 1.33, frontBias: 0.49, drive: 1, wheelbase: 2.26, cda: 0.6, cgH: 0.4, inertia: 0.96, steer: 0.72, rearSlide: 0.79, brake: 11, gears: 5, idle: 900, redline: 7400, cyl: 4, turbo: 0, colors: ['#b9c3c2', '#7c1717', '#e3c04b'] },
  { id: 'indra', name: 'Indra R', kind: 'Modern hypercar', blurb: 'The king of the gods, with wings to match. The faster it goes, the harder it grips.', cls: 'exotic', mass: 1390, power: 690, topSpeed: 90, grip: 1.53, frontBias: 0.44, drive: 1, wheelbase: 2.68, cda: 0.98, cgH: 0.38, inertia: 1, steer: 0.55, rearSlide: 0.68, brake: 14, gears: 7, idle: 950, redline: 8400, cyl: 8, turbo: 1, aero: 0.3, colors: ['#b71f2e', '#eceae4', '#1d3f8a'] },
  { id: 'vidyut', name: 'Vidyut E', kind: 'Electric hypercar', blurb: 'Four motors, one gear, no waiting. You will hear the tyres before you hear the car.', cls: 'exotic', mass: 1760, power: 600, topSpeed: 84, grip: 1.42, frontBias: 0.48, drive: 0.72, wheelbase: 2.74, cda: 0.6, cgH: 0.34, inertia: 1.05, steer: 0.58, rearSlide: 0.74, brake: 13, gears: 1, idle: 0, redline: 16000, cyl: 4, turbo: 0, electric: true, colors: ['#1a6f74', '#c9d3d4', '#47266b'] },
  { id: 'gaur', name: 'Gaur 4x4', kind: 'Off-road brute', blurb: 'Named after the wild bison of these hills, and about as easy to stop. Gravel is just more road.', cls: 'exotic', mass: 2050, power: 440, topSpeed: 64, grip: 1.27, frontBias: 0.5, drive: 0.74, wheelbase: 2.82, cda: 1.3, cgH: 0.66, inertia: 1.08, steer: 0.66, rearSlide: 0.74, brake: 11, gears: 6, idle: 700, redline: 6200, cyl: 8, turbo: 0.7, offroad: 0.97, colors: ['#59633c', '#c98a25', '#d8d2c2'] },
];
export const carById = (id: string) => CARS.find((c) => c.id === id) ?? CARS[0];

/** What the player can change in the lobby. */
export interface Tune { bias: number /* -1 grip .. +1 drift */; suspension: 'Soft' | 'Sport' | 'Stiff' }
export const SUSPENSION = {
  Soft: { roll: 1.5, response: 0.8, bumps: 1.03, weight: 1.25 },
  Sport: { roll: 1, response: 1, bumps: 1, weight: 1 },
  Stiff: { roll: 0.6, response: 1.2, bumps: 0.97, weight: 0.78 },
};

export interface Livery { id: string; name: string; pattern: number; base: string; second: string; unlock?: string }
export const LIVERIES: Livery[] = [
  { id: 'works', name: 'Works', pattern: 1, base: '', second: '#f3efe4' },
  { id: 'plain', name: 'Plain', pattern: 0, base: '', second: '#f3efe4' },
  { id: 'milestone', name: 'Milestone', pattern: 2, base: '#f2c218', second: '#16171a' },
  { id: 'monsoon', name: 'Monsoon', pattern: 3, base: '#173f4d', second: '#8fd0c6' },
  { id: 'truckart', name: 'Truck art', pattern: 4, base: '#b3261e', second: '#f6c33b', unlock: 'Bank a 5,000-point drift' },
  { id: 'rim', name: 'Rim runner', pattern: 5, base: '#101418', second: '#e8622c', unlock: 'Win any race on Pro or harder' },
];

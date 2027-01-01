// Six cars of our own design. Numbers are plain physics (kg, kW, metres), so tuning stays honest.
export interface CarSpec {
  id: string; name: string; kind: string; blurb: string;
  mass: number; power: number; topSpeed: number;        // kg, kW, m/s
  grip: number;                                         // tyre friction on dry tarmac
  frontBias: number;                                    // share of weight on the front axle
  drive: number;                                        // share of power sent to the REAR wheels
  wheelbase: number; cgH: number; inertia: number;      // inertia = factor on m * a * b
  steer: number;                                        // max steering angle, radians
  rearSlide: number;                                    // rear grip kept once sliding: lower = looser, longer drifts
  brake: number; gears: number; idle: number; redline: number; cyl: number; turbo: number;
  colors: string[];
}

export const CARS: CarSpec[] = [
  { id: 'chikki', name: 'Chikki 1.3', kind: 'Hot hatch', blurb: 'Light, eager, forgiving. Pulls itself out of trouble by the front wheels.', mass: 940, power: 104, topSpeed: 50, grip: 1.3, frontBias: 0.6, drive: 0.3, wheelbase: 2.4, cgH: 0.5, inertia: 0.95, steer: 0.62, rearSlide: 0.8, brake: 10.5, gears: 5, idle: 950, redline: 7400, cyl: 4, turbo: 0, colors: ['#d8452b', '#1e5f8a', '#e0b23a'] },
  { id: 'ghatrunner', name: 'Ghatrunner S', kind: 'Rear-drive coupe', blurb: 'The drift car. Long slides, clean exits, tail always willing.', mass: 1140, power: 158, topSpeed: 56, grip: 1.28, frontBias: 0.52, drive: 1, wheelbase: 2.55, cgH: 0.46, inertia: 1.0, steer: 0.72, rearSlide: 0.72, brake: 10.5, gears: 5, idle: 900, redline: 7600, cyl: 4, turbo: 0.5, colors: ['#e9e4d6', '#22345c', '#b23a2e'] },
  { id: 'konkan', name: 'Konkan RS4', kind: 'Rally sedan', blurb: 'Four driven wheels and a big turbo. Fastest out of a wet hairpin.', mass: 1260, power: 192, topSpeed: 58, grip: 1.33, frontBias: 0.56, drive: 0.58, wheelbase: 2.6, cgH: 0.48, inertia: 1.02, steer: 0.64, rearSlide: 0.78, brake: 11, gears: 6, idle: 950, redline: 7000, cyl: 4, turbo: 1, colors: ['#1f4fa0', '#e8e6df', '#2f5d3c'] },
  { id: 'sahyadri', name: 'Sahyadri P1', kind: 'Hillclimb prototype', blurb: 'Wings and a kilo per horsepower. Enormous grip until it is not.', mass: 820, power: 205, topSpeed: 62, grip: 1.46, frontBias: 0.45, drive: 1, wheelbase: 2.5, cgH: 0.36, inertia: 0.92, steer: 0.56, rearSlide: 0.7, brake: 12.5, gears: 6, idle: 1300, redline: 8800, cyl: 6, turbo: 0.6, colors: ['#e7a21b', '#d9dcdc', '#b5271f'] },
  { id: 'padmini', name: 'Rani 1100', kind: 'Sixties saloon', blurb: 'Your grandfather\'s saloon with a secret under the bonnet. Soft, slow, glorious sideways.', mass: 980, power: 112, topSpeed: 49, grip: 1.16, frontBias: 0.53, drive: 1, wheelbase: 2.35, cgH: 0.55, inertia: 0.98, steer: 0.72, rearSlide: 0.77, brake: 9.5, gears: 4, idle: 850, redline: 6600, cyl: 4, turbo: 0, colors: ['#1d1d1f', '#7fa39a', '#f0c02e'] },
  { id: 'deccan', name: 'Deccan V8', kind: 'Grand tourer', blurb: 'Heavy, loud and very fast. Turn in early and let the torque do the steering.', mass: 1480, power: 262, topSpeed: 64, grip: 1.3, frontBias: 0.53, drive: 1, wheelbase: 2.72, cgH: 0.47, inertia: 1.05, steer: 0.66, rearSlide: 0.71, brake: 11, gears: 6, idle: 750, redline: 6800, cyl: 8, turbo: 0, colors: ['#3a0f14', '#6b7278', '#0f3b37'] },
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

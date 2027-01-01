# Sahyadri Drift

A 3D drift racing game in the browser: ten ghat roads of the Western Ghats, climbed from the Arabian Sea to the edge of the Deccan. No backend and no outside requests: everything the game needs is in the build.

**Play:** https://yashwanthgowdanm.github.io/sahyadri-drift/

![Four of the ten routes on High](docs/screenshots.jpg)

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # routes, physics and full simulated races
npm run build      # type check, then dist/
npm run preview    # serve dist/ locally
```

Opening `dist/index.html` by double click does not work, because browsers block modules on `file://`. Use `npm run preview` or any static server.

## Put it on GitHub Pages

1. Push this folder to a repository, branch `main`.
2. On GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push again, or run **Actions → Build and deploy to GitHub Pages → Run workflow**.
4. The game is at `https://<user>.github.io/<repository>/`.

`base: './'` in `vite.config.ts` keeps every path relative, so the repository name does not matter.

## Controls

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Steer | A D / ← → | Left stick | Pad on the left |
| Accelerate, brake | W S / ↑ ↓ | Triggers | GAS, BRAKE |
| Handbrake | Space | A | DRIFT |
| Boost | Left Shift / E | X | BOOST |
| Camera | C | Y | CAM |
| Back on the road | R | B | |
| Pause, mute | Esc or P, M | Start | II |

All keys can be changed under Settings.

## Cars

Twelve invented cars in two classes. **Street**: hot hatch, drift coupe, rally sedan, hillclimb prototype, sixties saloon, grand tourer. **Exotics**: nineties V12, sixties endurance racer, fifties open racer, hypercar, electric hypercar, off-road brute. Rivals drive the same class as you, and each class keeps its own best times.

**How to drift.** Turn in, tap the handbrake, then hold the throttle and keep steering into the bend. Let go of the steering to come out. Link the next slide within 1.5 seconds to keep the chain. A clean chain fills the boost. Touching a wall halves the chain, a hard hit costs three quarters, and the multiplier resets.

## How it is built

```
src/
  data/      routes.ts (the 10 ghats), cars.ts, race.ts (difficulty, rivals)
  sim/       track.ts    path notation -> sampled road, racing line
             surface.ts  water, rumble bars, gravel: what the tyres feel and the renderer draws
             vehicle.ts  two-axle tyre model, load transfer, gears, turbo, assists
             ai.ts       speed planning, lanes, overtaking, mistakes
             drift.ts    chains, multiplier, boost
             race.ts     rules, contacts, sectors, results (120 steps per second)
  world/     heightfield.ts (the mountain as one function), ground.ts, road.ts,
             plants.ts, roadside.ts (barriers, signs, landmarks), people.ts, world.ts
  cars/      model.ts (bodies, liveries, wheels, suspension movement)
  render/    sky.ts, textures.ts, effects.ts, camera.ts, quality.ts
  audio/     audio.ts (everything synthesised)
  ui/        menu.ts, hud.ts, touch.ts, style.css
  kit/       parts of the "Make it realistic" kit
tools/       build-cars.mjs, build-people.mjs: sculpt shapes into src/assets/*.bin
```

`sim/`, `data/` and `world/heightfield.ts` never import three.js, which is why whole races can run in the tests.

### Adding or changing a route

Everything is in `src/data/routes.ts`. A road is a line of steps: `s120` is 120 m straight, `h85/16` turns to heading 85° on a 16 m radius (0 = east, 90 = south). Keep headings within ±95 and the road can never cross itself. `npm test` checks length, grade, clearance and that a race can be finished. `SHOW=1 npm test` prints the figures.

Real climbs are 10 km or more. Here each is compressed to 3 to 4.5 km, and elevations are scaled to match, so names and character are real but the maps are not surveys.

## Graphics quality

| | Low | Medium | High |
|---|---|---|---|
| For | built-in graphics, phones | mid-range cards | gaming cards |
| Lighting | simple, no passes after the scene | full, wet-road mirrors, haze, bloom | the same, finer |
| Pixel ratio cap | 0.9 | 1 | 1.75 |
| Shadow map | 1024 | 2048 | 3072 |
| Trees, grass | 55 %, 30 % | 85 %, 65 % | 115 %, 100 % |

On the first visit the game times a small piece of work on the graphics chip and picks a level. After that it is the player's choice. "Lower it by itself" drops resolution, then effects, while the frame rate stays below 45.

Measured on an AMD Radeon 610M (one of the weakest built-in chips), at 1920 x 1080 with 10 cars: Low averages about 62 FPS, 50 at the busy start. Medium gives 14 FPS at 720p there, so it needs a real graphics card. High has not been measured on one yet.

## Before you publish

- [ ] `npm test` passes
- [ ] `npm run build` ends without errors; `dist/` is about 6 MB
- [ ] `npm run preview`: title, lobby, race, pause, results all open, browser console is clean
- [ ] Network tab shows requests to your own site only
- [ ] 60 FPS at your quality level (Chrome: Ctrl/Cmd+Shift+P → "Show frames per second")
- [ ] Ten races in a row: memory in Task Manager levels off instead of climbing
- [ ] Phone: touch controls appear, landscape works
- [ ] Reload: best times, liveries and keys are still there

## Credits

Camera pass, spray, sculpting and person maker come from the "Make it realistic" kit (free to use and change, also commercially). [three.js](https://threejs.org) is MIT. Fonts [Teko](https://fonts.google.com/specimen/Teko) and [Hind](https://fonts.google.com/specimen/Hind) by Indian Type Foundry, SIL Open Font License. Cars, drivers and signs are invented. Hoardings are jokes, please drive real ghats slowly.

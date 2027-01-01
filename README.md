# Sahyadri Drift

A 3D drift racing game in the browser: ten ghat roads of the Western Ghats, climbed from the Arabian Sea to the edge of the Deccan. No backend and no outside requests: everything the game needs is in the build.

**Play:** https://yashwanthgowdanm.github.io/sahyadri-drift/

![Four scenes on Ultra](docs/screenshots.jpg)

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

Twelve invented cars in two classes, each modelled with a cabin, glass, working suspension and a driver whose hands follow the wheel. **Street**: hot hatch, drift coupe, rally sedan, hillclimb prototype, sixties saloon, grand tourer. **Exotics**: nineties V12, sixties endurance racer, fifties open racer, hypercar, electric hypercar, off-road brute. Rivals drive the same class as you, and each class keeps its own best times.

**How to drift.** Turn in, tap the handbrake, then hold the throttle and keep steering into the bend. Let go of the steering to come out. Link the next slide within 1.5 seconds to keep the chain. A clean chain fills the boost. Touching a wall halves the chain, a hard hit costs three quarters, and the multiplier resets.

## What the car feels

Four springs, one under each wheel, stand on the real height of the road. The car leans, dives, goes light over a crest and leaves the ground if you take it fast enough (Malshej, Bhor, Charmadi, Shiradi and Gaganbawda have jumps). Tyres warm up, grip best between about 60 and 120 °C and go greasy beyond that. Air drag depends on the car's shape; tucking in behind a rival cuts it by up to 42 %. Wings press harder with speed, until you lose one.

Knocks leave dents, scrapes, loose panels and dead headlamps. Cones, posts, crates, drums, trestles and signs give way and tumble.

## Photo mode

Pause, then **Photo mode**: walk round the scene, choose lens, aperture, brightness and look, and save the picture. **Trace the light** replaces the live picture with a path-traced one that gets cleaner by the second. That part wants a real graphics card.

## Offline play and updates

Once the menu appears, the whole game (about 27 MB) is saved on the device in the background, so it then opens and plays without internet. On mobile data it asks first, in browsers that tell. **Settings → Game** shows the version, whether offline play is ready, and a button to check for updates.

`vite build` writes `version.json`: every file with its hash and size. `src/core/update.ts` compares it with the saved copy when the game opens, when internet comes back and when you return to the page. It downloads only the files that changed, checks each against its hash, and then offers **Update now**; otherwise the new version starts at the next opening. It never interrupts a race. `public/sw.js` serves the saved copy; `offline-check` after the game's address shows how many files are saved. Raise `version` in `package.json` for each release; an update is recognised by its build even if you forget.

## How it is built

```
src/
  data/      routes.ts (the 10 ghats, three of them by night), cars.ts, race.ts
  sim/       track.ts, surface.ts, vehicle.ts (tyres, heat, drag, gears), chassis.ts (four springs),
             props.ts (things that give way), damage.ts, ai.ts, drift.ts, race.ts
  world/     heightfield.ts, ground.ts, road.ts, water.ts (waves, mirror, foam), plants.ts, rocks.ts,
             roadside.ts, kit.ts (Blender buildings), lines.ts (catenary cables, cloth flags),
             rigs.ts (skeletons), life.ts (people, langurs, cattle, mynahs), world.ts
  cars/      model.ts (bodies, liveries, glass, suspension, dents)
  render/    sky.ts, textures.ts, soft.ts (shadows), night.ts (lamps, beams), probe3d.ts (live reflections),
             drift.ts (leaves, fireflies), effects.ts, camera.ts, quality.ts
  photo/     photo.ts, tracer.ts (path tracing, loaded only when used)
  audio/, ui/, core/
  kit/       parts of the "Make it realistic" kit
tools/
  blender/   textures.py (surfaces), skies.py (HDR skies), cars.py (12 cars), kit.py (shape grammar for
             houses and temples, rocks, props), flora.py (leaves, trees), pack.py
  build-rigs.mjs  jointed people and animals
public/      what those scripts made
```

`sim/`, `data/` and `world/heightfield.ts` never import three.js, which is why whole races can run in the tests.

### Rebuilding the models

Needs Python 3.13 with `pip install bpy manifold3d scipy scikit-image shapely pillow OpenEXR fast-simplification`. Then `npm run models` (about ten minutes), `npm run pictures` (about forty) and `npm run rigs`. Everything is generated: no scans, no downloaded assets.

### Adding or changing a route

Everything is in `src/data/routes.ts`. A road is a line of steps: `s120` is 120 m straight, `h85/16` turns to heading 85° on a 16 m radius (0 = east, 90 = south). Keep headings within ±95 and the road can never cross itself. `npm test` checks length, grade, clearance and that a race can be finished. `SHOW=1 npm test` prints the figures.

Real climbs are 10 km or more. Here each is compressed to 3 to 4.5 km, and elevations are scaled to match, so names and character are real but the maps are not surveys.

## Graphics quality

| | Low | Medium | High | Ultra |
|---|---|---|---|---|
| For | built-in graphics, phones | mid-range cards | gaming cards | fast gaming cards |
| Light | simple, no passes after the scene | shade, haze, wet-road mirrors, bloom, grade | + shadows that soften with distance, lamp shadows | + 4096 shadows, finer haze |
| Surfaces | computed on the chip | baked colour, normals, gloss, shade | same | + parallax relief |
| Reflections | sky | sky, puddles | + mirror lake | + live reflections in the paint |
| Night beams | yours | 2 cars | 3 cars | 4 cars |
| First download | about 4 MB | about 17 MB | about 17 MB | about 17 MB |

On the first visit the game times a small piece of work on the graphics chip and picks a level. After that it is the player's choice. "Lower it by itself" drops resolution, then effects, while the frame rate stays below 45.

Measured on an AMD Radeon 610M (one of the weakest built-in chips), full-screen 1920 x 1080 with 10 cars: Low runs at 44 to 60 FPS on five routes, a little over 50 on average, slowest at the start line. Medium gives about 12 FPS at 720p there, so it needs a real graphics card. Medium, High, Ultra and the path tracer have not been timed on one yet.

## Before you publish

- [ ] `npm test` passes
- [ ] `npm run build` ends without errors; `dist/` is about 26 MB
- [ ] `npm run preview`: title, lobby, race, pause, results all open, browser console is clean
- [ ] Network tab shows requests to your own site only
- [ ] 60 FPS at your quality level (Chrome: Ctrl/Cmd+Shift+P → "Show frames per second")
- [ ] Ten races in a row: memory in Task Manager levels off instead of climbing
- [ ] Phone: touch controls appear, landscape works
- [ ] Reload: best times, liveries and keys are still there

## Credits

Camera pass, spray, sculpting and person maker come from the "Make it realistic" kit (free to use and change, also commercially). [three.js](https://threejs.org) is MIT. Fonts [Teko](https://fonts.google.com/specimen/Teko) and [Hind](https://fonts.google.com/specimen/Hind) by Indian Type Foundry, SIL Open Font License. Cars, drivers and signs are invented. Hoardings are jokes, please drive real ghats slowly.

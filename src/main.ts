// MAIN: the page's life: title, lobby, race, pause, results.
import './ui/style.css';
import { Sound } from './audio/audio';
import { carById, LIVERIES, type Livery } from './data/cars';
import { routeById } from './data/routes';
import { Input } from './core/input';
import { recordKey, save, store, type Action } from './core/storage';
import { updates } from './core/update';
import { Game, makeRenderer } from './game';
import type { CarLook } from './cars/model';
import type { RaceEvent } from './sim/race';
import { probe } from './render/probe';
import { Photo } from './photo/photo';
import { Hud } from './ui/hud';
import { Menu } from './ui/menu';
import { Touch } from './ui/touch';
import { h } from './ui/dom';

type State = 'boot' | 'menu' | 'loading' | 'race' | 'paused' | 'photo' | 'done';
const canvas = h('canvas.stage'), input = new Input(), sound = new Sound(); document.body.append(canvas);
let state: State = 'boot', game: Game | null = null, lobby: Game | null = null, hud: Hud | null = null, last = 0, doneT = 0, renderer: ReturnType<typeof makeRenderer>;
const pause = (ms = 0) => new Promise<void>((r) => setTimeout(r, ms));
const myLook = (): CarLook => { const s = save.setup, l = LIVERIES.find((x) => x.id === s.livery) ?? LIVERIES[0], c = carById(s.car); return { base: l.base || c.colors[s.color] || c.colors[0], second: l.second === '#f3efe4' && /e9e4d6|e8e6df|d9dcdc/.test(c.colors[s.color] ?? '') ? '#b23a2e' : l.second, pattern: l.pattern, number: 9 }; };

const menu = new Menu({
  start: () => void startRace(), carChanged: () => void lobby?.swapCar(save.setup.car, myLook()), settingsChanged: () => sound.volumes(), qualityChanged: () => { lobbyStale = true; },
  resume: () => resume(), photo: () => openPhoto(), restart: () => void startRace(), quit: () => void toLobby(), sound: (k) => sound.ui(k), unlock: () => sound.unlock(), fullscreen: () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {})),
}, input);
document.body.append(menu.root); const touch = new Touch(input, (a) => action(a)); document.body.append(touch.el); let lobbyStale = false;

async function openLobby(first: boolean) {
  state = 'loading'; const show = menu.loading('Sahyadri Drift'); if (lobby) { lobby.dispose(); lobby = null; }
  const g = new Game(renderer, { route: 'lobby', difficulty: 'chill', grid: 1, car: save.setup.car, tune: save.setup.tune, assist: true, cones: false, seed: 1, quality: save.settings.quality }, myLook()); await g.load(async (p, w) => { show(p, w); await pause(); }); g.park(); lobby = g; lobbyStale = false; state = 'menu'; first ? menu.title() : menu.lobby();
}
async function toLobby() { closeRace(); if (!lobby || lobbyStale) await openLobby(false); else { lobby.resize(); state = 'menu'; menu.lobby(); } }
function closeRace() { sound.stop(); hud?.el.remove(); hud = null; game?.dispose(); game = null; touch.show(false); }

async function startRace() {
  const s = save.setup, seed = (Math.random() * 1e9) | 0; closeRace(); state = 'loading'; input.clear(); const show = menu.loading(routeById(s.route).name); await pause(30);
  const g = new Game(renderer, { ...s, seed, quality: save.settings.quality }, myLook()); g.noStep = !save.settings.autoQuality; g.onTooSlow = () => { if (save.settings.quality === 'low') return; save.settings.quality = 'low'; store(); lobbyStale = true; hud?.toast('Graphics set to Low from the next race', '', 4); };
  await g.load(async (p, w) => { show(p, w); await pause(); }); game = g; g.rig.mode = save.settings.camera; g.rig.snap(); hud = new Hud(g.race); document.body.append(hud.el); g.onEvent = (e) => onEvent(e); g.world.onThunder = (d) => sound.thunder(d); menu.hide(); sound.start(g.race); sound.quiet(false); touch.show(true); state = 'race'; last = performance.now(); if (document.hidden) pauseRace();
}
function onEvent(e: RaceEvent) {
  hud?.event(e); if (e.type === 'count') sound.count(e.n); if (e.type === 'go') sound.count(0); if (e.type === 'wall') { sound.wall(e.force); input.rumble(120, Math.min(1, e.force / 8)); } if (e.type === 'bump') { sound.bump(e.force); input.rumble(70, 0.4); } if (e.type === 'prop') sound.cone(); if (e.type === 'land') sound.bump(e.force * 0.8); if (e.type === 'panel') { sound.wall(7); hud?.toast({ hood: 'Bonnet lost', bumperF: 'Front bumper lost', bumperR: 'Rear bumper lost', wing: 'Wing lost: less grip' }[e.panel]); } if (e.type === 'bank') sound.bank(e.points); if (e.type === 'lost') sound.lost(); if (e.type === 'link') sound.link(); if (e.type === 'sector') { const b = save.records[recordKey(game!.race.route.id, game!.race.player.spec.cls)]?.splits?.[e.i]; sound.sector(!b || e.time < b); } if (e.type === 'finish') finish();
}
function finish() {
  const g = game!, R = g.race, id = recordKey(R.route.id, R.player.spec.cls), rec = (save.records[id] ??= {}), old = rec.time, news = { record: !old || R.finishTime < old, drift: R.drift.best > (rec.drift ?? 0), unlocked: [] as Livery[], old }; save.races++; if (news.record) { rec.time = R.finishTime; rec.splits = R.splits.slice(); rec.car = save.setup.car; } if (news.drift) rec.drift = R.drift.best; rec.place = Math.min(rec.place ?? 99, R.place); save.bestDrift = Math.max(save.bestDrift, R.drift.best);
  const give = (l: string) => { if (!save.unlocked.includes(l)) { save.unlocked.push(l); news.unlocked.push(LIVERIES.find((x) => x.id === l)!); } }; if (save.bestDrift >= 5000) give('truckart'); if (R.place === 1) { save.wins++; if (['pro', 'ace'].includes(save.setup.difficulty)) give('rim'); } store();
  sound.finish(R.place === 1); hud?.big(R.place === 1 ? 'WIN' : 'SUMMIT', 'go'); state = 'done'; doneT = 2.4; touch.show(false); g.orbit = false; result = () => { g.orbit = true; g.rig.snap(); hud?.el.remove(); menu.results(R, news); };
}
let result: (() => void) | null = null;
function pauseRace() { if (state !== 'race') return; state = 'paused'; sound.quiet(true); touch.show(false); menu.pause(game!.race); }
function resume() { if (state !== 'paused') return; menu.hide(); input.clear(); sound.quiet(false); touch.show(true); state = 'race'; last = performance.now(); canvas.focus(); }
let photo: Photo | null = null;
function openPhoto() { if (state !== 'paused' || !game) return; menu.hide(); if (hud) hud.el.style.display = 'none'; state = 'photo'; photo = new Photo(game, canvas, () => { photo = null; if (hud) hud.el.style.display = ''; state = 'paused'; game?.still(); menu.pause(game!.race); }); document.body.append(photo.el); }
function action(a: Action) {
  if (state === 'photo') { if (a === 'pause') photo?.leave(); return; }
  if (a === 'mute') { save.settings.mute = !save.settings.mute; store(); sound.volumes(); hud?.toast(save.settings.mute ? 'Sound off' : 'Sound on'); } if (a === 'pause') { if (state === 'race') pauseRace(); else if (state === 'paused') resume(); } if (state !== 'race' || !game) return;
  if (a === 'camera') { game.rig.next(); save.settings.camera = game.rig.mode; store(); hud?.toast(`${['Chase', 'Bonnet', 'Drift'][game.rig.mode]} camera`); } if (a === 'reset') game.race.reset();
}
input.onAction = action;

function loop(now: number) {
  requestAnimationFrame(loop); const dt = Math.min(0.1, (now - last) / 1000 || 0.016); last = now; input.enabled = state === 'race';
  if (state === 'menu' && lobby) lobby.showroom(dt, drag); if (!game) return;
  if (state === 'photo') { photo?.update(); return; }
  if (state === 'race' || state === 'done') { game.frame(dt, input.read(dt, game.race.player.speed)); hud?.update(dt); sound.update(dt, game.race, game.cam.position, game.rig.mode === 1); if (state === 'done' && doneT > 0 && (doneT -= dt) <= 0) { result?.(); result = null; } }
}
const drag = { yaw: 0, held: false }; { let x = 0; addEventListener('pointerdown', (e) => { if (state === 'menu' && !(e.target as HTMLElement).closest('.routes, .detail, .config, .carbar, header, .go')) { drag.held = true; x = e.clientX; } }); addEventListener('pointermove', (e) => { if (drag.held) { drag.yaw += (e.clientX - x) * 0.006; x = e.clientX; } }); addEventListener('pointerup', () => (drag.held = false)); }
addEventListener('resize', () => { lobby?.resize(); if (game) { game.resize(); if (state === 'paused') game.still(); if (state === 'photo') photo?.update(); } }); document.addEventListener('visibilitychange', () => { if (document.hidden) pauseRace(); }); addEventListener('contextmenu', (e) => e.preventDefault());

async function boot() {
  try { renderer = makeRenderer(canvas); } catch { menu.failed('It needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari, and check that hardware acceleration is switched on.'); return; }
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); state = 'boot'; menu.failed('The graphics card stopped responding. Reload the page, and choose a lower quality in Settings if it happens again.'); });
  await Promise.all(['500 20px Teko', '600 20px Teko', '600 20px Hind', '400 20px Hind'].flatMap((f) => [document.fonts.load(f, 'A1'), document.fonts.load(f, 'घाट')]).map((p) => p.catch(() => []))); if (!save.settings.probed) { const p = probe(renderer); save.settings.quality = p.pick; save.settings.probed = true; store(); }
  requestAnimationFrame(loop); await openLobby(true); void updates.start();
}
// small window for automated checks and for the curious
(window as unknown as Record<string, unknown>).sahyadri = { get state() { return state; }, get game() { return game; }, get lobby() { return lobby; }, get renderer() { return renderer; }, save, startRace, Game, menu, probe: () => probe(renderer) };
void boot();

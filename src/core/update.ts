// Keeps a whole copy of the game on this device, and that copy up to date. New versions download in the background and start the
// next time the game opens, or at once when the player says so. Nothing here ever interrupts a race. public/sw.js serves the copy.
import { BUILD } from './version';
export interface Release { build: string; version: string; t: number; files: Record<string, [hash: string, bytes: number]> }
export type UpdateState = 'idle' | 'checking' | 'ask' | 'saving' | 'ready' | 'latest' | 'offline' | 'failed';
type Missing = [file: string, hash: string, bytes: number];

const CACHE = 'sahyadri-drift', KEY = 'sahyadri-drift/updates', BIG = 2e6;
/** What a release needs that is not saved here yet. */
export const missing = (v: Release, base: string, have: Set<string>): Missing[] => Object.entries(v.files).filter(([f, [h]]) => !have.has(new URL(`${base}${f}?h=${h}`).href)).map(([f, [h, n]]) => [f, h, n]);
/** Never step back to an older release than one already saved (a slow mirror can still serve yesterday's list). */
export const newest = (server: Release, ...saved: (Release | null)[]) => saved.reduce<Release>((a, b) => (b && b.t > a.t ? b : a), server);
export const mb = (n: number) => (n >= 1e6 ? `${Math.round(n / 1e6)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);

const here = typeof location === 'undefined' ? 'http://localhost/' : new URL('./', location.href.split(/[?#]/)[0]).href, CUR = here + '?current', NEXT = here + '?next';
const read = async (c: Cache, k: string): Promise<Release | null> => { const r = await c.match(k); return r ? r.json() : null; }, write = (c: Cache, k: string, v: Release) => c.put(k, new Response(JSON.stringify(v)));
const sha = async (b: ArrayBuffer) => [...new Uint8Array(await crypto.subtle.digest('SHA-1', b))].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 10);

class Updates {
  able = BUILD !== 'dev' && 'serviceWorker' in navigator && 'caches' in window && !!crypto.subtle;
  state: UpdateState = 'idle'; pct = 0; size = 0; next: Release | null = null; saved = false; later = false; checked = 0; onchange: () => void = () => {};
  private busy: Promise<void> | null = null; private last = 0;
  constructor() { try { this.checked = +(localStorage.getItem(KEY) ?? 0) || 0; } catch { /* private window */ } }
  private set(s: UpdateState) { this.state = s; this.onchange(); }

  /** Called when the menu has appeared, so this version works. */
  async start() {
    if (!this.able) return;
    try { const g = await navigator.serviceWorker.register('sw.js'); g.update().catch(() => {}); await Promise.race([navigator.serviceWorker.ready, new Promise((_, no) => setTimeout(() => no(new Error('blocked')), 2e4))]); await (await caches.open(CACHE)).delete(here + '?trying'); } catch { this.able = false; this.set('idle'); return; }
    addEventListener('online', () => void this.check()); addEventListener('offline', () => { if (this.state !== 'ready') this.set('offline'); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - this.last > 6e4) void this.check(); });
    await this.check(); this.tidy().catch(() => {});
  }
  /** yes = the player agreed to a big download on mobile data. */
  check(yes = false) { return (this.busy ??= this.look(yes).catch(() => this.set(navigator.onLine ? 'failed' : 'offline')).finally(() => { this.busy = null; })); }
  private async lack(c: Cache, v: Release) { return missing(v, here, new Set((await c.keys()).map((r) => r.url))); }

  private async look(yes: boolean) {
    if (!this.able) return; this.last = Date.now(); this.set('checking'); const c = await caches.open(CACHE), cur = await read(c, CUR), wait = await read(c, NEXT); this.saved = !!cur && !(await this.lack(c, cur)).length; let v: Release;
    try { const r = await fetch(`${here}version.json?t=${Date.now()}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(String(r.status)); v = await r.json(); } catch { if (wait && wait.build !== BUILD) { this.next = wait; this.set('ready'); } else this.set('offline'); return; }
    this.checked = Date.now(); try { localStorage.setItem(KEY, String(this.checked)); } catch { /* private window */ }
    v = newest(v, cur, wait); const L = await this.lack(c, v); this.size = L.reduce((a, x) => a + x[2], 0); this.next = v;
    if (this.size > BIG && !yes && this.metered()) { this.set('ask'); return; }
    if (L.length) await this.fetchAll(c, v, L); if (v.build !== cur?.build) await write(c, cur ? NEXT : CUR, v); this.saved = true;
    if (matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches) navigator.storage?.persist?.().catch(() => {}); this.set(v.build === BUILD ? 'latest' : 'ready');
  }
  /** Mobile data, or a device set to save data. Only some browsers tell. */
  private metered() { const n = (navigator as unknown as { connection?: { saveData?: boolean; type?: string } }).connection; return !!n && (n.saveData === true || n.type === 'cellular'); }

  /** Three files at a time. Each is checked against its hash, so a broken or mixed download is never used; what has arrived is kept for the next try. */
  private async fetchAll(c: Cache, v: Release, L: Missing[]) {
    this.pct = 0; this.set('saving'); let done = 0; const q = [...L];
    const one = async () => {
      for (let it; (it = q.shift()); ) {
        const [f, hash, n] = it; let ok = false;
        for (const cache of ['default', 'reload'] as const) { const r = await fetch(here + f + (f.startsWith('assets/') ? '' : `?v=${v.build}`), { cache }); if (!r.ok) throw new Error(f); const b = await r.arrayBuffer(); if ((await sha(b)) !== hash) continue; await c.put(`${here}${f}?h=${hash}`, new Response(b, { headers: { 'content-type': r.headers.get('content-type') ?? 'application/octet-stream' } })); ok = true; break; }
        if (!ok) throw new Error(`changed ${f}`); done += n; this.pct = Math.floor((done / this.size) * 100); this.onchange();
      }
    };
    await Promise.all([one(), one(), one()]);
  }
  /** Drop files that belong to neither the saved version nor the waiting one. */
  private async tidy() {
    if (!navigator.serviceWorker.controller) return; const c = await caches.open(CACHE), cur = await read(c, CUR), next = await read(c, NEXT); if (!cur || cur.build !== BUILD) return;
    const ok = new Set([CUR, NEXT, here + '?trying']); for (const v of [cur, next]) if (v) for (const [f, [h]] of Object.entries(v.files)) ok.add(new URL(`${here}${f}?h=${h}`).href); for (const r of await c.keys()) if (!ok.has(r.url)) await c.delete(r);
  }
  use() { location.reload(); }
}
export const updates = typeof window === 'undefined' ? (null as never) : new Updates();

import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

// Every build gets an id (the commit) and a time. RELEASE=id,version,time overrides them, for trying out an update locally.
const git = (a: string, no: string) => { try { return execSync(`git ${a}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || no; } catch { return no; } };
const [build, version, t] = process.env.RELEASE?.split(',') ?? [git('rev-parse --short=8 HEAD', String(Date.now())), (JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }).version.replace(/\.0$/, ''), git('log -1 --format=%ct', String(Math.round(Date.now() / 1000)))];

/** Writes version.json: the list of every file of this build with its hash and size. The game compares it with its saved copy. */
const release = (): Plugin => {
  let out = 'dist';
  return {
    name: 'release', apply: 'build', configResolved(c) { out = resolve(c.root, c.build.outDir); },
    closeBundle() {
      const files: Record<string, [string, number]> = {}, walk = (d: string) => { for (const n of readdirSync(d).sort()) { const p = join(d, n); if (statSync(p).isDirectory()) { walk(p); continue; } const f = relative(out, p).replaceAll('\\', '/'); if (f === 'sw.js' || f === 'version.json' || f.startsWith('.') || f.endsWith('.map')) continue; const b = readFileSync(p); files[f] = [createHash('sha1').update(b).digest('hex').slice(0, 10), b.length]; } };
      walk(out); writeFileSync(join(out, 'version.json'), JSON.stringify({ build, version, t: +t, files }));
    },
  };
};

// base './' keeps every asset path relative, so the same build works at
// https://<user>.github.io/<repo>/, on a custom domain, or from any sub-folder.
export default defineConfig(({ command }) => ({
  base: './',
  define: command === 'build' ? { __VERSION__: JSON.stringify(version), __BUILD__: JSON.stringify(build) } : {},
  plugins: [release()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: { manualChunks: (id: string) => (id.includes('node_modules/three/') ? 'three' : undefined) },
    },
  },
}));

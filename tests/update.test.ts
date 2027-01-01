import { describe, expect, it } from 'vitest';
import { mb, missing, newest, type Release } from '../src/core/update';
const rel = (build: string, t: number, files: Release['files']): Release => ({ build, version: build, t, files }), base = 'https://x.test/game/';
describe('updates', () => {
  it('downloads only the files that changed', () => {
    const v = rel('b', 2, { 'index.html': ['new', 900], 'cars/all.pak': ['same', 1e6] }), have = new Set([`${base}index.html?h=old`, `${base}cars/all.pak?h=same`]);
    expect(missing(v, base, have)).toEqual([['index.html', 'new', 900]]);
  });
  it('never steps back to an older release', () => { const a = rel('a', 1, {}), b = rel('b', 2, {}); expect(newest(a, b, null)).toBe(b); expect(newest(b, a, null)).toBe(b); expect(newest(a, null, null)).toBe(a); });
  it('writes sizes for people', () => { expect(mb(26.2e6)).toBe('26 MB'); expect(mb(340)).toBe('1 KB'); });
});

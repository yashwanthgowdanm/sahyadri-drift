type Kid = Node | string | null | undefined | false;
/** h('button.primary', { onclick }, 'Start') */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K | `${K}.${string}`, props: Record<string, unknown> | null = null, ...kids: (Kid | Kid[])[]): HTMLElementTagNameMap[K] {
  const [t, ...cls] = (tag as string).split('.'), e = document.createElement(t) as HTMLElement; if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v as EventListener); else if (k in e && !['role', 'style', 'list'].includes(k) && !k.startsWith('aria')) (e as unknown as Record<string, unknown>)[k] = v; else e.setAttribute(k, String(v)); }
  for (const c of kids.flat()) if (c || c === '') e.append(c as Node | string); return e as HTMLElementTagNameMap[K];
}
export const svg = (html: string) => { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild as SVGElement; };

// Filled in by vite.config.ts: the number people see (from package.json) and the id of this exact build.
declare const __VERSION__: string, __BUILD__: string;
export const VERSION = typeof __VERSION__ === 'string' ? __VERSION__ : 'dev', BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';

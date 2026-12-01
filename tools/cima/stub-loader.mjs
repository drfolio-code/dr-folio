import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(s, c, next) { if (s.endsWith('vendor/libs.js')) return { url: ${JSON.stringify(new URL('./stub-libs.mjs', import.meta.url).href)}, shortCircuit: true }; return next(s, c); }`));
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.sessionStorage = globalThis.sessionStorage || globalThis.localStorage;

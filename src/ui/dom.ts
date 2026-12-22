import icons from '../data/icons.json';
export const icon = (n: string, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 512 512" aria-hidden="true">${(icons as Record<string, string>)[n] ?? ''}</svg>`;
export function el<T extends HTMLElement = HTMLElement>(html: string, parent?: HTMLElement): T { const t = document.createElement('template'); t.innerHTML = html.trim(); const e = t.content.firstElementChild as T; parent?.appendChild(e); return e; }
export const $ = <T extends HTMLElement = HTMLElement>(r: ParentNode, s: string) => r.querySelector(s) as T;
export const $$ = (r: ParentNode, s: string) => [...r.querySelectorAll<HTMLElement>(s)];
export const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

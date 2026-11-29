/**
 * Default look of <Bell /> and <Inbox />. Injected once into <head> by the
 * provider (turn off with injectStyles={false} and include `styles` yourself,
 * e.g. under a strict Content-Security-Policy).
 *
 * Theme it with CSS variables on .nh-root (light defaults, dark under
 * theme="dark", or theme="auto" + a dark OS setting). Every rule uses
 * :where(), so any selector of yours wins without !important.
 */
const LIGHT = `
  --nh-bg: #ffffff;
  --nh-fg: #111827;
  --nh-muted: #5b6472;
  --nh-border: #e5e7eb;
  --nh-hover: #f3f4f6;
  --nh-unread-bg: #eef2ff;
  --nh-accent: #4f46e5;
  --nh-focus: #4f46e5;
  --nh-badge-bg: #dc2626;
  --nh-badge-fg: #ffffff;
  --nh-shadow: 0 12px 32px rgba(17, 24, 39, 0.14), 0 2px 6px rgba(17, 24, 39, 0.06);
  color-scheme: light;
`;

const DARK = `
  --nh-bg: #111827;
  --nh-fg: #f9fafb;
  --nh-muted: #9ca3af;
  --nh-border: #1f2937;
  --nh-hover: #1f2937;
  --nh-unread-bg: #1e1b4b;
  --nh-accent: #818cf8;
  --nh-focus: #a5b4fc;
  --nh-badge-bg: #dc2626;
  --nh-badge-fg: #ffffff;
  --nh-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
  color-scheme: dark;
`;

export const styles = `
:where(.nh-root) {${LIGHT}
  --nh-radius: 12px;
  --nh-font: inherit;
  --nh-width: 380px;
  --nh-max-height: 480px;
  --nh-bell-size: 40px;
  font-family: var(--nh-font);
}
:where(.nh-root[data-nh-theme="dark"]) {${DARK}}
@media (prefers-color-scheme: dark) {
  :where(.nh-root[data-nh-theme="auto"]) {${DARK}}
}

:where(.nh-root) *, :where(.nh-root) *::before, :where(.nh-root) *::after { box-sizing: border-box; }
:where(.nh-root) :focus-visible { outline: 2px solid var(--nh-focus); outline-offset: 2px; }
:where(.nh-sr-only) {
  position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
}

/* Bell */
:where(.nh-bell-wrapper) { position: relative; display: inline-block; background: transparent; }
:where(.nh-bell) {
  position: relative; display: inline-flex; align-items: center; justify-content: center;
  width: var(--nh-bell-size); height: var(--nh-bell-size); padding: 0;
  border: 0; border-radius: 999px; background: transparent; color: inherit; cursor: pointer;
}
:where(.nh-bell:hover) { background: var(--nh-hover); }
:where(.nh-bell svg) { width: 22px; height: 22px; }
:where(.nh-badge) {
  position: absolute; top: 2px; right: 2px; min-width: 18px; height: 18px; padding: 0 5px;
  border-radius: 999px; border: 2px solid var(--nh-bg);
  background: var(--nh-badge-bg); color: var(--nh-badge-fg);
  font-size: 11px; font-weight: 700; line-height: 14px; text-align: center;
}
:where(.nh-popover) {
  position: absolute; top: calc(100% + 8px); right: 0; z-index: 1000;
  width: min(var(--nh-width), calc(100vw - 16px));
}
:where(.nh-popover[data-placement="bottom-start"]) { right: auto; left: 0; }

/* Inbox */
:where(.nh-inbox) {
  display: flex; flex-direction: column; max-height: var(--nh-max-height);
  background: var(--nh-bg); color: var(--nh-fg);
  border: 1px solid var(--nh-border); border-radius: var(--nh-radius);
  box-shadow: var(--nh-shadow); overflow: hidden; text-align: left;
  font-size: 14px; line-height: 1.4;
}
:where(.nh-inbox:focus) { outline: none; }
:where(.nh-header) {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 12px 16px; border-bottom: 1px solid var(--nh-border);
}
:where(.nh-title) { margin: 0; font-size: 15px; font-weight: 600; }
:where(.nh-link) {
  padding: 4px 6px; border: 0; border-radius: 6px; background: transparent;
  color: var(--nh-accent); font: inherit; font-size: 13px; cursor: pointer;
}
:where(.nh-link:hover:not(:disabled)) { background: var(--nh-hover); }
:where(.nh-link:disabled) { color: var(--nh-muted); cursor: default; }
:where(.nh-list) { margin: 0; padding: 0; list-style: none; overflow-y: auto; }
:where(.nh-list > li + li) { border-top: 1px solid var(--nh-border); }
:where(.nh-item) {
  display: grid; grid-template-columns: 8px 1fr; column-gap: 10px; width: 100%;
  padding: 12px 16px; border: 0; background: transparent; color: inherit;
  font: inherit; text-align: left; cursor: pointer;
}
:where(.nh-item:hover) { background: var(--nh-hover); }
:where(.nh-item[data-unread="true"]) { background: var(--nh-unread-bg); }
:where(.nh-item[data-unread="true"]:hover) { background: var(--nh-hover); }
:where(.nh-dot) { width: 8px; height: 8px; margin-top: 6px; border-radius: 999px; }
:where(.nh-item[data-unread="true"] .nh-dot) { background: var(--nh-accent); }
:where(.nh-item-content) { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
:where(.nh-item-title) { font-weight: 600; overflow-wrap: anywhere; }
:where(.nh-item-body) { overflow-wrap: anywhere; white-space: pre-line; }
:where(.nh-item[data-unread="false"] .nh-item-title),
:where(.nh-item[data-unread="false"] .nh-item-body) { color: var(--nh-muted); }
:where(.nh-time) { color: var(--nh-muted); font-size: 12px; }
:where(.nh-state) { margin: 0; padding: 32px 16px; color: var(--nh-muted); text-align: center; }
:where(.nh-more) {
  margin: 8px 16px 12px; padding: 8px; border: 1px solid var(--nh-border); border-radius: 8px;
  background: transparent; color: var(--nh-fg); font: inherit; font-size: 13px; cursor: pointer;
}
:where(.nh-more:hover:not(:disabled)) { background: var(--nh-hover); }
`;

const STYLE_ID = 'notifyhub-react-styles';

/** Adds the default styles to <head> once (no-op on the server). */
export function injectStyles(): void {
  if (typeof document === 'undefined' || document.getElementById(STYLE_ID))
    return;
  const el = document.createElement('style');
  el.id = STYLE_ID;
  el.textContent = styles;
  document.head.appendChild(el);
}

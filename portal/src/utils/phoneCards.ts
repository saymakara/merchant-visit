/**
 * (25 Dec 2026) Phone view: wide tables and row lists are read as cards (one card per row) on a narrow screen.
 * This only marks the page: which heading belongs to which cell (data-l), what the cell is (data-r) and whether it is empty
 * (data-e). The look is in index.css ("Phone cards"), inside a narrow-screen media query. Nothing is moved, added or removed,
 * so every button, tick box and live update keeps working, and on a computer it does nothing.
 */
export const PHONE_QUERY = '(max-width: 767px)';

const text = (e: Element) => (e.textContent || '').replace(/\s+/g, ' ').trim();
const TITLE = [/^(sim number|request id|action type)$/i, /^(merchant name|market|booth name|staff name|staff|branch name|branch|name)$/i, /merchant|market|booth|outlet/i, /name/i, /serial|sim|item|mid|unit/i];

/** What a column is: 'no' (number / tick box), 'act' (buttons), 'more' (the arrow that opens the row), 'title' (the card's heading), 'sm' (a short figure), '' (a normal field). */
export function columnRoles(labels: string[], sample: string[][]): string[] {
  const roles: string[] = labels.map((l, i) => {
    if (/^(no\.?|#)$/i.test(l) || (i === 0 && !l)) return 'no';
    if (/(^|[^a-z])(actions?|decision)$/i.test(l)) return 'act';
    if (/^expand$/i.test(l) || (!l && i === labels.length - 1)) return 'more';
    const vals = sample.map((r) => r[i] || '');
    return vals.length && vals.every((v) => v.length <= 7) && vals.some((v) => /^[\d.,%+\-–—/ ]+$/.test(v)) ? 'sm' : '';
  });
  // a column that is often empty (a unit in stock has no merchant) is no heading for a card
  const filled = (i: number) => sample.filter((r) => EMPTY.test(r[i] || '')).length <= sample.length / 5;
  let t = -1;
  for (const re of TITLE) { t = labels.findIndex((l, i) => roles[i] === '' && re.test(l) && filled(i)); if (t >= 0) break; }
  if (t < 0) t = roles.indexOf('');
  if (t >= 0) roles[t] = 'title';
  return roles;
}

const set = (e: Element, k: string, v: string | null) => {
  if (v === null) { if (e.hasAttribute(k)) e.removeAttribute(k); } else if (e.getAttribute(k) !== v) e.setAttribute(k, v);
};
const CONTROL = 'button, a, input, select, textarea, img, svg, [role="button"]';
const EMPTY = /^[-–—]?$/;

function mark(heads: Element[], rows: Element[][]) {
  const labels = heads.map(text);
  const roles = columnRoles(labels, rows.slice(0, 30).map((r) => r.map(text)));
  heads.forEach((h) => set(h, 'data-k', h.querySelector('button, input, [role="button"], svg') || h.classList.contains('cursor-pointer') ? '1' : null));
  rows.forEach((cells) => cells.forEach((c, i) => {
    set(c, 'data-l', labels[i] || '');
    set(c, 'data-r', roles[i]);
    set(c, 'data-e', !/^(title|more|act)$/.test(roles[i]) && EMPTY.test(text(c)) && !c.querySelector(CONTROL) ? '1' : null);
  }));
}

/** A plain table: one heading row, five columns or more. Matrix tables (grouped or merged headings) keep their sideways scroll. */
function markTable(t: HTMLTableElement) {
  const head = t.tHead?.rows;
  if (!head || head.length !== 1 || t.classList.contains('kpi-matrix-table')) return;
  const heads = [...head[0].cells];
  // up to four columns fit a phone as a table, once the text may wrap
  if (heads.length < 5) { set(t, 'data-fit', '1'); return; }
  if ( heads.some((h) => h.colSpan > 1 || h.rowSpan > 1)) return;
  const rows = [...t.tBodies].flatMap((b) => [...b.rows]);
  const full = rows.filter((r) => r.cells.length === heads.length);
  if (rows.some((r) => [...r.cells].some((c) => c.rowSpan > 1))) return;
  set(t, 'data-cards', 'table');
  rows.forEach((r) => set(r, 'data-row', r.cells.length === heads.length ? '1' : 'wide'));
  mark(heads, full.map((r) => [...r.cells]));
}

/** A list drawn as a grid: a heading strip (.glass-table-thead) and rows that use the same column template. */
function markGrid(h: HTMLElement) {
  if (h.tagName !== 'DIV') return;
  const tpl = [...h.classList].find((c) => c.startsWith('grid-cols-['));
  const box = h.parentElement;
  if (!tpl || !box || h.children.length < 5) return;
  const rows = [...box.getElementsByClassName(tpl)].filter((r) => r !== h && r.children.length === h.children.length);
  set(box, 'data-cards', 'grid');
  rows.forEach((r) => set(r, 'data-row', '1'));
  mark([...h.children], rows.map((r) => [...r.children]));
}

function markAll() {
  document.querySelectorAll('table').forEach((t) => markTable(t as HTMLTableElement));
  document.querySelectorAll<HTMLElement>('.glass-table-thead').forEach(markGrid);
}

let started = false;
export function startPhoneCards(): void {
  if (started || typeof window === 'undefined' || !window.matchMedia || !document.body) return;
  started = true;
  const mq = window.matchMedia(PHONE_QUERY);
  let frame = 0, late = 0;
  // a new page is marked before it is painted; further changes at most every 200 ms (live figures, typing in a filter)
  const run = () => { frame = 0; markAll(); late = window.setTimeout(() => { late = 0; if (again) { again = false; frame = requestAnimationFrame(run); } }, 200); };
  let again = false;
  const ask = () => { if (late) again = true; else if (!frame) frame = requestAnimationFrame(run); };
  const seen = new MutationObserver(ask);
  const sync = () => {
    if (mq.matches) { seen.observe(document.body, { childList: true, subtree: true, characterData: true }); ask(); } else seen.disconnect();
  };
  mq.addEventListener?.('change', sync);
  sync();
}

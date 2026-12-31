/** (30 Dec 2026) The map itself: streets on a canvas, zones as shapes above it, markers on top. Drag to move, wheel or two fingers to zoom. */
import React, { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, Scan } from 'lucide-react';
import { ORIGIN, SMALL_FROM, YK, drawNames, drawStreets, loadSmallStreets, loadStreets, metersPerPixel, placeNames, type MapName, type MapView, type StreetData } from '../../utils/streetMap';

export interface MapHandle { go: (x: number, y: number, k?: number) => void; /** moves the map only when the place is outside the view */ show: (x: number, y: number) => void; /** moves the map down by so many pixels */ down: (px: number) => void; /** glides to a region, or to the whole city */ fit: (r: Region | null) => void }
export interface MapDraw { view: MapView; /** the zoom the names are placed for: it follows in steps, so they do not change place while the map is zoomed */ calm: number; w: number; h: number; X: (x: number) => number; Y: (y: number) => number; /** px on the screen -> map units */ at: (px: number, py: number) => [number, number]; /** for shapes in map units */ transform: string }

export interface Region { x0: number; y0: number; x1: number; y1: number }
const K_MIN = 0.007, K_MAX = 1.5, CITY: Region = { x0: 2100, y0: 2600, x1: 33750, y1: 31100 };     // the whole of Phnom Penh
const limit = (v: MapView): MapView => ({ k: Math.min(K_MAX, Math.max(K_MIN, v.k)), x: Math.min(ORIGIN.w, Math.max(0, v.x)), y: Math.min(ORIGIN.h, Math.max(0, v.y)) });
const homeView = (w: number, h: number, r: Region = CITY): MapView => limit({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2, k: Math.min((w - 24) / (r.x1 - r.x0), (h - 24) / ((r.y1 - r.y0) * YK)) });
let kept: MapView | null = null;                                  // the same place again after another tab

export const MapCanvas = React.forwardRef<MapHandle, {
  streets: boolean; /** names of districts and quarters in the city view */ districts: boolean; /** what is shown at first: all zones */ home?: Region; label: string; cursor?: string; onClick?: (x: number, y: number) => void; children: (d: MapDraw) => React.ReactNode; className?: string;
}>(({ streets, districts, home, label, cursor, onClick, children, className = '' }, ref) => {
  const box = useRef<HTMLDivElement | null>(null), canvas = useRef<HTMLCanvasElement | null>(null), text = useRef<HTMLCanvasElement | null>(null), ground = useRef<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null), [view, setView] = useState<MapView | null>(kept);
  const [data, setData] = useState<StreetData | null>(null), [error, setError] = useState(false), [fonts, setFonts] = useState(0);
  useLayoutEffect(() => {
    const el = box.current!; const read = () => setSize((s) => { const w = el.clientWidth, h = el.clientHeight; return s && s.w === w && s.h === h ? s : { w, h }; });
    read(); const o = new ResizeObserver(read); o.observe(el); return () => o.disconnect();
  }, []);
  const v = view || (size ? homeView(size.w, size.h, home) : null);
  const now = useRef<{ v: MapView; w: number; h: number } | null>(null);
  const wait = useRef(0);
  if (v && size) now.current = { v: wait.current && now.current ? now.current.v : v, w: size.w, h: size.h };
  // many small moves become one drawing a frame; streets, zones and markers are drawn together, so nothing slides
  const put = useCallback((n: MapView) => { kept = limit(n); if (now.current) now.current.v = kept; if (!wait.current) wait.current = requestAnimationFrame(() => { wait.current = 0; setView(kept); }); }, []);
  useEffect(() => () => { cancelAnimationFrame(wait.current); wait.current = 0; }, []);

  useEffect(() => { if (streets && !data) { let on = true; loadStreets().then((d) => { if (on) setData(d); }).catch(() => { if (on) setError(true); }); return () => { on = false; }; } }, [streets, data]);
  const near = !!v && 1 / metersPerPixel(v.k) >= SMALL_FROM;
  useEffect(() => { if (streets && near && data && !data.small.length) { let on = true; loadSmallStreets().then((small) => { if (on) setData((d) => (d ? { ...d, small } : d)); }).catch(() => {}); return () => { on = false; }; } }, [streets, near, data]);
  useEffect(() => { let on = true; void document.fonts?.ready.then(() => { if (on) setFonts(1); }); return () => { on = false; }; }, []);

  // names are placed again when the map stands still, or has moved a lot: in between they only travel with it
  const [calm, setCalm] = useState<MapView | null>(null), calmed = useRef<MapView | null>(null);
  if (v && size) { const c = calmed.current; if (!c || Math.abs(Math.log(v.k / c.k)) > 0.34 || Math.abs(v.x - c.x) * v.k > size.w * 0.35 || Math.abs(v.y - c.y) * v.k > size.h * 0.35) calmed.current = v; }
  const calmView = calmed.current;
  useEffect(() => { if (!v || calmed.current === v) return; const t = setTimeout(() => { calmed.current = v; setCalm(v); }, 140); return () => clearTimeout(t); }, [v, calm]);

  // Streets: drawn for every frame. On a slow computer the last drawing is stretched along while the map moves (always in line with the zones), with a
  // ready picture of the whole city under it for the edges, and drawn again when the map stops. The number of pixels never changes, so nothing turns blurred and sharp again.
  const pace = useRef({ slow: false, late: 0, last: 0 }), drawnFor = useRef<{ v: MapView; key: unknown[] } | null>(null), groundFor = useRef<{ v: MapView; size: unknown; data: unknown } | null>(null);
  useLayoutEffect(() => {
    const c = canvas.current; if (!c || !size || !v) return;
    const p = pace.current, key = [size, streets, data, fonts, p.slow], had = drawnFor.current, same = !!had && had.key.every((x, i) => x === key[i]), t0 = performance.now(), gap = t0 - p.last, moving = gap < 200;
    const m = p.slow ? 0.2 : 0, mw = Math.round(size.w * m), mh = Math.round(size.h * m), W = size.w + mw * 2, H = size.h + mh * 2, q = Math.min(3, window.devicePixelRatio || 1);
    const paint = () => {
      if (c.width !== Math.round(W * q) || c.height !== Math.round(H * q)) { c.width = Math.round(W * q); c.height = Math.round(H * q); }
      Object.assign(c.style, { left: `${-mw}px`, top: `${-mh}px`, width: `${W}px`, height: `${H}px`, transform: '' });
      const g = c.getContext('2d'); if (!g) return;
      g.setTransform(q, 0, 0, q, 0, 0);
      if (streets && data) drawStreets(g, W, H, v, data); else { g.fillStyle = streets ? '#f3f1ea' : '#f8fafc'; g.fillRect(0, 0, W, H); }
      drawnFor.current = { v, key }; if (ground.current) ground.current.style.visibility = 'hidden';
    };
    const paintGround = () => {
      const b = ground.current, g = b?.getContext('2d'), G = groundFor.current; if (!b || !g || !streets || !data || (G && G.size === size && G.data === data)) return;
      const hv = homeView(size.w, size.h, home), z = Math.min(2, q);
      b.width = Math.round(size.w * z); b.height = Math.round(size.h * z); g.setTransform(z, 0, 0, z, 0, 0); drawStreets(g, size.w, size.h, hv, data); groundFor.current = { v: hv, size, data };
    };
    const along = (el: HTMLElement, o: MapView) => { const z = v.k / o.k, dx = (o.x - v.x) * v.k, dy = (v.y - o.y) * v.k * YK; el.style.transform = `translate(${dx}px,${dy}px) scale(${z})`; return { z, dx, dy }; };
    let again = 0;
    if (p.slow && same) {
      const { z, dx, dy } = along(c, had!.v), G = groundFor.current, b = G && G.size === size && G.data === data ? ground.current : null, bare = Math.abs(dx) > (W * z - size.w) / 2 || Math.abs(dy) > (H * z - size.h) / 2;
      if (z > 3 || z < 0.2 || (bare && !b)) paint();
      else { if (b) { along(b, G!.v); b.style.visibility = bare ? 'visible' : 'hidden'; } again = window.setTimeout(() => { paint(); p.last = 0; again = window.setTimeout(paintGround, 200); }, 150); }
    } else paint();
    const t1 = performance.now(); p.last = t1;
    if (moving && (t1 - t0 > 14 || gap > 30)) { if (++p.late > 3) p.slow = true; } else p.late = Math.max(0, p.late - 0.25);
    return () => clearTimeout(again);
  }, [size, v, streets, data, fonts]);

  const names = useRef<MapName[]>([]), fade = useRef(0), nameKey = useRef<unknown[]>([]);
  useLayoutEffect(() => {
    const c = text.current; if (!c || !size || !v || !calmView) return;
    const q = Math.min(3, window.devicePixelRatio || 1), W = Math.round(size.w * q), H = Math.round(size.h * q);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d'); if (!g) return; g.setTransform(q, 0, 0, q, 0, 0); g.textRendering = 'geometricPrecision';
    const key = [calmView, streets, data, districts, fonts, size];
    if (key.some((x, i) => x !== nameKey.current[i])) {
      const first = !nameKey.current[2]; nameKey.current = key;
      names.current = streets && data ? placeNames(g, size.w, size.h, v, data, districts, names.current) : [];
      if (first || matchMedia('(prefers-reduced-motion: reduce)').matches) names.current = names.current.filter((n) => !n.gone).map((n) => ({ ...n, see: 1 }));
    }
    drawNames(g, size.w, size.h, v, names.current);
    let t0 = performance.now();
    const step = (t: number) => {
      const d = Math.max(0, t - t0) / 180; t0 = t; let busy = false;
      names.current = names.current.filter((n) => { n.see = Math.min(1, Math.max(0, n.see + (n.gone ? -d : d))); if (n.gone ? n.see > 0 : n.see < 1) busy = true; return !n.gone || n.see > 0; });
      drawNames(g, size.w, size.h, v, names.current); if (busy) fade.current = requestAnimationFrame(step);
    };
    if (names.current.some((n) => n.gone || n.see < 1)) fade.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(fade.current);
  }, [size, v, calmView, streets, districts, data, fonts]);

  const slide = useRef(0), zoom = useRef<{ k: number; px: number; py: number; t: number; id: number } | null>(null), stopZoom = () => { if (zoom.current) cancelAnimationFrame(zoom.current.id); zoom.current = null; };
  const hold = (e: React.SyntheticEvent) => { cancelAnimationFrame(slide.current); if (e.type !== 'wheel' && !(e.target as Element).closest?.('[data-map-card]')) stopZoom(); };
  useEffect(() => () => { cancelAnimationFrame(slide.current); stopZoom(); }, []);
  /** the view at zoom k with the place under (px, py) unmoved */
  const around = (n: { v: MapView; w: number; h: number }, k: number, px: number, py: number): MapView => { const a = 1 / n.v.k - 1 / k; return { k, x: n.v.x + (px - n.w / 2) * a, y: n.v.y - ((py - n.h / 2) * a) / YK }; };
  const show = useCallback((n: MapView | null) => { cancelAnimationFrame(wait.current); wait.current = 0; kept = n && limit(n); if (kept && now.current) now.current.v = kept; setView(kept); }, []);
  /** Zooms softly to f times the zoom; more turns of the wheel or clicks on the way only move the goal. `at once` for two fingers: the fingers are the movement. */
  const zoomAt = useCallback((f: number, px?: number, py?: number, atOnce = false) => {
    const n = now.current; if (!n) return;
    const x = px ?? n.w / 2, y = py ?? n.h / 2, k = Math.min(K_MAX, Math.max(K_MIN, (zoom.current?.k ?? n.v.k) * f));
    if (atOnce || matchMedia('(prefers-reduced-motion: reduce)').matches) { stopZoom(); put(around(n, k, x, y)); return; }
    if (zoom.current) { Object.assign(zoom.current, { k, px: x, py: y }); return; }
    const step = (t: number) => {
      const z = zoom.current, m = now.current; if (!z || !m) return;
      const far = Math.log(z.k / m.v.k), done = Math.abs(far) < 0.002, u = 1 - Math.exp(-Math.min(50, Math.max(4, t - z.t)) / 70); z.t = t;
      show(around(m, done ? z.k : m.v.k * Math.exp(far * u), z.px, z.py));
      if (done) zoom.current = null; else z.id = requestAnimationFrame(step);
    };
    zoom.current = { k, px: x, py: y, t: performance.now(), id: requestAnimationFrame(step) };
  }, [put, show]);
  const fit = useCallback((to: Region | null) => {                // softly: the zoom and the middle arrive together
    const n = now.current; stopZoom(); cancelAnimationFrame(slide.current); if (!n) return;
    const a = n.v, b = homeView(n.w, n.h, to || home), end = to ? b : null, t0 = performance.now(), zoomed = Math.abs(1 / a.k - 1 / b.k) > 1e-3 / b.k;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { show(end); return; }
    const step = (t: number) => {
      const u = Math.min(1, Math.max(0, (t - t0) / 420)), e = u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2, k = a.k * (b.k / a.k) ** e, m = zoomed ? (1 / k - 1 / b.k) / (1 / a.k - 1 / b.k) : 1 - e;
      if (u >= 1) { show(end); return; } show({ k, x: b.x + (a.x - b.x) * m, y: b.y + (a.y - b.y) * m }); slide.current = requestAnimationFrame(step);
    };
    slide.current = requestAnimationFrame(step);
  }, [home, show]);
  useImperativeHandle(ref, () => ({
    go: (x, y, k) => { const n = now.current; stopZoom(); if (n) put({ x, y, k: k ? Math.max(k, n.v.k) : n.v.k }); },
    show: (x, y) => { const n = now.current; if (n && (Math.abs(x - n.v.x) * n.v.k > n.w / 2 - 20 || Math.abs(y - n.v.y) * n.v.k * YK > n.h / 2 - 20)) { stopZoom(); put({ ...n.v, x, y }); } },
    down: (px) => {                                               // glides, unless the person asked for less motion or takes the map
      const n = now.current; if (!n) return; stopZoom(); const v = n.v, dy = px / v.k / YK, t0 = performance.now();
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { put({ ...v, y: v.y + dy }); return; }
      cancelAnimationFrame(slide.current);
      const step = (t: number) => { const u = Math.min(1, Math.max(0, (t - t0) / 320)); show({ ...v, y: v.y + dy * (1 - (1 - u) ** 3) }); if (u < 1) slide.current = requestAnimationFrame(step); };
      slide.current = requestAnimationFrame(step);
    },
    fit,
  }), [put, show, fit]);
  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => { if ((e.target as Element).closest?.('[data-map-card]')) return; e.preventDefault(); const r = el.getBoundingClientRect(); zoomAt(Math.exp(-Math.max(-240, Math.min(240, e.deltaY * (e.deltaMode ? 30 : 1))) * (e.ctrlKey ? 0.008 : 0.0022)), e.clientX - r.left, e.clientY - r.top); };
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel);
  }, [zoomAt]);

  // drag and two fingers
  const touch = useRef(new Map<number, { x: number; y: number }>()), dragged = useRef(false), from = useRef({ x: 0, y: 0 }), glide = useRef<{ x: number; y: number } | null>(null);
  const local = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const down = (e: React.PointerEvent) => {
    if (e.button > 0 || (e.target as Element).closest('[data-map-card],[data-map-own]')) return;
    if (!touch.current.size) { dragged.current = false; from.current = local(e); }
    touch.current.set(e.pointerId, local(e)); glide.current = null;
  };
  const move = (e: React.PointerEvent) => {
    const was = touch.current.get(e.pointerId), n = now.current; if (!was || !n) return;
    const p = local(e), other = [...touch.current].find(([id]) => id !== e.pointerId)?.[1];
    // a hand is never quite still: it is a click until the pointer is 8 px from where it was pressed (12 px for a finger)
    if (other || Math.hypot(p.x - from.current.x, p.y - from.current.y) > (e.pointerType === 'touch' ? 12 : 8)) dragged.current = true;
    if (dragged.current && !box.current!.hasPointerCapture(e.pointerId)) box.current!.setPointerCapture(e.pointerId);
    touch.current.set(e.pointerId, p);
    if (other) {
      const d0 = Math.hypot(was.x - other.x, was.y - other.y) || 1, d1 = Math.hypot(p.x - other.x, p.y - other.y) || 1, m = { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 }, m0 = { x: (was.x + other.x) / 2, y: (was.y + other.y) / 2 };
      put({ ...n.v, x: n.v.x - (m.x - m0.x) / n.v.k, y: n.v.y + (m.y - m0.y) / n.v.k / YK }); zoomAt(d1 / d0, m.x, m.y, true);
    } else if (dragged.current) put({ ...n.v, x: n.v.x - (p.x - was.x) / n.v.k, y: n.v.y + (p.y - was.y) / n.v.k / YK });
  };
  const up = (e: React.PointerEvent) => { touch.current.delete(e.pointerId); };
  const click = (e: React.MouseEvent) => {
    const n = now.current; if (!onClick || !n || dragged.current || (e.target as Element).closest('[data-map-card],[data-map-own]')) return;
    const r = box.current!.getBoundingClientRect(); onClick(n.v.x + (e.clientX - r.left - n.w / 2) / n.v.k, n.v.y - (e.clientY - r.top - n.h / 2) / n.v.k / YK);
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget || !now.current) return; const n = now.current, d = 60 / n.v.k;
    const go: Record<string, () => void> = { ArrowLeft: () => put({ ...n.v, x: n.v.x - d }), ArrowRight: () => put({ ...n.v, x: n.v.x + d }), ArrowUp: () => put({ ...n.v, y: n.v.y + d }), ArrowDown: () => put({ ...n.v, y: n.v.y - d }), '+': () => zoomAt(1.5), '=': () => zoomAt(1.5), '-': () => zoomAt(1 / 1.5) };
    if (go[e.key]) { e.preventDefault(); go[e.key](); }
  };
  const draw = useMemo((): MapDraw | null => {
    if (!v || !size) return null; const { w, h } = size, ky = v.k * YK;
    return { view: v, calm: calmView?.k ?? v.k, w, h, X: (x) => (x - v.x) * v.k + w / 2, Y: (y) => h / 2 - (y - v.y) * ky, at: (px, py) => [v.x + (px - w / 2) / v.k, v.y - (py - h / 2) / ky], transform: `matrix(${v.k} 0 0 ${-ky} ${w / 2 - v.x * v.k} ${h / 2 + v.y * ky})` };
  }, [v, size, calmView]);
  const bar = useMemo(() => { if (!v) return null; const m = metersPerPixel(v.k), want = 90 * m, p = 10 ** Math.floor(Math.log10(want)), n = [5, 2, 1].map((x) => x * p).find((x) => x <= want) || p; return { px: n / m, text: n >= 1000 ? `${n / 1000} km` : `${n} m` }; }, [v]);
  const b = 'w-10 h-10 grid place-items-center text-slate-600 hover:bg-slate-50 cursor-pointer';
  return (
    <div ref={box} tabIndex={0} role="application" aria-label={label} onPointerDownCapture={hold} onWheelCapture={hold} onKeyDownCapture={hold} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={click} onKeyDown={key}
      onDoubleClick={(e) => { if ((e.target as Element).closest('[data-map-card],[data-map-own]')) return; const r = box.current!.getBoundingClientRect(); zoomAt(2, e.clientX - r.left, e.clientY - r.top); }}
      className={`map-frame relative select-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2f7fb5]/50 ${className}`} style={{ touchAction: 'none', cursor: cursor || 'grab', background: streets ? '#f3f1ea' : '#f8fafc' }}>
      <canvas ref={ground} className="absolute inset-0 w-full h-full" style={{ visibility: 'hidden' }} aria-hidden />
      <canvas ref={canvas} className="absolute max-w-none" data-streets="" aria-hidden />
      <canvas ref={text} className="absolute inset-0 w-full h-full" aria-hidden />
      {draw && children(draw)}
      {streets && !data && <p className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-white/95 border border-slate-200 px-3 py-1 text-xs text-slate-600" role="status">{error ? 'The streets could not be read. The zones still work.' : 'Loading streets…'}</p>}
      <div data-map-card className="absolute right-3 bottom-9 flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden divide-y divide-slate-100">
        <button type="button" className={b} aria-label="Zoom in" onClick={() => zoomAt(1.6)}><Plus className="w-4 h-4" /></button>
        <button type="button" className={b} aria-label="Zoom out" onClick={() => zoomAt(1 / 1.6)}><Minus className="w-4 h-4" /></button>
        <button type="button" className={b} aria-label="Show the whole city" onClick={() => fit(null)}><Scan className="w-4 h-4" /></button>
      </div>
      {bar && <div className="absolute left-3 bottom-2.5 text-[11px] leading-none text-slate-600 pointer-events-none" aria-hidden><span className="block border-b-2 border-x-2 border-slate-500/70 h-1.5 mb-1" style={{ width: bar.px }} />{bar.text}</div>}
      {streets && <a data-map-card href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="absolute right-0 bottom-0 bg-white/85 px-2 py-1 text-[11px] leading-none text-slate-600 hover:underline">© OpenStreetMap contributors, Overture Maps</a>}
    </div>
  );
});
MapCanvas.displayName = 'MapCanvas';

/** (30 Dec 2026) The map itself: streets on a canvas, zones as shapes above it, markers on top. Drag to move, wheel or two fingers to zoom. */
import React, { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, Scan } from 'lucide-react';
import { ORIGIN, SMALL_FROM, YK, drawStreets, loadSmallStreets, loadStreets, metersPerPixel, type MapView, type StreetData } from '../../utils/streetMap';

export interface MapHandle { go: (x: number, y: number, k?: number) => void; /** moves the map only when the place is outside the view */ show: (x: number, y: number) => void; /** moves the map down by so many pixels */ down: (px: number) => void }
export interface MapDraw { view: MapView; w: number; h: number; X: (x: number) => number; Y: (y: number) => number; /** px on the screen -> map units */ at: (px: number, py: number) => [number, number]; /** for shapes in map units */ transform: string }

interface Region { x0: number; y0: number; x1: number; y1: number }
const K_MIN = 0.007, K_MAX = 1.5, CITY: Region = { x0: 2100, y0: 2600, x1: 33750, y1: 31100 };     // the whole of Phnom Penh
const limit = (v: MapView): MapView => ({ k: Math.min(K_MAX, Math.max(K_MIN, v.k)), x: Math.min(ORIGIN.w, Math.max(0, v.x)), y: Math.min(ORIGIN.h, Math.max(0, v.y)) });
const homeView = (w: number, h: number, r: Region = CITY): MapView => limit({ x: (r.x0 + r.x1) / 2, y: (r.y0 + r.y1) / 2, k: Math.min((w - 24) / (r.x1 - r.x0), (h - 24) / ((r.y1 - r.y0) * YK)) });
let kept: MapView | null = null;                                  // the same place again after another tab

export const MapCanvas = React.forwardRef<MapHandle, {
  streets: boolean; /** names of districts and quarters in the city view */ districts: boolean; /** what is shown at first: all zones */ home?: Region; label: string; cursor?: string; onClick?: (x: number, y: number) => void; children: (d: MapDraw) => React.ReactNode; className?: string;
}>(({ streets, districts, home, label, cursor, onClick, children, className = '' }, ref) => {
  const box = useRef<HTMLDivElement | null>(null), canvas = useRef<HTMLCanvasElement | null>(null);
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

  // on a slow computer the streets are drawn with fewer pixels while the map moves, and sharp again when it stops
  const pace = useRef({ slow: false, last: 0 });
  useLayoutEffect(() => {
    const c = canvas.current; if (!c || !size || !v) return;
    let again = 0;
    const paint = (sharp: boolean) => {
      const full = Math.min(3, window.devicePixelRatio || 1), r = sharp ? full : Math.min(1, full), W = Math.round(size.w * r), H = Math.round(size.h * r);
      if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
      const g = c.getContext('2d'); if (!g) return;
      g.setTransform(r, 0, 0, r, 0, 0);
      if (streets && data) drawStreets(g, size.w, size.h, v, data, districts); else { g.fillStyle = streets ? '#f3f1ea' : '#f8fafc'; g.fillRect(0, 0, size.w, size.h); }
    };
    const p = pace.current, t = performance.now(), gap = t - p.last, quick = gap < 200 && p.slow; paint(!quick);
    p.last = performance.now(); if (p.last - t > 22 || (gap > 34 && gap < 200)) p.slow = true;
    if (quick) again = window.setTimeout(() => paint(true), 160);
    return () => clearTimeout(again);
  }, [size, v, streets, districts, data, fonts]);

  const slide = useRef(0), hold = () => cancelAnimationFrame(slide.current);
  useEffect(() => () => cancelAnimationFrame(slide.current), []);
  const zoomAt = useCallback((f: number, px?: number, py?: number) => {
    const n = now.current; if (!n) return;
    const x = px ?? n.w / 2, y = py ?? n.h / 2, k = Math.min(K_MAX, Math.max(K_MIN, n.v.k * f)), a = 1 / n.v.k - 1 / k;
    put({ k, x: n.v.x + (x - n.w / 2) * a, y: n.v.y - ((y - n.h / 2) * a) / YK });
  }, [put]);
  useImperativeHandle(ref, () => ({
    go: (x, y, k) => { const n = now.current; if (n) put({ x, y, k: k ? Math.max(k, n.v.k) : n.v.k }); },
    show: (x, y) => { const n = now.current; if (n && (Math.abs(x - n.v.x) * n.v.k > n.w / 2 - 20 || Math.abs(y - n.v.y) * n.v.k * YK > n.h / 2 - 20)) put({ ...n.v, x, y }); },
    down: (px) => {                                               // glides, unless the person asked for less motion or takes the map
      const n = now.current; if (!n) return; const v = n.v, dy = px / v.k / YK, t0 = performance.now();
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { put({ ...v, y: v.y + dy }); return; }
      cancelAnimationFrame(slide.current);
      const step = (t: number) => { const u = Math.min(1, Math.max(0, (t - t0) / 320)); put({ ...v, y: v.y + dy * (1 - (1 - u) ** 3) }); if (u < 1) slide.current = requestAnimationFrame(step); };
      slide.current = requestAnimationFrame(step);
    },
  }), [put]);
  useEffect(() => {
    const el = box.current!;
    const wheel = (e: WheelEvent) => { if ((e.target as Element).closest?.('[data-map-card]')) return; e.preventDefault(); const r = el.getBoundingClientRect(); zoomAt(Math.exp(-Math.max(-240, Math.min(240, e.deltaY * (e.deltaMode ? 30 : 1))) * (e.ctrlKey ? 0.008 : 0.0022)), e.clientX - r.left, e.clientY - r.top); };
    el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel);
  }, [zoomAt]);

  // drag and two fingers
  const touch = useRef(new Map<number, { x: number; y: number }>()), moved = useRef(0), glide = useRef<{ x: number; y: number } | null>(null);
  const local = (e: React.PointerEvent) => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const down = (e: React.PointerEvent) => {
    if (e.button > 0 || (e.target as Element).closest('[data-map-card],[data-map-own]')) return;
    if (!touch.current.size) moved.current = 0;
    touch.current.set(e.pointerId, local(e)); glide.current = null;
  };
  const move = (e: React.PointerEvent) => {
    const was = touch.current.get(e.pointerId), n = now.current; if (!was || !n) return;
    const p = local(e), other = [...touch.current].find(([id]) => id !== e.pointerId)?.[1];
    moved.current += Math.hypot(p.x - was.x, p.y - was.y);
    if (moved.current > 4 && !box.current!.hasPointerCapture(e.pointerId)) box.current!.setPointerCapture(e.pointerId);
    touch.current.set(e.pointerId, p);
    if (other) {
      const d0 = Math.hypot(was.x - other.x, was.y - other.y) || 1, d1 = Math.hypot(p.x - other.x, p.y - other.y) || 1, m = { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 }, m0 = { x: (was.x + other.x) / 2, y: (was.y + other.y) / 2 };
      put({ ...n.v, x: n.v.x - (m.x - m0.x) / n.v.k, y: n.v.y + (m.y - m0.y) / n.v.k / YK }); zoomAt(d1 / d0, m.x, m.y);
    } else if (moved.current > 4) put({ ...n.v, x: n.v.x - (p.x - was.x) / n.v.k, y: n.v.y + (p.y - was.y) / n.v.k / YK });
  };
  const up = (e: React.PointerEvent) => { touch.current.delete(e.pointerId); };
  const click = (e: React.MouseEvent) => {
    const n = now.current; if (!onClick || !n || moved.current > 4 || (e.target as Element).closest('[data-map-card],[data-map-own]')) return;
    const r = box.current!.getBoundingClientRect(); onClick(n.v.x + (e.clientX - r.left - n.w / 2) / n.v.k, n.v.y - (e.clientY - r.top - n.h / 2) / n.v.k / YK);
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.target !== e.currentTarget || !now.current) return; const n = now.current, d = 60 / n.v.k;
    const go: Record<string, () => void> = { ArrowLeft: () => put({ ...n.v, x: n.v.x - d }), ArrowRight: () => put({ ...n.v, x: n.v.x + d }), ArrowUp: () => put({ ...n.v, y: n.v.y + d }), ArrowDown: () => put({ ...n.v, y: n.v.y - d }), '+': () => zoomAt(1.5), '=': () => zoomAt(1.5), '-': () => zoomAt(1 / 1.5) };
    if (go[e.key]) { e.preventDefault(); go[e.key](); }
  };
  const draw = useMemo((): MapDraw | null => {
    if (!v || !size) return null; const { w, h } = size, ky = v.k * YK;
    return { view: v, w, h, X: (x) => (x - v.x) * v.k + w / 2, Y: (y) => h / 2 - (y - v.y) * ky, at: (px, py) => [v.x + (px - w / 2) / v.k, v.y - (py - h / 2) / ky], transform: `matrix(${v.k} 0 0 ${-ky} ${w / 2 - v.x * v.k} ${h / 2 + v.y * ky})` };
  }, [v, size]);
  const bar = useMemo(() => { if (!v) return null; const m = metersPerPixel(v.k), want = 90 * m, p = 10 ** Math.floor(Math.log10(want)), n = [5, 2, 1].map((x) => x * p).find((x) => x <= want) || p; return { px: n / m, text: n >= 1000 ? `${n / 1000} km` : `${n} m` }; }, [v]);
  const b = 'w-10 h-10 grid place-items-center text-slate-600 hover:bg-slate-50 cursor-pointer';
  return (
    <div ref={box} tabIndex={0} role="application" aria-label={label} onPointerDownCapture={hold} onWheelCapture={hold} onKeyDownCapture={hold} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={click} onKeyDown={key}
      onDoubleClick={(e) => { if ((e.target as Element).closest('[data-map-card],[data-map-own]')) return; const r = box.current!.getBoundingClientRect(); zoomAt(2, e.clientX - r.left, e.clientY - r.top); }}
      className={`relative overflow-hidden select-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2f7fb5]/50 ${className}`} style={{ touchAction: 'none', cursor: cursor || 'grab' }}>
      <canvas ref={canvas} className="absolute inset-0 w-full h-full" aria-hidden />
      {draw && children(draw)}
      {streets && !data && <p className="absolute left-1/2 top-3 -translate-x-1/2 rounded-full bg-white/95 border border-slate-200 px-3 py-1 text-xs text-slate-600" role="status">{error ? 'The streets could not be read. The zones still work.' : 'Loading streets…'}</p>}
      <div data-map-card className="absolute right-3 bottom-9 flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden divide-y divide-slate-100">
        <button type="button" className={b} aria-label="Zoom in" onClick={() => zoomAt(1.6)}><Plus className="w-4 h-4" /></button>
        <button type="button" className={b} aria-label="Zoom out" onClick={() => zoomAt(1 / 1.6)}><Minus className="w-4 h-4" /></button>
        <button type="button" className={b} aria-label="Show the whole city" onClick={() => { cancelAnimationFrame(wait.current); wait.current = 0; kept = null; setView(null); }}><Scan className="w-4 h-4" /></button>
      </div>
      {bar && <div className="absolute left-3 bottom-2.5 text-[11px] leading-none text-slate-600 pointer-events-none" aria-hidden><span className="block border-b-2 border-x-2 border-slate-500/70 h-1.5 mb-1" style={{ width: bar.px }} />{bar.text}</div>}
      {streets && <a data-map-card href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="absolute right-0 bottom-0 bg-white/85 px-2 py-1 text-[11px] leading-none text-slate-600 hover:underline">© OpenStreetMap contributors, Overture Maps</a>}
    </div>
  );
});
MapCanvas.displayName = 'MapCanvas';

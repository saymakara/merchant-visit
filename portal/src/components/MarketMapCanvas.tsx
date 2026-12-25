/** (25 Dec 2026) The map itself: Leaflet with OpenStreetMap streets. Loaded only with the Market Map page. */
import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { PIN_KINDS, type LatLng, type MapMarket, type MapPins, type PinKind, type PinSrc, type PinState } from '../services/marketMapService';

const PHNOM_PENH: LatLng = [11.5564, 104.9182];
const COLOR = Object.fromEntries(PIN_KINDS.map((k) => [k.id, k.color])) as Record<PinKind, string>;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c] as string));

/** A small pin drawn on the canvas; its shape tells the work type as well as its colour. */
const ShapePin = L.CircleMarker.extend({
  _updatePath(this: any) {
    const r = this._renderer;
    if (!r._drawing || this._empty()) return;
    const c: CanvasRenderingContext2D = r._ctx, { x, y } = this._point, s = this._radius, k: PinKind = this.options.kind;
    c.beginPath();
    if (k === 'POS') c.rect(x - s * 0.9, y - s * 0.9, s * 1.8, s * 1.8);
    else if (k === 'SB') { c.moveTo(x, y - s * 1.2); c.lineTo(x + s * 1.15, y + s * 0.9); c.lineTo(x - s * 1.15, y + s * 0.9); c.closePath(); }
    else if (k === 'VISIT') { c.moveTo(x, y - s * 1.25); c.lineTo(x + s * 1.25, y); c.lineTo(x, y + s * 1.25); c.lineTo(x - s * 1.25, y); c.closePath(); }
    else c.arc(x, y, s, 0, Math.PI * 2);
    r._fillStroke(c, this);
  },
}) as unknown as new (at: LatLng, o: L.CircleMarkerOptions & { kind: PinKind }) => L.CircleMarker;

/** Names that would cover each other are hidden, the chosen market and the busiest first; zooming in brings them back. */
function tidyLabels(box: HTMLElement) {
  const kept: DOMRect[] = [];
  const all = [...box.querySelectorAll<HTMLElement>('.mm-label')].map((el) => ({ el, r: el.getBoundingClientRect(), on: el.classList.contains('mm-on'), n: Number(el.dataset.n) || 0 }));
  all.sort((a, b) => Number(b.on) - Number(a.on) || b.n - a.n).forEach(({ el, r }) => {
    const free = kept.every((k) => r.right < k.left || r.left > k.right || r.bottom < k.top || r.top > k.bottom);
    el.style.visibility = free ? '' : 'hidden';
    if (free) kept.push(r);
  });
}
/** After the map and its labels have settled in place. */
let tidyTimer = 0;
const tidySoon = (box: React.RefObject<HTMLDivElement | null>) => { window.clearTimeout(tidyTimer); tidyTimer = window.setTimeout(() => { if (box.current) tidyLabels(box.current); }, 60); };

export interface MapFocus { at: LatLng | LatLng[]; zoom?: number; key: number }
interface Props {
  markets: MapMarket[]; pins: MapPins | null; selected: number | null; focus: MapFocus | null;
  onSelect: (id: number) => void; onPin: (src: PinSrc, id: number, state: PinState) => void;
  onView: (view: [number, number, number, number]) => void;
  /** drawing: the corners, the picked corner, and whether a click on the map adds one */
  edit?: { marketId: number; ring: LatLng[]; picked: number | null; adding: boolean } | null;
  onRing?: (ring: LatLng[], picked: number | null) => void; onFinish?: () => void;
}

export const MarketMapCanvas: React.FC<Props> = (props) => {
  const box = useRef<HTMLDivElement | null>(null);
  const st = useRef<{ map: L.Map; areas: L.LayerGroup; pins: L.LayerGroup; edit: L.LayerGroup } | null>(null);
  const live = useRef(props);
  live.current = props;
  const { markets, pins, selected, focus, edit } = props;

  useEffect(() => {
    const map = L.map(box.current as HTMLDivElement, { preferCanvas: true, center: PHNOM_PENH, zoom: 13, minZoom: 6, maxZoom: 19, maxBounds: [[8, 100], [16, 110]] });
    map.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors' }).addTo(map);
    st.current = { map, areas: L.layerGroup().addTo(map), pins: L.layerGroup().addTo(map), edit: L.layerGroup().addTo(map) };
    const tell = () => { const b = map.getBounds(); live.current.onView([b.getSouth(), b.getWest(), b.getNorth(), b.getEast()]); };
    let t = window.setTimeout(tell, 0);
    map.on('moveend resize', () => { window.clearTimeout(t); t = window.setTimeout(tell, 250); });
    map.on('click', (e: L.LeafletMouseEvent) => {
      const { edit: ed, onRing } = live.current;
      if (ed?.adding && ed.ring.length < 200) onRing?.([...ed.ring, [round(e.latlng.lat), round(e.latlng.lng)]], null);
    });
    map.on('zoomend moveend', () => tidySoon(box));
    const ro = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    ro.observe(box.current as HTMLDivElement);
    return () => { window.clearTimeout(t); ro.disconnect(); map.remove(); st.current = null; };
  }, []);

  useEffect(() => {
    if (!st.current || !focus) return;
    const { map } = st.current;
    if (Array.isArray(focus.at[0])) map.fitBounds(focus.at as LatLng[], { padding: [70, 70], maxZoom: 18, animate: false });
    else map.setView(focus.at as LatLng, focus.zoom ?? 16, { animate: false });
  }, [focus]);

  useEffect(() => {
    if (!st.current) return;
    const g = st.current.areas;
    g.clearLayers();
    markets.forEach((m) => {
      if (!m.ring || m.id === edit?.marketId) return;
      const on = m.id === selected;
      const p = L.polygon(m.ring, { color: on ? '#17558a' : '#0f766e', weight: on ? 3 : 2, fillOpacity: on ? 0.17 : 0.1, bubblingMouseEvents: !!edit }).addTo(g);
      if (!edit) p.on('click', () => live.current.onSelect(m.id));
      const tip = p.bindTooltip(`${esc(m.name)} <b>${m.merchants.toLocaleString()}</b>`, { permanent: true, direction: 'center', className: `mm-label${on ? ' mm-on' : ''}`, interactive: false }).getTooltip()?.getElement();
      if (tip) tip.dataset.n = String(m.merchants);
    });
    tidySoon(box);
  }, [markets, selected, edit?.marketId]);

  useEffect(() => {
    if (!st.current) return;
    const { pins: g, map } = st.current;
    g.clearLayers();
    (pins?.groups || []).forEach(([la, ln, n]) => {
      const d = n >= 1000 ? 46 : n >= 100 ? 38 : 30;
      L.marker([la, ln], { icon: L.divIcon({ className: 'mm-group', html: n.toLocaleString(), iconSize: [d, d] }), keyboard: false, title: `${n.toLocaleString()} pins. Click to zoom in.` })
        .on('click', () => map.setView([la, ln], map.getZoom() + 2)).addTo(g);
    });
    (pins?.pins || []).forEach(([src, id, kind, la, ln, state]) => {
      const inside = state === 'in' || state === 'chk', near = state === 'near';
      new ShapePin([la, ln], {
        kind, radius: 5, weight: near || state === 'chk' ? 2 : 1.2, fillOpacity: 1, bubblingMouseEvents: !!live.current.edit?.adding,
        color: near || state === 'chk' ? '#c07d0a' : '#ffffff', fillColor: inside ? COLOR[kind] : near ? '#ffffff' : '#94a3b8',
      }).on('click', () => { if (!live.current.edit) live.current.onPin(src, id, state); }).addTo(g);
    });
  }, [pins, edit?.adding]);

  // drawing: the outline, a square per corner, a small dot between two corners
  const ring = edit?.ring, picked = edit?.picked ?? null, adding = !!edit?.adding;
  useEffect(() => {
    if (!st.current) return;
    const g = st.current.edit;
    g.clearLayers();
    if (!ring) return;
    const line = (adding ? L.polyline(ring, { color: '#17558a', weight: 2.5, dashArray: '7 5', interactive: false }) : L.polygon(ring, { color: '#17558a', weight: 2.5, dashArray: '7 5', fillOpacity: 0.15, interactive: false })).addTo(g);
    ring.forEach((c, i) => {
      const close = adding && i === 0 && ring.length > 2;
      const mk = L.marker(c, { draggable: true, autoPan: true, title: close ? 'Click to finish the outline' : `Corner ${i + 1}: drag to move, click to pick`, icon: L.divIcon({ className: `mm-corner${picked === i ? ' mm-picked' : ''}${close ? ' mm-close' : ''}`, iconSize: [14, 14] }) }).addTo(g);
      const moved = (): LatLng[] => { const p = mk.getLatLng(); return ring.map((r, k) => (k === i ? [round(p.lat), round(p.lng)] : r)); };
      mk.on('drag', () => line.setLatLngs(moved()));
      mk.on('dragend', () => live.current.onRing?.(moved(), i));
      mk.on('click', () => { if (close) live.current.onFinish?.(); else live.current.onRing?.(ring, i); });
      if (!adding && ring.length < 200) {
        const n = ring[(i + 1) % ring.length], mid: LatLng = [round((c[0] + n[0]) / 2), round((c[1] + n[1]) / 2)];
        L.marker(mid, { title: 'Click to add a corner here', keyboard: false, icon: L.divIcon({ className: 'mm-mid', iconSize: [10, 10] }) })
          .on('click', () => live.current.onRing?.([...ring.slice(0, i + 1), mid, ...ring.slice(i + 1)], i + 1)).addTo(g);
      }
    });
  }, [ring, picked, adding]);

  // Leaflet writes its own classes on the inner box, so React must never change that box's className
  return <div className={`absolute inset-0 z-0 overflow-hidden ${adding ? 'mm-adding' : ''}`}><div ref={box} className="mm-map w-full h-full" role="application" aria-label="Map of the market areas" /></div>;
};
const round = (n: number) => Math.round(n * 1e6) / 1e6;

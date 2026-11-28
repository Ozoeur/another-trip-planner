import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { AppState } from '../state';
import type { Stop } from '../types';
import { useI18n } from '../i18n';
import { samePlace } from '../lib/geo';
import { categoryPath, IconLocate } from './icons';
import { DayPills } from './ItineraryView';
import { IconButton } from './ui';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function stopIcon(stop: Stop, n: number, selected: boolean) {
  const color = stop.meal ? 'var(--meal)' : 'var(--brand)';
  const size = selected ? 40 : 32;
  const inner = stop.placeholder
    ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${categoryPath('restaurant')}"/></svg>`
    : `<span style="font:700 ${selected ? 16 : 14}px/1 var(--font-sans)">${n}</span>`;
  return L.divIcon({
    className: 'atp-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};color:${stop.meal ? 'var(--on-meal)' : 'var(--on-brand)'};display:flex;align-items:center;justify-content:center;border:3px solid var(--surface);box-shadow:0 2px 8px rgba(0,0,0,.3);${stop.placeholder ? 'opacity:.75;border-style:dashed;' : ''}">${inner}</div>`,
  });
}

function anchorIcon(kind: 'home' | 'start' | 'end') {
  const path =
    kind === 'end'
      ? 'M5 21V4M5 4h11l-2 4 2 4H5'
      : 'M3 18V6M3 14h18v4M21 14v-2.5a3 3 0 0 0-3-3h-7v5.5M7 11m-1.8 0a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0';
  return L.divIcon({
    className: 'atp-marker',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    html: `<div style="width:36px;height:36px;border-radius:10px;background:var(--label);color:var(--bg);display:flex;align-items:center;justify-content:center;border:3px solid var(--surface);box-shadow:0 2px 8px rgba(0,0,0,.3)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg></div>`,
  });
}

const routeColor = { walk: 'var(--route-walk)', transit: 'var(--route-transit)', car: 'var(--route-car)' } as const;

export function MapView({ app, showPills = true }: { app: AppState; showPills?: boolean }) {
  const { t } = useI18n();
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const bounds = useRef<L.LatLngBounds | null>(null);
  const { trip, dayIndex, selectedStopId, setSelectedStopId, setTab } = app;

  useEffect(() => {
    if (!el.current || map.current) return;
    map.current = L.map(el.current, { zoomControl: false, attributionControl: true }).setView([46.6, 2.4], 5);
    L.control.zoom({ position: 'bottomright' }).addTo(map.current);
    // Fond OpenStreetMap ; en thème sombre, il est assombri par un filtre CSS (aucun fond sombre gratuit sans clé).
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map.current);
    layer.current = L.layerGroup().addTo(map.current);
    let lastWidth = 0;
    const ro = new ResizeObserver(([entry]) => {
      map.current?.invalidateSize();
      // La carte devient visible (onglet Carte) : on recadre sur l'itinéraire.
      if (lastWidth === 0 && entry.contentRect.width > 0) setTimeout(() => fitRef.current(), 50);
      lastWidth = entry.contentRect.width;
    });
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      map.current?.remove();
      map.current = null;
    };
  }, []);

  const fit = () => {
    const m = map.current;
    if (m && bounds.current?.isValid() && m.getSize().x > 0) m.fitBounds(bounds.current, { padding: [48, 48], maxZoom: 16 });
  };
  const fitRef = useRef(fit);
  fitRef.current = fit;

  const day = trip?.days[Math.min(dayIndex, trip.days.length - 1)];
  useEffect(() => {
    const m = map.current;
    const g = layer.current;
    if (!m || !g) return;
    g.clearLayers();
    if (!trip || !day) return;
    const mode = trip.mode === 'roadtrip' ? 'car' : trip.options.transport;
    const latlngs: L.LatLngExpression[] = [];
    if (day.geometry && day.geometry.length > 1) {
      L.polyline(day.geometry, { color: 'var(--surface)', weight: 9, opacity: 0.9 }).addTo(g);
      L.polyline(day.geometry, { color: routeColor[mode], weight: 5, opacity: 0.95, dashArray: mode === 'walk' ? '2 9' : undefined, lineCap: 'round' }).addTo(g);
      latlngs.push(...day.geometry);
    }
    const loop = samePlace(day.start, day.end);
    if (day.start) {
      L.marker([day.start.lat, day.start.lng], { icon: anchorIcon(loop ? 'home' : 'start'), title: day.start.name, zIndexOffset: 500 })
        .bindPopup(`<div style="padding:12px 14px"><strong>${esc(day.start.name)}</strong></div>`)
        .addTo(g);
      latlngs.push([day.start.lat, day.start.lng]);
    }
    if (day.end && !loop) {
      L.marker([day.end.lat, day.end.lng], { icon: anchorIcon('end'), title: day.end.name, zIndexOffset: 500 })
        .bindPopup(`<div style="padding:12px 14px"><strong>${esc(day.end.name)}</strong></div>`)
        .addTo(g);
      latlngs.push([day.end.lat, day.end.lng]);
    }
    let n = 0;
    day.stops.forEach((s) => {
      if (!s.placeholder) n++;
      const selected = s.id === selectedStopId;
      const marker = L.marker([s.lat, s.lng], {
        icon: stopIcon(s, n, selected),
        title: s.name,
        keyboard: true,
        zIndexOffset: selected ? 1000 : 0,
      })
        .bindPopup(
          `<div style="padding:12px 14px"><div style="font-size:0.8125rem;color:var(--label-2)">${esc(s.time ?? '')}</div><strong style="font-size:1rem">${esc(
            s.name,
          )}</strong>${s.description ? `<p style="margin:4px 0 0;font-size:0.875rem;color:var(--label-2)">${esc(s.description)}</p>` : ''}${
            !s.placeholder
              ? `<button type="button" class="atp-popup-nearby" style="display:block;margin-top:8px;min-height:36px;font-weight:600;color:var(--accent)">+ ${esc(t('nearby.action'))}</button>`
              : ''
          }${
            showPills ? `<button type="button" class="atp-popup-link" style="display:block;min-height:36px;font-weight:600;color:var(--accent)">${esc(t('map.showInList'))}</button>` : ''
          }</div>`,
        )
        .on('click', () => setSelectedStopId(s.id))
        .on('popupopen', (e) => {
          const el = e.popup.getElement();
          el?.querySelector('.atp-popup-nearby')?.addEventListener('click', () => {
            m.closePopup();
            app.setNearbyFor({ dayIndex: Math.min(dayIndex, trip.days.length - 1), stopId: s.id });
          });
          // Carte plein écran (mobile) : retour à l'étape dans l'itinéraire.
          el
            ?.querySelector('.atp-popup-link')
            ?.addEventListener('click', () => {
              setSelectedStopId(s.id);
              setTab('itinerary');
            });
        })
        .addTo(g);
      if (selected) marker.openPopup();
      latlngs.push([s.lat, s.lng]);
    });
    bounds.current = latlngs.length ? L.latLngBounds(latlngs) : null;
  }, [trip, day, selectedStopId, setSelectedStopId, showPills, setTab, t]);

  // Position de l'utilisateur (mode « Aujourd'hui ») : point bleu avec halo de précision.
  const userLayer = useRef<L.LayerGroup | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    userLayer.current ??= L.layerGroup().addTo(m);
    userLayer.current.clearLayers();
    const p = app.userPos;
    if (!p) return;
    L.circle([p.lat, p.lng], { radius: Math.min(p.accuracy, 300), color: 'var(--route)', weight: 1, fillOpacity: 0.12 }).addTo(userLayer.current);
    L.circleMarker([p.lat, p.lng], { radius: 7, color: '#fff', weight: 3, fillColor: 'var(--route)', fillOpacity: 1 })
      .bindTooltip(t('map.you'))
      .addTo(userLayer.current);
  }, [app.userPos, t]);

  // Étape choisie dans la liste : la carte la montre si elle est hors champ.
  useEffect(() => {
    const m = map.current;
    const st = day?.stops.find((x) => x.id === selectedStopId);
    if (!m || !st || m.getSize().x === 0) return;
    if (!m.getBounds().pad(-0.1).contains([st.lat, st.lng])) m.panTo([st.lat, st.lng]);
  }, [selectedStopId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Recentre quand on change de jour ou de voyage.
  useEffect(() => {
    const id = setTimeout(fit, 60);
    return () => clearTimeout(id);
  }, [trip?.id, day?.id, day?.geometry?.length]);

  return (
    <div className="relative h-full w-full">
      <div ref={el} className="h-full w-full" role="region" aria-label={t('tab.map')} />
      {showPills && trip && trip.days.length > 1 && (
        <div className="pointer-events-none absolute top-0 right-0 left-0 z-[500] px-4 pt-[calc(env(safe-area-inset-top)+12px)]">
          <div className="pointer-events-auto">
            <DayPills trip={trip} index={dayIndex} onChange={app.setDayIndex} />
          </div>
        </div>
      )}
      {trip && (
        <div className="absolute right-[10px] bottom-[96px] z-[500] rounded-full shadow-lg">
          <IconButton label={t('map.fit')} onClick={fit} className="chrome">
            <IconLocate />
          </IconButton>
        </div>
      )}
      {!trip && (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 z-[500] flex justify-center">
          <p className="chrome rounded-full px-4 py-2 text-[0.9375rem] text-label-2">{t('map.empty')}</p>
        </div>
      )}
    </div>
  );
}

export default MapView;

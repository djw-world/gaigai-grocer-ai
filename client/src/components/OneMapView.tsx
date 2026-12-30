import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { RunPlanResponse } from '@sg-grocer/shared';

interface OneMapViewProps {
  plan: RunPlanResponse;
  selectedStopNumber: number | null;
  onSelectStop: (stopNumber: number) => void;
}

const TILE_PROVIDERS = [
  {
    name: 'onemap',
    url: 'https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png',
    options: {
      maxZoom: 19,
      minZoom: 11,
      detectRetina: true,
      attribution:
        '<a href="https://www.onemap.gov.sg" target="_blank" rel="noreferrer">OneMap Singapore</a>',
    },
  },
  {
    name: 'osm',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    options: {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    },
  },
] as const;

const SG_LANDMARKS: Array<{ name: string; lat: number; lng: number }> = [
  { name: 'Orchard', lat: 1.3048, lng: 103.8318 },
  { name: 'Somerset', lat: 1.3005, lng: 103.8390 },
  { name: 'Tiong Bahru', lat: 1.2862, lng: 103.8270 },
  { name: 'Bugis', lat: 1.3008, lng: 103.8559 },
  { name: 'Marina Bay', lat: 1.2834, lng: 103.8607 },
  { name: 'Paya Lebar', lat: 1.3180, lng: 103.8927 },
  { name: 'Bedok', lat: 1.3240, lng: 103.9300 },
  { name: 'Tampines', lat: 1.3533, lng: 103.9452 },
  { name: 'Clementi', lat: 1.3151, lng: 103.7652 },
  { name: 'Jurong East', lat: 1.3332, lng: 103.7422 },
  { name: 'Toa Payoh', lat: 1.3327, lng: 103.8474 },
  { name: 'Bishan', lat: 1.3508, lng: 103.8482 },
  { name: 'Serangoon', lat: 1.3506, lng: 103.8725 },
  { name: 'Ang Mo Kio', lat: 1.3700, lng: 103.8495 },
  { name: 'Woodlands', lat: 1.4369, lng: 103.7865 },
  { name: 'Punggol', lat: 1.4052, lng: 103.9023 },
  { name: 'HarbourFront', lat: 1.2654, lng: 103.8215 },
  { name: 'Novena', lat: 1.3204, lng: 103.8438 },
];

/**
 * Offline / restricted-WebView fallback grid layer so the map always renders a clean
 * cartographic grid with subtle Singapore district labels instead of an empty gray box
 * if all external tile CDNs are blocked.
 */
function createOfflineGridLayer(): L.GridLayer {
  const OfflineGrid = L.GridLayer.extend({
    createTile(coords: L.Coords) {
      const tile = document.createElement('canvas');
      const size = this.getTileSize();
      tile.width = size.x;
      tile.height = size.y;
      const ctx = tile.getContext('2d');
      if (!ctx) return tile;

      // Warm parchment map ground
      ctx.fillStyle = '#efeae0';
      ctx.fillRect(0, 0, size.x, size.y);

      // Subtle minor & major street-block grid
      ctx.strokeStyle = '#e3dccd';
      ctx.lineWidth = 1;
      for (let i = 0; i < size.x; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, size.y);
        ctx.stroke();
      }
      for (let j = 0; j < size.y; j += 32) {
        ctx.beginPath();
        ctx.moveTo(0, j);
        ctx.lineTo(size.x, j);
        ctx.stroke();
      }

      // Tile border accent
      ctx.strokeStyle = '#d7cfbe';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(0, 0, size.x, size.y);

      // Soft diagonal arterial hints
      ctx.strokeStyle = '#e6dfd0';
      ctx.lineWidth = 2;
      if ((coords.x + coords.y) % 2 === 0) {
        ctx.beginPath();
        ctx.moveTo(0, size.y * 0.35);
        ctx.lineTo(size.x, size.y * 0.72);
        ctx.stroke();
      }

      return tile;
    },
  });

  return new (OfflineGrid as unknown as { new (opts?: L.GridLayerOptions): L.GridLayer })({
    attribution: 'Offline SG Grid (external map tiles blocked)',
  });
}

export function OneMapView({
  plan,
  selectedStopNumber,
  onSelectStop,
}: OneMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const landmarkGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [plan.origin.lat, plan.origin.lng],
      zoom: 15,
      zoomControl: true,
      attributionControl: true,
    });

    const landmarkGroup = L.layerGroup();
    let activeTileLayer: L.Layer | null = null;
    let providerIdx = 0;
    let errorCount = 0;
    let loadCount = 0;
    let destroyed = false;

    let fallbackTimer: number | null = null;

    const mountProvider = (idx: number) => {
      if (destroyed) return;
      if (fallbackTimer !== null) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (activeTileLayer) {
        map.removeLayer(activeTileLayer);
        activeTileLayer = null;
      }

      if (idx >= TILE_PROVIDERS.length) {
        activeTileLayer = createOfflineGridLayer().addTo(map);
        // Add subtle district reference markers on offline grid
        SG_LANDMARKS.forEach((lm) => {
          const icon = L.divIcon({
            className: 'sg-offline-label',
            html: `<span>${lm.name}</span>`,
            iconSize: [90, 18],
            iconAnchor: [45, 9],
          });
          L.marker([lm.lat, lm.lng], { icon, interactive: false }).addTo(landmarkGroup);
        });
        landmarkGroup.addTo(map);
        return;
      }

      const provider = TILE_PROVIDERS[idx]!;
      errorCount = 0;
      loadCount = 0;
      const layer = L.tileLayer(provider.url, provider.options);

      layer.on('tileload', () => {
        loadCount += 1;
        if (fallbackTimer !== null) {
          window.clearTimeout(fallbackTimer);
          fallbackTimer = null;
        }
      });

      layer.on('tileerror', () => {
        errorCount += 1;
        // Switch provider once multiple tiles fail without any successful load
        if (loadCount === 0 && errorCount >= 2 && providerIdx === idx) {
          providerIdx = idx + 1;
          mountProvider(providerIdx);
        }
      });

      activeTileLayer = layer.addTo(map);

      // Guard against silently stalled tile requests in restricted WebViews
      fallbackTimer = window.setTimeout(() => {
        if (!destroyed && loadCount === 0 && providerIdx === idx) {
          providerIdx = idx + 1;
          mountProvider(providerIdx);
        }
      }, 4000);
    };

    mountProvider(0);
    const group = L.layerGroup().addTo(map);

    mapRef.current = map;
    layerGroupRef.current = group;
    landmarkGroupRef.current = landmarkGroup;

    // Ensure Leaflet recalculates layout once modal/flex animation finishes
    const rafId = window.requestAnimationFrame(() => map.invalidateSize());
    const timerId = window.setTimeout(() => map.invalidateSize(), 200);
    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(el);

    return () => {
      destroyed = true;
      if (fallbackTimer !== null) window.clearTimeout(fallbackTimer);
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      landmarkGroupRef.current = null;
    };
  }, [plan.origin.lat, plan.origin.lng]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [[plan.origin.lat, plan.origin.lng]];

    // Draw polylines for each leg
    plan.stops.forEach((stop, idx) => {
      const coords = stop.leg_from_previous.coordinates;
      if (coords.length >= 2) {
        const isSecondary = idx > 0;
        L.polyline(coords, {
          color: isSecondary ? '#C66232' : '#166547',
          weight: selectedStopNumber === stop.stop_number ? 5 : 4,
          opacity: 0.9,
          dashArray: plan.mode === 'walk' ? '6 6' : undefined,
        }).addTo(group);
        coords.forEach((c) => boundsPoints.push(c));
      }
    });

    const makePopupEl = (heading: string, subline: string): HTMLElement => {
      const wrap = document.createElement('div');
      const strong = document.createElement('strong');
      strong.textContent = heading;
      wrap.appendChild(strong);
      wrap.appendChild(document.createElement('br'));
      wrap.appendChild(document.createTextNode(subline));
      return wrap;
    };

    // Origin marker
    const originIcon = L.divIcon({
      className: '',
      html: '<div class="sg-pin-origin" title="Your Postal Code"></div>',
      iconSize: [20, 20],
      iconAnchor: [10, 10],
      popupAnchor: [0, -12],
    });
    L.marker([plan.origin.lat, plan.origin.lng], { icon: originIcon })
      .bindPopup(makePopupEl('Start', plan.origin.address), { maxWidth: 220 })
      .addTo(group);

    // Clickable store markers with popupAnchor lifted cleanly above the pin
    plan.stops.forEach((stop) => {
      const isSpecialty = stop.store.store_tag !== 'general_supermarket';
      const pinIcon = L.divIcon({
        className: '',
        html: `<div class="sg-pin ${isSpecialty ? 'sg-pin-specialty' : ''}">${Number(stop.stop_number)}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -16],
      });

      const marker = L.marker([stop.store.lat, stop.store.lng], { icon: pinIcon })
        .bindPopup(
          makePopupEl(
            `Stop ${stop.stop_number}: ${stop.store.branch_name}`,
            `${stop.items.length} pack item(s)`
          ),
          { maxWidth: 220, autoPanPaddingTopLeft: [16, 48] }
        )
        .on('click', () => onSelectStop(stop.stop_number))
        .addTo(group);

      if (selectedStopNumber === stop.stop_number) {
        marker.openPopup();
      }
      boundsPoints.push([stop.store.lat, stop.store.lng]);
    });

    map.invalidateSize();
    if (boundsPoints.length >= 2) {
      map.fitBounds(L.latLngBounds(boundsPoints), {
        paddingTopLeft: [32, 74],
        paddingBottomRight: [32, 28],
        maxZoom: 16,
      });
    } else {
      map.setView([plan.origin.lat, plan.origin.lng], 15);
    }
  }, [plan, selectedStopNumber, onSelectStop]);

  return (
    <div className="map-frame" aria-label="Interactive OneMap Singapore grocery route map">
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
    </div>
  );
}

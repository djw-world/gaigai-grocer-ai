import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { RunPlanResponse } from '@sg-grocer/shared';

interface OneMapViewProps {
  plan: RunPlanResponse;
  selectedStopNumber: number | null;
  onSelectStop: (stopNumber: number) => void;
}

const ONEMAP_TILE_URL = 'https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png';
const OSM_FALLBACK_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

export function OneMapView({
  plan,
  selectedStopNumber,
  onSelectStop,
}: OneMapViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [plan.origin.lat, plan.origin.lng],
      zoom: 14,
      zoomControl: true,
      attributionControl: true,
    });

    let switchedToFallback = false;
    const onemapTiles = L.tileLayer(ONEMAP_TILE_URL, {
      maxZoom: 19,
      minZoom: 11,
      attribution:
        '<a href="https://www.onemap.gov.sg" target="_blank" rel="noreferrer">OneMap Singapore</a>',
    });

    onemapTiles.on('tileerror', () => {
      if (switchedToFallback) return;
      switchedToFallback = true;
      map.removeLayer(onemapTiles);
      L.tileLayer(OSM_FALLBACK_TILE_URL, {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors',
      }).addTo(map);
    });

    onemapTiles.addTo(map);
    const group = L.layerGroup().addTo(map);

    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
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
          opacity: 0.88,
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
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });
    L.marker([plan.origin.lat, plan.origin.lng], { icon: originIcon })
      .bindPopup(makePopupEl('Start', plan.origin.address))
      .addTo(group);

    // Clickable store markers
    plan.stops.forEach((stop) => {
      const isSpecialty = stop.store.store_tag !== 'general_supermarket';
      const pinIcon = L.divIcon({
        className: '',
        html: `<div class="sg-pin ${isSpecialty ? 'sg-pin-specialty' : ''}">${Number(stop.stop_number)}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker([stop.store.lat, stop.store.lng], { icon: pinIcon })
        .bindPopup(
          makePopupEl(
            `Stop ${stop.stop_number}: ${stop.store.branch_name}`,
            `${stop.items.length} pack item(s)`
          )
        )
        .on('click', () => onSelectStop(stop.stop_number))
        .addTo(group);

      if (selectedStopNumber === stop.stop_number) {
        marker.openPopup();
      }
      boundsPoints.push([stop.store.lat, stop.store.lng]);
    });

    if (boundsPoints.length >= 2) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [32, 32], maxZoom: 16 });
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

import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { ErosionZone, SeverityLevel } from '../types/nodi';

interface BangladeshErosionMapProps {
  zones: ErosionZone[];
  selectedZoneId: string;
  onSelectZone: (zone: ErosionZone) => void;
}

const SEVERITY_COLOR: Record<SeverityLevel, string> = {
  critical: '#c23b2b',
  high: '#d97706',
  moderate: '#0e5a6d',
  monitored: '#475569',
};

export function BangladeshErosionMap({
  zones,
  selectedZoneId,
  onSelectZone,
}: BangladeshErosionMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [24.45, 89.85],
      zoom: 7,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 16,
      minZoom: 6,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    zones.forEach((zone) => {
      const isSelected = zone.id === selectedZoneId;
      const color = SEVERITY_COLOR[zone.severity] || '#0e5a6d';
      const radius = Math.min(26, Math.max(9, Math.round(Math.sqrt(zone.hectaresAtRisk) * 1.15)));

      const marker = L.circleMarker([zone.latitude, zone.longitude], {
        radius: isSelected ? radius + 3 : radius,
        color: isSelected ? '#111b1e' : color,
        weight: isSelected ? 2.5 : 1.5,
        fillColor: color,
        fillOpacity: isSelected ? 0.85 : 0.62,
      });

      const tooltipEl = document.createElement('div');
      tooltipEl.style.fontFamily = "'Plus Jakarta Sans', sans-serif";
      tooltipEl.style.fontSize = '12px';

      const titleEl = document.createElement('strong');
      titleEl.textContent = `${zone.district} · ${zone.riverName}`;
      tooltipEl.appendChild(titleEl);
      tooltipEl.appendChild(document.createElement('br'));

      tooltipEl.appendChild(document.createTextNode(zone.name));
      tooltipEl.appendChild(document.createElement('br'));

      const scoreEl = document.createElement('span');
      scoreEl.style.color = color;
      scoreEl.style.fontWeight = '600';
      scoreEl.textContent = `Risk ${zone.hybridScore}/100 (${zone.severity.toUpperCase()})`;
      tooltipEl.appendChild(scoreEl);
      tooltipEl.appendChild(document.createTextNode(` · ${zone.hectaresAtRisk} ha`));

      marker.bindTooltip(tooltipEl, { direction: 'top', offset: [0, -6] });

      marker.on('click', () => {
        onSelectZone(zone);
      });

      marker.addTo(group);
    });
  }, [zones, selectedZoneId, onSelectZone]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const selected = zones.find((z) => z.id === selectedZoneId);
    if (selected) {
      map.panTo([selected.latitude, selected.longitude], { animate: true, duration: 0.45 });
    }
  }, [selectedZoneId, zones]);

  return (
    <div className="relative w-full h-[300px] sm:h-[420px] lg:h-[520px] rounded-xl overflow-hidden border border-stone-200 bg-stone-100">
      <div ref={containerRef} className="w-full h-full" />
      <div className="absolute bottom-2.5 left-2.5 right-2.5 sm:right-auto z-[400] bg-white/95 backdrop-blur-sm border border-stone-200 rounded-lg px-2.5 sm:px-3 py-1.5 sm:py-2 text-[11px] sm:text-xs text-stone-700 flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1">
        <span className="font-medium text-stone-900">Severity:</span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-[#c23b2b]" />
          Critical (&ge;80)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-[#d97706]" />
          High (65–79)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-[#0e5a6d]" />
          Moderate (40–64)
        </span>
      </div>
    </div>
  );
}

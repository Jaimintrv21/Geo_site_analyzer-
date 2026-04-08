import { useEffect, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { api } from '../utils/api.js';

// Fix Leaflet default icon path
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png',
  iconUrl:       'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png',
  shadowUrl:     'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
});

// Custom icons
const makeIcon = (color, emoji) => L.divIcon({
  className: '',
  html: `<div style="
    width:32px;height:32px;border-radius:50% 50% 50% 0;
    background:${color};border:2px solid white;
    transform:rotate(-45deg);
    box-shadow:0 2px 10px rgba(0,0,0,0.4);
    display:flex;align-items:center;justify-content:center;
  "><span style="transform:rotate(45deg);font-size:14px;line-height:1;display:block;text-align:center;margin-top:2px">${emoji}</span></div>`,
  iconSize:   [32, 32],
  iconAnchor: [16, 32],
  popupAnchor:[0, -34],
});

const ORIGIN_ICON     = makeIcon('#3b82f6', '📍');
const COMPETITOR_ICON = makeIcon('#f59e0b', '🏪');
const LANDMARK_ICON   = (color) => makeIcon(color || '#6366f1', '📌');

// Isochrone colors (10, 20, 30 min)
const ISO_COLORS = ['#ef4444', '#f59e0b', '#10b981'];

// Road styling to match the Folium HTML output (UI.py: ROAD_COLORS + weight rules)
const ROAD_STYLE = {
  motorway:        { color: '#e92b2b', weight: 4.0 },
  trunk:           { color: '#f97c2b', weight: 4.0 },
  primary:         { color: '#fcd34d', weight: 4.0 },
  secondary:       { color: '#86efac', weight: 2.5 },
  tertiary:        { color: '#93c5fd', weight: 2.5 },
  residential:     { color: '#c4b5fd', weight: 1.5 },
  living_street:   { color: '#d1d5db', weight: 1.5 },
  unclassified:    { color: '#9ca3af', weight: 1.5 },
  trunk_link:      { color: '#fdba74', weight: 2.0 },
  primary_link:    { color: '#fde68a', weight: 2.0 },
  secondary_link:  { color: '#bbf7d0', weight: 2.0 },
  tertiary_link:   { color: '#bfdbfe', weight: 2.0 },
};

function normalizeHighway(hw) {
  if (!hw) return 'unclassified';
  const s = String(hw).trim();
  // common encodings: "primary;secondary", "['primary', 'secondary']"
  const cleaned = s
    .replace(/^\[|\]$/g, '')
    .replace(/['"]/g, '')
    .split(/[;,]/)[0]
    .trim();
  return cleaned || 'unclassified';
}

function bboxFromRadius(lat, lon, radiusM) {
  const dLat = radiusM / 111320;
  const dLon = radiusM / (111320 * Math.cos((lat * Math.PI) / 180));
  return {
    south: lat - dLat,
    west: lon - dLon,
    north: lat + dLat,
    east: lon + dLon,
  };
}

async function fetchRoadsGeoJsonFromOverpass(lat, lon, radiusM) {
  const bb = bboxFromRadius(lat, lon, radiusM);
  const query = `[out:json][timeout:25];
(
  way["highway"](${bb.south},${bb.west},${bb.north},${bb.east});
);
out geom;`;

  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: query,
  });
  if (!res.ok) throw new Error(`Overpass error: ${res.status}`);
  const data = await res.json();
  const ways = Array.isArray(data?.elements) ? data.elements : [];

  const features = ways
    .filter((el) => el.type === 'way' && Array.isArray(el.geom) && el.geom.length > 1)
    .slice(0, 12000)
    .map((el) => ({
      type: 'Feature',
      geometry: {
        type: 'LineString',
        coordinates: el.geom.map((p) => [p.lon, p.lat]),
      },
      properties: {
        highway: normalizeHighway(el.tags?.highway || 'unclassified'),
        name: el.tags?.name || null,
      },
    }));

  return { type: 'FeatureCollection', features };
}

async function geocodeWithNominatim(query) {
  const url = new URL('https://nominatim.openstreetmap.org/search');
  url.searchParams.set('q', query);
  url.searchParams.set('format', 'json');
  url.searchParams.set('limit', '12');
  url.searchParams.set('addressdetails', '1');
  url.searchParams.set('dedupe', '1');
  const res = await fetch(url.toString(), {
    headers: { 'Accept-Language': 'en' },
  });
  if (!res.ok) throw new Error(`Geocode error: ${res.status}`);
  const arr = await res.json();
  return (arr || []).map((r) => ({
    lat: Number(r.lat),
    lon: Number(r.lon),
    display_name: r.display_name || '',
    source: 'nominatim',
  }));
}

// Landmark colors
const LM_COLORS = {
  '🚌 Bus Stand': '#60a5fa', '🚌 Bus Stop': '#93c5fd',
  '🏥 Hospital': '#f87171',  '🏫 School': '#fb923c',
  '🎓 College': '#fb923c',   '⛽ Fuel Station': '#4ade80',
  '👮 Police Station': '#818cf8', '🏦 Bank': '#c084fc',
  '💊 Pharmacy': '#f9a8d4',  '🛒 Market': '#4ade80',
  '🛒 Supermarket': '#4ade80', '🏬 Mall': '#a78bfa',
  '🚉 Railway Station': '#f87171',
};

export default function MapView({ location, radius, results, onLocationChange, locked = false }) {
  const mapRef      = useRef(null);
  const mapObj      = useRef(null);
  const layersRef   = useRef({});
  const markerRef   = useRef(null);
  const circleRef   = useRef(null);
  const onLocationChangeRef = useRef(onLocationChange);
  const initialCenterRef = useRef([location.lat, location.lon]);
  const lockedRef = useRef(locked);

  // Search state
  const [searchQuery, setSearchQuery]       = useState('');
  const [suggestions, setSuggestions]       = useState([]);
  const [searchLoading, setSearchLoading]   = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [hoverCoords, setHoverCoords]       = useState(null);
  const [fallbackRoadsGeoJson, setFallbackRoadsGeoJson] = useState(null);
  const searchTimer = useRef(null);

  // Avoid re-binding Leaflet handlers when props change
  useEffect(() => {
    onLocationChangeRef.current = onLocationChange;
  }, [onLocationChange]);

  useEffect(() => {
    lockedRef.current = locked;
  }, [locked]);

  // ── Init map ──────────────────────────────────────────────
  useEffect(() => {
    if (mapObj.current) return;

    const map = L.map(mapRef.current, {
      center:    initialCenterRef.current,
      zoom:      13,
      zoomControl: false,
    });

    // Panes to control z-ordering of overlays
    map.createPane('roadsPane');
    map.getPane('roadsPane').style.zIndex = 410; // above circle overlay (default ~400), below markers

    // Tile layers
    const osm = L.tileLayer(
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      { attribution: '© OpenStreetMap', maxZoom: 20 }
    ).addTo(map);

    const satellite = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      { attribution: '© Esri', maxZoom: 20 }
    );

    const dark = L.tileLayer(
      'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
      { attribution: '© OpenStreetMap © CARTO', maxZoom: 20 }
    );

    L.control.layers({
      '☀️ Standard (Default)':  osm,
      '🛰 Satellite':       satellite,
      '🌑 Dark':             dark,
    }, {}, { position: 'bottomleft', collapsed: false }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    // Click to place marker
    map.on('click', (e) => {
      if (lockedRef.current) return;
      const { lat, lng } = e.latlng;
      onLocationChangeRef.current?.({ lat: +lat.toFixed(6), lon: +lng.toFixed(6) });
    });

    // Mousemove to show coords
    map.on('mousemove', (e) => {
      setHoverCoords({ lat: e.latlng.lat.toFixed(5), lon: e.latlng.lng.toFixed(5) });
    });

    mapObj.current = map;
  }, []); // intentionally init once

  // ── Update marker + circle when location/radius changes ──
  useEffect(() => {
    const map = mapObj.current;
    if (!map) return;

    // Remove old
    if (markerRef.current) markerRef.current.remove();
    if (circleRef.current) circleRef.current.remove();

    // Origin marker
    markerRef.current = L.marker([location.lat, location.lon], { icon: ORIGIN_ICON })
      .addTo(map)
      .bindPopup(`
        <div style="color:#f1f5f9">
          <b style="color:#60a5fa">📍 Selected Location</b><br/>
          Lat: <b>${location.lat}</b><br/>
          Lon: <b>${location.lon}</b><br/>
          Radius: <b>${radius} m</b>
        </div>
      `);

    // Radius circle
    circleRef.current = L.circle([location.lat, location.lon], {
      radius,
      color:       '#3b82f6',
      fillColor:   '#3b82f6',
      fillOpacity: 0.05,
      weight:      2,
      dashArray:   '6,4',
    }).addTo(map);

    map.setView([location.lat, location.lon], map.getZoom(), { animate: true });
  }, [location, radius]);

  // ── Render results layers ─────────────────────────────────
  useEffect(() => {
    const map = mapObj.current;
    if (!map) return;

    // Clear previous result layers
    Object.values(layersRef.current).forEach(l => l.remove());
    layersRef.current = {};

    if (!results) return;

    // Backend response shape:
    // { scoring, location, results: { roads, competitors, isochrones, ... }, errors, ... }
    const data = results?.results ?? results;
    const { roads, competitors, isochrones } = data;
    const effectiveRoadGeoJson = roads?.roads_geojson || fallbackRoadsGeoJson;

    // ── Roads overlay (polylines) ───────────────────────────
    if (effectiveRoadGeoJson?.type === 'FeatureCollection' && effectiveRoadGeoJson?.features?.length) {
      const roadGroup = L.layerGroup().addTo(map);
      const layer = L.geoJSON(effectiveRoadGeoJson, {
        pane: 'roadsPane',
        style: (feature) => {
          const hw = normalizeHighway(feature?.properties?.highway);
          const base = ROAD_STYLE[hw] || ROAD_STYLE.unclassified;
          return {
            color: base.color,
            weight: base.weight,
            opacity: 0.75,
          };
        },
        onEachFeature: (feature, l) => {
          const hw = normalizeHighway(feature?.properties?.highway) || 'road';
          const name = feature?.properties?.name;
          const label = name ? `${hw} — ${name}` : hw;
          l.bindTooltip(label);
          try { l.bringToFront(); } catch {}
        },
      });
      layer.addTo(roadGroup);
      layersRef.current['roads'] = roadGroup;
    }

    // ── Isochrones ────────────────────────────────────────
    if (isochrones?.isochrones?.length) {
      const isoGroup = L.layerGroup().addTo(map);
      isochrones.isochrones.forEach((iso, i) => {
        const color = ISO_COLORS[i] || '#6366f1';
        if (iso.geojson) {
          L.geoJSON(iso.geojson, {
            style: { color, fillColor: color, fillOpacity: 0.08, weight: 2 }
          }).addTo(isoGroup).bindTooltip(`${iso.minutes} min drive`);
        } else if (iso.radius_m) {
          L.circle([location.lat, location.lon], {
            radius: iso.radius_m,
            color, fillColor: color, fillOpacity: 0.07, weight: 2, dashArray: '4,4',
          }).addTo(isoGroup).bindTooltip(`~${iso.minutes} min drive (approx)`);
        }
      });
      layersRef.current['isochrones'] = isoGroup;
    }

    // ── Competitor markers ────────────────────────────────
    if (competitors?.competitors?.length) {
      const compGroup = L.layerGroup().addTo(map);
      const seen = new Set();
      competitors.competitors.forEach(c => {
        if (!c.lat || !c.lon) return;
        const key = `${c.lat.toFixed(4)},${c.lon.toFixed(4)}`;
        if (seen.has(key)) return;
        seen.add(key);

        const popup = `
          <div style="color:#f1f5f9;min-width:160px">
            <b style="color:#fbbf24">🏪 ${c.name}</b><br/>
            <span style="color:#94a3b8;font-size:11px">${c.category || ''}</span>
            ${c.address ? `<br/>📍 ${c.address}` : ''}
            ${c.phone   ? `<br/>📞 ${c.phone}`   : ''}
            ${c.hours   ? `<br/>🕐 ${c.hours}`   : ''}
            ${c.rating  ? `<br/>⭐ ${c.rating}/5` : ''}
            ${c.source  ? `<br/><span style="color:#64748b;font-size:10px">Source: ${c.source}</span>` : ''}
          </div>
        `;
        L.marker([c.lat, c.lon], { icon: COMPETITOR_ICON })
          .addTo(compGroup)
          .bindPopup(popup)
          .bindTooltip(`🏪 ${c.name}`);
      });
      layersRef.current['competitors'] = compGroup;
    }

    // ── Landmark markers ──────────────────────────────────
    if (roads?.landmarks?.length) {
      const lmGroup = L.layerGroup().addTo(map);
      const seen = new Set();
      roads.landmarks.forEach(lm => {
        if (!lm.lat || !lm.lon) return;
        const key = `${lm.lat.toFixed(4)},${lm.lon.toFixed(4)}`;
        if (seen.has(key)) return;
        seen.add(key);
        const color = LM_COLORS[lm.label] || '#6366f1';
        const d = lm.distance_m;
        const dStr = d < 1000 ? `${Math.round(d)} m` : `${(d/1000).toFixed(2)} km`;
        L.marker([lm.lat, lm.lon], { icon: LANDMARK_ICON(color) })
          .addTo(lmGroup)
          .bindPopup(`
            <div style="color:#f1f5f9">
              <b>${lm.label}</b><br/>
              ${lm.name}<br/>
              Distance: <b>${dStr}</b> (${lm.note})
            </div>
          `)
          .bindTooltip(`${lm.label} — ${lm.name}`);
      });
      layersRef.current['landmarks'] = lmGroup;
    }

    // ── Hotspots ring ─────────────────────────────────────
    if (competitors?.spatial?.hotspots?.length) {
      const hotGroup = L.layerGroup().addTo(map);
      competitors.spatial.hotspots.forEach(hs => {
        L.circle([hs.lat, hs.lon], {
          radius: 300,
          color: '#ef4444', fillColor: '#ef4444', fillOpacity: 0.12, weight: 1.5,
        }).addTo(hotGroup).bindTooltip(`🔥 Competition hotspot (${hs.count} nearby)`);
      });
      competitors.spatial.coldspots.forEach(cs => {
        L.circle([cs.lat, cs.lon], {
          radius: 300,
          color: '#10b981', fillColor: '#10b981', fillOpacity: 0.12, weight: 1.5,
        }).addTo(hotGroup).bindTooltip(`✅ Low competition zone`);
      });
      layersRef.current['hotspots'] = hotGroup;
    }

  }, [results, location, fallbackRoadsGeoJson]);

  // If backend didn't provide road geometry, fetch roads directly from Overpass
  useEffect(() => {
    const data = results?.results ?? results;
    const hasBackendRoads = !!data?.roads?.roads_geojson?.features?.length;
    if (!results || hasBackendRoads) {
      setFallbackRoadsGeoJson(null);
      return;
    }

    let cancelled = false;
    fetchRoadsGeoJsonFromOverpass(location.lat, location.lon, radius)
      .then((geojson) => {
        if (!cancelled) setFallbackRoadsGeoJson(geojson);
      })
      .catch(() => {
        if (!cancelled) setFallbackRoadsGeoJson(null);
      });
    return () => { cancelled = true; };
  }, [results, location.lat, location.lon, radius]);

  // ── Search handler ─────────────────────────────────────
  const handleSearchInput = useCallback((val) => {
    setSearchQuery(val);
    clearTimeout(searchTimer.current);
    if (val.trim().length < 3) {
      setSuggestions([]);
      setShowSuggestions(false);
      setSearchLoading(false);
      return;
    }
    setSearchLoading(true);
    searchTimer.current = setTimeout(async () => {
      try {
        const res = await api.geocode(val.trim());
        setSuggestions(res.data.results || []);
        setShowSuggestions(true);
      } catch {
        try {
          const fallback = await geocodeWithNominatim(val.trim());
          setSuggestions(fallback);
          setShowSuggestions(true);
        } catch {
          setSuggestions([]);
        }
      } finally {
        setSearchLoading(false);
      }
    }, 500);
  }, []);

  const handleSuggestionClick = useCallback((r) => {
    onLocationChange({ lat: +r.lat, lon: +r.lon });
    setSearchQuery(r.display_name.slice(0, 60));
    setSuggestions([]);
    setShowSuggestions(false);
    mapObj.current?.setView([r.lat, r.lon], 14, { animate: true });
  }, [onLocationChange]);

  return (
    <>
      {/* Map Search Bar */}
      <div className="map-search-bar">
        <div className="map-search-input-wrap">
          <span style={{ fontSize: 16 }}>🔍</span>
          <input
            className="map-search-input"
            placeholder="Search location — city, address, landmark…"
            value={searchQuery}
            onChange={e => handleSearchInput(e.target.value)}
            onFocus={() => suggestions.length && setShowSuggestions(true)}
            onBlur={() => setTimeout(() => setShowSuggestions(false), 200)}
          />
          {searchLoading && (
            <div style={{ width: 16, height: 16, border: '2px solid #3b82f6',
              borderTopColor: 'transparent', borderRadius: '50%',
              animation: 'spin 0.8s linear infinite' }} />
          )}
          {searchQuery && (
            <button
              onClick={() => { setSearchQuery(''); setSuggestions([]); }}
              style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontSize: 16 }}
            >×</button>
          )}
        </div>

        {showSuggestions && suggestions.length > 0 && (
          <div className="map-search-suggestions">
            {suggestions.map((r, i) => (
              <div
                key={i}
                className="map-search-suggestion"
                onMouseDown={() => handleSuggestionClick(r)}
              >
                <span>📍</span>
                <div>
                  <div>{r.display_name.slice(0, 70)}</div>
                  <div style={{ fontSize: '10px', color: '#64748b' }}>
                    {r.lat.toFixed(5)}, {r.lon.toFixed(5)}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Leaflet Map */}
      <div ref={mapRef} className="map-container" />

      {/* Coordinate Display */}
      {hoverCoords && (
        <div className="map-coord-display">
          📍 {hoverCoords.lat}, {hoverCoords.lon}
          {' · '}
          <span style={{ color: '#60a5fa' }}>Click to place marker</span>
        </div>
      )}

      {/* Isochrone Legend */}
      {results?.isochrones?.isochrones?.length > 0 && (
        <div style={{
          position: 'absolute', bottom: 40, left: 12,
          background: 'rgba(10,15,30,0.9)', border: '1px solid #2d3f5a',
          borderRadius: 8, padding: '8px 12px', zIndex: 500, backdropFilter: 'blur(8px)',
        }}>
          <div style={{ fontSize: 10, color: '#64748b', marginBottom: 4, fontWeight: 600 }}>
            DRIVE-TIME ISOCHRONES
          </div>
          <div className="isochrone-legend">
            {results.isochrones.isochrones.map((iso, i) => (
              <div key={i} className="iso-item">
                <div className="iso-dot" style={{ background: ISO_COLORS[i] }} />
                {iso.minutes} min
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Road overlay legend */}
      {(() => {
        const data = results?.results ?? results;
        const cnt = data?.roads?.roads_geojson_feature_count;
        return cnt ? (
          <div style={{
            position: 'absolute', bottom: 12, right: 12,
            background: 'rgba(255,255,255,0.92)', border: '1px solid var(--border)',
            borderRadius: 10, padding: '8px 10px', zIndex: 500, backdropFilter: 'blur(8px)',
            boxShadow: '0 10px 30px rgba(15,23,42,0.12)',
            color: 'var(--text-secondary)', fontSize: 11,
          }}>
            Roads overlay: <b style={{ color: 'var(--text-primary)' }}>{cnt.toLocaleString()}</b> segments
          </div>
        ) : null;
      })()}
    </>
  );
}

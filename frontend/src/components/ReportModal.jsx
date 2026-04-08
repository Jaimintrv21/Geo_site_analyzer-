import { useRef } from 'react';
import { scoreColor, scoreLabel } from '../utils/api.js';

function printReport(el) {
  const win = window.open('', '_blank', 'width=800,height=900');
  win.document.write(`
    <html>
    <head>
      <title>Site Readiness Report</title>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap" rel="stylesheet"/>
      <style>
        body { font-family: 'Inter', sans-serif; margin: 0; padding: 28px; color: #0f172a; background: #ffffff; }
        * { box-sizing: border-box; }
        h1,h2,h3 { margin: 0; }
        .muted { color: #475569; }
        .hr { height: 1px; background: #e2e8f0; margin: 14px 0; }
        .pill { display:inline-flex; align-items:center; padding: 2px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; border: 1px solid #e2e8f0; color:#0f172a; background:#f8fafc; }
        table { width: 100%; border-collapse: collapse; }
        th, td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-size: 12px; }
        th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #64748b; }
        @media print { body { padding: 0; } }
      </style>
    </head>
    <body>${el.innerHTML}</body>
    </html>
  `);
  win.document.close();
  setTimeout(() => { win.focus(); win.print(); }, 600);
}

export default function ReportModal({ results, config, onClose }) {
  const contentRef = useRef(null);
  const { scoring, results: data, location, elapsed_s } = results;
  const sub    = scoring?.sub_scores || {};
  const roads  = data?.roads;
  const comp   = data?.competitors;
  const weather = data?.weather;
  const pop    = data?.population;
  const land   = data?.land_use;
  const flood  = data?.flood_risk;
  const iso    = data?.isochrones;

  const score = scoring?.composite_score ?? 0;
  const color = scoreColor(score);
  const now   = new Date().toLocaleString('en-IN', { dateStyle: 'long', timeStyle: 'short' });

  return (
    <div className="modal-overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-box">
        <div className="modal-header">
          <span className="modal-title">Site Readiness Report</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => printReport(contentRef.current)}
              style={{
                padding: '7px 16px', borderRadius: 8,
                background: 'rgba(16,185,129,0.1)', border: '1px solid #10b981',
                color: '#10b981', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                fontFamily: 'inherit',
              }}
            >
              🖨️ Print / Save PDF
            </button>
            <button className="btn-icon" onClick={onClose}>✕</button>
          </div>
        </div>

        <div className="modal-body">
          <div ref={contentRef} className="report-content">

            {/* ── Report Header ─────────────────── */}
            <div className="report-header-block" style={{ background: 'linear-gradient(135deg, #0f172a, #1e293b)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div className="report-title">GeoSpatial Site Readiness Report</div>
                  <div className="report-subtitle">
                    Generated: {now}<br/>
                    Location: {location?.lat?.toFixed(5)}, {location?.lon?.toFixed(5)} · Radius: {location?.radius} m
                  </div>
                  {config?.businessType && (
                    <div style={{ marginTop: 8, fontSize: 12, opacity: 0.8 }}>
                      Business Type: <b>{config.businessType}</b> · Source: {config.competitorSource}
                    </div>
                  )}
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="report-score-big" style={{ color }}>{Math.round(score)}</div>
                  <div style={{ fontSize: 13, opacity: 0.8 }}>/ 100</div>
                  <div style={{ fontSize: 14, fontWeight: 700, color, marginTop: 4 }}>
                    {scoreLabel(score)} Site
                  </div>
                </div>
              </div>
            </div>

            {/* ── Sub-Score Grid ─────────────────── */}
            <div className="report-grid" style={{ marginBottom: 16 }}>
              {[
                { icon: '🛣', k: 'roads',       label: 'Road Network' },
                { icon: '🏪', k: 'competitors', label: 'Competition' },
                { icon: '🌤', k: 'weather',     label: 'Weather / AQI' },
                { icon: '👥', k: 'population',  label: 'Population' },
              ].map(({ icon, k, label }) => (
                <div key={k} className="report-card" style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: 24, marginBottom: 4 }}>{icon}</div>
                  <div style={{ fontSize: 28, fontWeight: 800, color: scoreColor(sub[k]) }}>
                    {sub[k] ?? '—'}
                  </div>
                  <div style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase' }}>
                    {label}
                  </div>
                </div>
              ))}
            </div>

            {/* ── Score Weights Used ──────────────── */}
            {scoring?.weights_used && (
              <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 12, marginBottom: 14 }}>
                <div style={{ fontWeight: 700, marginBottom: 8, fontSize: 12 }}>⚖️ Score Weights Applied</div>
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                  {Object.entries(scoring.weights_used).map(([k, v]) => (
                    <div key={k} style={{ fontSize: 11 }}>
                      <b>{k}</b>: {Math.round(v * 100)}%
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── Road Network ───────────────────── */}
            {roads && (
              <div className="report-card" style={{ marginBottom: 12 }}>
                <div className="report-card-title">🛣 Road Network Analysis</div>
                <div className="report-grid" style={{ marginBottom: 0 }}>
                  <div><b>Total Length:</b> {roads.road_score_km} km</div>
                  <div><b>Rating:</b> {roads.rating}</div>
                  <div><b>Segments:</b> {roads.total_segments?.toLocaleString()}</div>
                  <div><b>Intersections:</b> {roads.intersections?.toLocaleString()}</div>
                  <div><b>Dead Ends:</b> {roads.dead_ends?.toLocaleString()}</div>
                  <div><b>Nodes:</b> {roads.total_nodes?.toLocaleString()}</div>
                </div>
                {roads.named_roads?.length > 0 && (
                  <div style={{ marginTop: 8 }}>
                    <b>Named Roads:</b> {roads.named_roads.slice(0, 10).join(', ')}
                    {roads.named_roads.length > 10 ? ` +${roads.named_roads.length - 10} more` : ''}
                  </div>
                )}
              </div>
            )}

            {/* ── Competitors ────────────────────── */}
            {comp && (
              <div className="report-card" style={{ marginBottom: 12 }}>
                <div className="report-card-title">
                  🏪 Competitor Analysis — {comp.business_type}
                  {comp.source && comp.source !== 'osm' && <span style={{ fontWeight: 400 }}> (via {comp.source})</span>}
                </div>
                <div className="report-grid" style={{ marginBottom: 0 }}>
                  <div><b>Total Found:</b> {comp.total_count}</div>
                  <div><b>Named:</b> {comp.named_count}</div>
                  <div><b>Level:</b> {comp.competition_level?.split(' — ')[0]}</div>
                  {comp.spatial?.hotspots?.length > 0 && (
                    <div><b>Hotspots:</b> {comp.spatial.hotspots.length} clusters</div>
                  )}
                </div>
                {comp.named_list?.length > 0 && (
                  <div style={{ marginTop: 8 }}>
                    <b>Named Competitors:</b>
                    <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>
                      {comp.named_list.slice(0, 10).map((n, i) => (
                        <li key={i} style={{ fontSize: 12 }}>{n}</li>
                      ))}
                      {comp.named_list.length > 10 && <li>+{comp.named_list.length - 10} more…</li>}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* ── Weather ────────────────────────── */}
            {weather && (
              <div className="report-card" style={{ marginBottom: 12 }}>
                <div className="report-card-title">🌤 Weather & Air Quality</div>
                <div className="report-grid" style={{ marginBottom: 0 }}>
                  <div><b>Period:</b> {weather.start_date} → {weather.end_date}</div>
                  <div><b>Avg Temp:</b> {weather.avg_temp ?? 'N/A'} °C</div>
                  <div><b>Max Temp:</b> {weather.max_temp ?? 'N/A'} °C</div>
                  <div><b>Min Temp:</b> {weather.min_temp ?? 'N/A'} °C</div>
                  <div><b>Total Rain:</b> {weather.total_rain ?? 'N/A'} mm</div>
                  <div><b>US AQI:</b> {weather.avg_us_aqi ?? 'N/A'} ({weather.aqi_label ?? 'N/A'})</div>
                </div>
              </div>
            )}

            {/* ── Population ─────────────────────── */}
            {pop && (
              <div className="report-card" style={{ marginBottom: 12 }}>
                <div className="report-card-title">👥 Population Estimate</div>
                <div className="report-grid" style={{ marginBottom: 0 }}>
                  <div><b>Estimated:</b> {pop.population?.toLocaleString() ?? 'N/A'}</div>
                  <div><b>Level:</b> {pop.level}</div>
                  <div><b>Radius:</b> {pop.radius_m} m</div>
                  {pop.source && <div><b>Source:</b> {pop.source}</div>}
                </div>
              </div>
            )}

            {/* ── Land Use + Flood ───────────────── */}
            {(land || flood) && (
              <div className="report-grid" style={{ marginBottom: 12 }}>
                {land && (
                  <div className="report-card">
                    <div className="report-card-title">🗺 Land Use</div>
                    <div><b>Dominant:</b> {land.dominant_zone}</div>
                    <div><b>Commercial:</b> {land.commercial_friendly ? '✅ Yes' : '❌ No'}</div>
                  </div>
                )}
                {flood && (
                  <div className="report-card">
                    <div className="report-card-title">🌊 Flood & Elevation</div>
                    <div><b>Risk:</b> {flood.flood_risk}</div>
                    <div><b>Elevation:</b> {flood.elevation_m != null ? `${flood.elevation_m} m` : 'N/A'}</div>
                  </div>
                )}
              </div>
            )}

            {/* ── Isochrones ─────────────────────── */}
            {iso?.isochrones?.length > 0 && (
              <div className="report-card" style={{ marginBottom: 12 }}>
                <div className="report-card-title">🚗 Drive-Time Catchment</div>
                <div className="report-grid" style={{ marginBottom: 0 }}>
                  {iso.isochrones.map((i, idx) => (
                    <div key={idx}>
                      <b>{i.minutes} min drive:</b> {i.area_km2 ?? '~'} km²
                      {i.approximation ? ' (approx)' : ''}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ── Landmarks ──────────────────────── */}
            {roads?.landmarks?.length > 0 && (
              <div className="report-card" style={{ marginBottom: 12 }}>
                <div className="report-card-title">📌 Nearby Landmarks ({roads.landmarks.length})</div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                      <th style={{ textAlign:'left', padding: '4px 6px' }}>Type</th>
                      <th style={{ textAlign:'left', padding: '4px 6px' }}>Name</th>
                      <th style={{ textAlign:'right', padding: '4px 6px' }}>Distance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roads.landmarks.map((lm, i) => {
                      const d = lm.distance_m;
                      const dStr = d < 1000 ? `${Math.round(d)} m` : `${(d/1000).toFixed(2)} km`;
                      return (
                        <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '3px 6px', color: '#64748b' }}>{lm.label}</td>
                          <td style={{ padding: '3px 6px' }}>{lm.name}</td>
                          <td style={{ padding: '3px 6px', textAlign: 'right', fontWeight: 600 }}>{dStr}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* ── Footer ─────────────────────────── */}
            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 12, fontSize: 10, color: '#94a3b8', textAlign: 'center' }}>
              GeoSpatial Site Readiness Analyzer · Data: OpenStreetMap, Open-Meteo, WorldPop, OSM Overpass
              · Analysis time: {elapsed_s}s
            </div>
          </div>
        </div>

        <div className="modal-footer">
          <button
            onClick={onClose}
            style={{
              padding: '8px 18px', borderRadius: 8,
              background: 'transparent', border: '1px solid var(--border)',
              color: 'var(--text-secondary)', fontSize: 12, cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            Close
          </button>
          <button
            onClick={() => printReport(contentRef.current)}
            style={{
              padding: '8px 18px', borderRadius: 8,
              background: 'linear-gradient(135deg, #3b82f6, #8b5cf6)',
              border: 'none', color: 'white', fontSize: 12, fontWeight: 700,
              cursor: 'pointer', fontFamily: 'inherit',
            }}
          >
            🖨️ Print / Save PDF
          </button>
        </div>
      </div>
    </div>
  );
}

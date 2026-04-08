import { scoreColor, scoreLabel } from '../utils/api.js';

// Animated SVG arc gauge
function ScoreGauge({ score }) {
  const r = 52;
  const cx = 70;
  const cy = 70;
  const circumference = Math.PI * r;          // half circle
  const safeScore = score ?? 0;
  const offset = circumference * (1 - safeScore / 100);
  const color = scoreColor(safeScore);

  return (
    <div className="score-gauge-wrap">
      <svg width={140} height={85} className="score-gauge-svg">
        {/* Background arc */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="#1e293b"
          strokeWidth={10}
          strokeLinecap="round"
        />
        {/* Foreground arc */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke={color}
          strokeWidth={10}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 1s ease, stroke 0.5s ease', filter: `drop-shadow(0 0 6px ${color}80)` }}
        />
        {/* Score number */}
        <text x={cx} y={cy - 8} className="score-number" style={{ fill: color }}>
          {Math.round(safeScore)}
        </text>
        <text x={cx} y={cy + 10} className="score-label-text">out of 100</text>
      </svg>
      <div
        className="score-badge"
        style={{
          background: `${color}18`,
          border: `1px solid ${color}50`,
          color,
        }}
      >
        {scoreLabel(safeScore)} Site
      </div>
    </div>
  );
}

// Sub-score chip
function SubScoreCard({ icon, label, score }) {
  const color = scoreColor(score);
  return (
    <div className="sub-score-card">
      <div className="sub-score-icon">{icon}</div>
      <div className="sub-score-value" style={{ color }}>{score ?? '—'}</div>
      <div className="sub-score-name">{label}</div>
    </div>
  );
}

// Generic data row
function DataRow({ k, v }) {
  return (
    <div className="data-row">
      <span className="data-key">{k}</span>
      <span className="data-val">{v}</span>
    </div>
  );
}

// Section card
function DataCard({ icon, title, badge, badgeClass, children }) {
  return (
    <div className="data-card">
      <div className="data-card-header">
        <span style={{ fontSize: 15 }}>{icon}</span>
        <span className="data-card-title">{title}</span>
        {badge && <span className={`data-card-badge ${badgeClass}`}>{badge}</span>}
      </div>
      {children}
    </div>
  );
}

export default function ResultsPanel({ results, onGenerateReport, onClose }) {
  const { scoring, results: data, location, elapsed_s } = results;
  const sub = scoring?.sub_scores || {};
  const roads = data?.roads;
  const comp  = data?.competitors;
  const weather = data?.weather;
  const pop   = data?.population;
  const land  = data?.land_use;
  const flood = data?.flood_risk;
  const iso   = data?.isochrones;

  return (
    <div className="results-panel">
      {/* Header */}
      <div className="results-panel-header">
        <div>
          <div className="results-panel-title">📊 Site Readiness Report</div>
          <div style={{ fontSize: 10, color: '#64748b', marginTop: 2 }}>
            {location?.lat?.toFixed(5)}, {location?.lon?.toFixed(5)} · {elapsed_s}s
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn-icon" onClick={onGenerateReport} title="Generate Report">📄</button>
          <button className="btn-icon" onClick={onClose} title="Close">✕</button>
        </div>
      </div>

      <div className="results-panel-body">

        {/* ── Score Gauge ───────────────────────── */}
        <ScoreGauge score={scoring?.composite_score} />

        {/* ── Sub Scores ────────────────────────── */}
        <div className="sub-score-grid">
          <SubScoreCard icon="🛣" label="Roads"      score={sub.roads} />
          <SubScoreCard icon="🏪" label="Competition" score={sub.competitors} />
          <SubScoreCard icon="🌤" label="Weather"     score={sub.weather} />
          <SubScoreCard icon="👥" label="Population"  score={sub.population} />
        </div>

        {/* ── Road Network ──────────────────────── */}
        {roads && (
          <DataCard icon="🛣" title="Road Network" badge={roads.rating?.split(' ')[0]} badgeClass="chip chip-blue">
            <DataRow k="Total Length" v={`${roads.road_score_km} km`} />
            <DataRow k="Segments"     v={roads.total_segments?.toLocaleString()} />
            <DataRow k="Intersections" v={roads.intersections?.toLocaleString()} />
            <DataRow k="Dead Ends"    v={roads.dead_ends?.toLocaleString()} />
            {roads.named_roads?.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <div style={{ fontSize: 10.5, color: '#64748b', marginBottom: 4 }}>
                  Named Roads ({roads.named_roads.length})
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                  {roads.named_roads.slice(0, 8).map(r => (
                    <span key={r} className="chip chip-purple" style={{ fontSize: 9.5 }}>{r}</span>
                  ))}
                </div>
              </div>
            )}
          </DataCard>
        )}

        {/* ── Competitors ───────────────────────── */}
        {comp && (
          <DataCard icon="🏪" title={`Competitors — ${comp.business_type}`}
            badge={`${comp.total_count} found`} badgeClass="chip chip-yellow">
            <DataRow k="Named"    v={comp.named_count} />
            <DataRow k="Unnamed"  v={comp.unnamed_count} />
            <DataRow k="Level"    v={comp.competition_level?.split(' — ')[0]} />
            {comp.source && comp.source !== 'osm' && (
              <DataRow k="Source" v={`📡 ${comp.source}`} />
            )}
            {comp.spatial?.hotspots?.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <div style={{ fontSize: 10.5, color: '#64748b', marginBottom: 4 }}>Spatial Clusters</div>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  <span className="hotspot-badge hotspot-red">🔥 {comp.spatial.hotspots.length} hotspots</span>
                  {comp.spatial.coldspots?.length > 0 && (
                    <span className="hotspot-badge hotspot-green">✅ {comp.spatial.coldspots.length} cold zones</span>
                  )}
                </div>
              </div>
            )}
            {comp.competitors?.filter(c => c.name !== 'Unnamed').length > 0 && (
              <div style={{ marginTop: 10 }}>
                <div style={{ fontSize: 10.5, color: '#64748b', marginBottom: 6 }}>
                  Top Competitors
                </div>
                {comp.competitors.filter(c => c.name !== 'Unnamed').slice(0, 6).map((c, i) => (
                  <div key={i} className="competitor-item">
                    <div className="competitor-dot" />
                    <div>
                      <div className="competitor-name">{c.name}</div>
                      <div className="competitor-cat">{c.category}{c.rating ? ` · ⭐ ${c.rating}` : ''}</div>
                      {c.address && <div style={{ fontSize: 10, color: '#475569' }}>📍 {c.address}</div>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </DataCard>
        )}

        {/* ── Weather & AQI ─────────────────────── */}
        {weather && (
          <DataCard icon="🌤" title="Weather & AQI"
            badge={weather.aqi_label?.split(' ')[0]} badgeClass="chip chip-blue">
            <DataRow k="Period"       v={`${weather.start_date} → ${weather.end_date}`} />
            <DataRow k="Avg Temp"     v={`${weather.avg_temp ?? 'N/A'} °C`} />
            <DataRow k="Max / Min"    v={`${weather.max_temp ?? 'N/A'} / ${weather.min_temp ?? 'N/A'} °C`} />
            <DataRow k="Total Rain"   v={`${weather.total_rain ?? 'N/A'} mm`} />
            <DataRow k="US AQI (avg)" v={`${weather.avg_us_aqi ?? 'N/A'} — ${weather.aqi_label ?? 'N/A'}`} />
          </DataCard>
        )}

        {/* ── Population ────────────────────────── */}
        {pop && (
          <DataCard icon="👥" title="Population Estimate"
            badge={pop.level?.split(' ')[0]} badgeClass="chip chip-purple">
            <DataRow k="Estimated"  v={pop.population?.toLocaleString() ?? 'N/A'} />
            <DataRow k="Level"      v={pop.level} />
            <DataRow k="Radius"     v={`${pop.radius_m} m`} />
            {pop.source && pop.source !== 'worldpop_tif' && (
              <DataRow k="Source" v={`📡 ${pop.source}`} />
            )}
          </DataCard>
        )}

        {/* ── Land Use ──────────────────────────── */}
        {land && (
          <DataCard icon="🗺" title="Land Use / Zoning">
            <DataRow k="Dominant Zone" v={land.dominant_zone || 'unknown'} />
            <DataRow k="Commercial?"   v={land.commercial_friendly ? '✅ Yes' : '❌ No'} />
            {land.zones && Object.keys(land.zones).length > 0 && (
              <div style={{ marginTop: 6 }}>
                {Object.entries(land.zones).slice(0, 5).map(([k, v]) => (
                  <DataRow key={k} k={k} v={v} />
                ))}
              </div>
            )}
          </DataCard>
        )}

        {/* ── Flood Risk ────────────────────────── */}
        {flood && (
          <DataCard icon="🌊" title="Flood Risk & Elevation">
            <DataRow k="Risk Level"  v={flood.flood_risk} />
            <DataRow k="Elevation"   v={flood.elevation_m != null ? `${flood.elevation_m} m` : 'N/A'} />
          </DataCard>
        )}

        {/* ── Isochrones ────────────────────────── */}
        {iso?.isochrones?.length > 0 && (
          <DataCard icon="🚗" title="Drive-Time Catchment">
            {iso.isochrones.map((i, idx) => (
              <DataRow key={idx}
                k={`${i.minutes} min drive`}
                v={`${i.area_km2 ?? '~'} km²${i.approximation ? ' (approx)' : ''}`}
              />
            ))}
            <div style={{ fontSize: 10, color: '#64748b', marginTop: 4 }}>
              Source: {iso.source}
            </div>
          </DataCard>
        )}

        {/* ── Landmarks ─────────────────────────── */}
        {roads?.landmarks?.length > 0 && (
          <DataCard icon="📌" title={`Landmarks (${roads.landmarks.length} found)`}>
            {roads.landmarks.slice(0, 8).map((lm, i) => {
              const d = lm.distance_m;
              const dStr = d < 1000 ? `${Math.round(d)} m` : `${(d/1000).toFixed(2)} km`;
              return (
                <div key={i} className="data-row">
                  <span className="data-key" style={{ maxWidth: '55%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {lm.label} {lm.name}
                  </span>
                  <span className="data-val">{dStr}</span>
                </div>
              );
            })}
          </DataCard>
        )}

        {/* ── Generate Report Button ─────────────── */}
        <button className="btn-report" onClick={onGenerateReport}>
          📄 Generate Full Report
        </button>

      </div>
    </div>
  );
}

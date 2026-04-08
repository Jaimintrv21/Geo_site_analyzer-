import { useState, useEffect } from 'react';

const DEFAULT_WEIGHTS = { roads: 0.25, competitors: 0.25, weather: 0.20, population: 0.30 };
const TODAY = new Date();
const THIRTY_DAYS_AGO = new Date(TODAY - 30 * 86400000);
const fmt = (d) => d.toISOString().slice(0, 10);

export default function Sidebar({
  location, radius, onRadiusChange, onLocationChange,
  onAnalyze, onReset, onImportResults, hasResults, loading, businessTypes, apiStatus,
}) {
  const [lat, setLat]           = useState(location.lat);
  const [lon, setLon]           = useState(location.lon);
  const [runRoads, setRunRoads] = useState(true);
  const [runComp, setRunComp]   = useState(true);
  const [runWeather, setRunWeather] = useState(true);
  const [runPop, setRunPop]     = useState(true);
  const [businessType, setBusinessType] = useState('restaurant');
  const [startDate, setStartDate] = useState(fmt(THIRTY_DAYS_AGO));
  const [endDate, setEndDate]   = useState(fmt(new Date(TODAY - 86400000)));
  const [source, setSource]     = useState('osm');  // osm | google | foursquare
  const [weights, setWeights]   = useState(DEFAULT_WEIGHTS);
  const [showWeights, setShowWeights] = useState(false);
  const [showApiKeys, setShowApiKeys] = useState(false);

  // Sync lat/lon fields when map pin changes
  useEffect(() => {
    setLat(location.lat);
    setLon(location.lon);
  }, [location]);

  const handleLatLonBlur = () => {
    const parsedLat = parseFloat(lat);
    const parsedLon = parseFloat(lon);
    if (!isNaN(parsedLat) && !isNaN(parsedLon)) {
      onLocationChange({ lat: parsedLat, lon: parsedLon });
    }
  };

  const handleWeightChange = (key, val) => {
    setWeights(w => ({ ...w, [key]: parseFloat(val) }));
  };

  const weightTotal = Object.values(weights).reduce((a, b) => a + b, 0);
  const weightOk = Math.abs(weightTotal - 1.0) < 0.01;

  const handleAnalyze = () => {
    onAnalyze({
      lat: parseFloat(lat),
      lon: parseFloat(lon),
      radius,
      runRoads,
      runCompetitors: runComp,
      runWeather,
      runPopulation: runPop,
      businessType,
      startDate:  runWeather ? startDate : null,
      endDate:    runWeather ? endDate   : null,
      competitorSource: source,
      weightRoads:       weights.roads,
      weightCompetitors: weights.competitors,
      weightWeather:     weights.weather,
      weightPopulation:  weights.population,
    });
  };

  return (
    <div className="sidebar">
      {/* Header */}
      <div className="sidebar-header">
        <h1>GeoSpatial Site Analyzer</h1>
        <p>Location intelligence · Site readiness scoring</p>
      </div>

      <div className="sidebar-body">

        {/* ── Import Results ─────────────────────────── */}
        <div className="section">
          <div className="section-title">📁 Import Results JSON</div>
          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 8 }}>
            Upload a JSON file with the same structure as the backend response.
            {' '}
            <a
              href="/demo-analysis-result.json"
              target="_blank"
              rel="noreferrer"
              style={{ color: 'var(--accent)', textDecoration: 'none', fontWeight: 600 }}
            >
              Download demo file
            </a>
          </div>
          <input
            className="form-input"
            type="file"
            accept="application/json,.json"
            disabled={loading}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              const reader = new FileReader();
              reader.onload = () => {
                try {
                  const parsed = JSON.parse(String(reader.result || ''));
                  onImportResults?.(parsed);
                } catch {
                  // ignore parse errors (toast is handled in parent)
                } finally {
                  e.target.value = '';
                }
              };
              reader.readAsText(f);
            }}
          />
        </div>

        {/* ── Location ──────────────────────────────── */}
        <div className="section">
          <div className="section-title">📍 Location</div>

          <div style={{ marginBottom: 8 }}>
            <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6 }}>
              Click on the map or enter coordinates below
            </div>
            <div className="form-row">
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Latitude</label>
                <input
                  className="form-input"
                  type="number"
                  step="0.000001"
                  value={lat}
                  onChange={e => setLat(e.target.value)}
                  onBlur={handleLatLonBlur}
                  placeholder="28.6139"
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Longitude</label>
                <input
                  className="form-input"
                  type="number"
                  step="0.000001"
                  value={lon}
                  onChange={e => setLon(e.target.value)}
                  onBlur={handleLatLonBlur}
                  placeholder="77.2090"
                />
              </div>
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: 0 }}>
            <label className="form-label">Search Radius: <b style={{ color: '#60a5fa' }}>{radius} m</b></label>
            <input
              type="range"
              min={200} max={10000} step={100}
              value={radius}
              onChange={e => onRadiusChange(+e.target.value)}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#64748b' }}>
              <span>200 m</span><span>10 km</span>
            </div>
          </div>
        </div>

        {/* ── Modules ───────────────────────────────── */}
        <div className="section">
          <div className="section-title">⚙️ Analysis Modules</div>
          <div className="toggle-group">
            {[
              { key: 'roads',   label: '🛣 Road Network',     val: runRoads,   set: setRunRoads },
              { key: 'comp',    label: '🏪 Competitors',       val: runComp,    set: setRunComp },
              { key: 'weather', label: '🌤 Weather & AQI',    val: runWeather, set: setRunWeather },
              { key: 'pop',     label: '👥 Population',        val: runPop,     set: setRunPop },
            ].map(({ key, label, val, set }) => (
              <div
                key={key}
                className={`toggle-item ${val ? 'active' : ''}`}
                onClick={() => set(v => !v)}
              >
                <span className="toggle-label">{label}</span>
                <div className="toggle-switch" />
              </div>
            ))}
          </div>
        </div>

        {/* ── Competitor Config ─────────────────────── */}
        {runComp && (
          <div className="section">
            <div className="section-title">🏪 Competitor Config</div>

            <div className="form-group">
              <label className="form-label">Business Type</label>
              <select
                className="form-select"
                value={businessType}
                onChange={e => setBusinessType(e.target.value)}
              >
                {(businessTypes.length ? businessTypes : [
                  'restaurant','hardware','clothing','supermarket','pharmacy',
                  'hotel','bank','gym','school','hospital','petrol','salon',
                  'electronics','bakery','jewellery'
                ]).map(t => (
                  <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>
                ))}
              </select>
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label className="form-label">Data Source</label>
              <div className="source-selector">
                {['osm', 'google', 'foursquare'].map(s => (
                  <button
                    key={s}
                    className={`source-btn ${source === s ? 'active' : ''}`}
                    onClick={() => setSource(s)}
                  >
                    {s === 'osm' ? '🗺 OSM' : s === 'google' ? '🔍 Google' : '📍 Foursquare'}
                  </button>
                ))}
              </div>
              {source !== 'osm' && (
                <div style={{ marginTop: 6, fontSize: 10.5, color: '#f59e0b', display: 'flex', gap: 4, alignItems: 'flex-start' }}>
                  ⚠️ API key required — set in <b>api.py</b> or OSM will be used as fallback
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── Weather Config ────────────────────────── */}
        {runWeather && (
          <div className="section">
            <div className="section-title">🌤 Weather Date Range</div>
            <div className="form-row">
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Start Date</label>
                <input
                  className="form-input"
                  type="date"
                  value={startDate}
                  max={endDate}
                  onChange={e => setStartDate(e.target.value)}
                />
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">End Date</label>
                <input
                  className="form-input"
                  type="date"
                  value={endDate}
                  min={startDate}
                  max={fmt(new Date(TODAY - 86400000))}
                  onChange={e => setEndDate(e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        {/* Population uses the main Search Radius */}

        {/* ── Score Weights ─────────────────────────── */}
        <div className="section">
          <div
            className="section-title"
            style={{ cursor: 'pointer' }}
            onClick={() => setShowWeights(v => !v)}
          >
            ⚖️ Score Weights
            <span style={{ marginLeft: 'auto', fontSize: 10, color: '#64748b', textTransform: 'none', letterSpacing: 0 }}>
              {showWeights ? '▲ hide' : '▼ show'}
            </span>
          </div>

          {showWeights && (
            <>
              {[
                { k: 'roads',       label: '🛣 Roads',       color: '#3b82f6' },
                { k: 'competitors', label: '🏪 Competitors', color: '#f59e0b' },
                { k: 'weather',     label: '🌤 Weather',     color: '#06b6d4' },
                { k: 'population',  label: '👥 Population',  color: '#8b5cf6' },
              ].map(({ k, label, color }) => (
                <div key={k} className="weight-item">
                  <div className="weight-header">
                    <span className="weight-label">{label}</span>
                    <span className="weight-value">{Math.round(weights[k] * 100)}%</span>
                  </div>
                  <input
                    type="range" min={0.05} max={0.60} step={0.05}
                    value={weights[k]}
                    style={{ accentColor: color }}
                    onChange={e => handleWeightChange(k, e.target.value)}
                  />
                </div>
              ))}
              {!weightOk && (
                <div style={{ fontSize: 10.5, color: '#ef4444', marginTop: 4 }}>
                  ⚠️ Weights total {Math.round(weightTotal * 100)}% — should be 100%
                </div>
              )}
              <button
                onClick={() => setWeights(DEFAULT_WEIGHTS)}
                style={{
                  marginTop: 6, width: '100%', padding: '5px',
                  background: 'transparent', border: '1px solid #2d3f5a',
                  borderRadius: 6, color: '#64748b', fontSize: 11, cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                Reset to defaults
              </button>
            </>
          )}
        </div>

        {/* ── API Status ────────────────────────────── */}
        <div className="section">
          <div
            className="section-title"
            style={{ cursor: 'pointer' }}
            onClick={() => setShowApiKeys(v => !v)}
          >
            🔑 API Keys
            <span style={{ marginLeft: 'auto', fontSize: 10, color: '#64748b', textTransform: 'none', letterSpacing: 0 }}>
              {showApiKeys ? '▲ hide' : '▼ show'}
            </span>
          </div>

          {showApiKeys && apiStatus && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {Object.entries(apiStatus).map(([key, info]) => (
                <div
                  key={key}
                  style={{
                    padding: '8px 10px',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border)',
                    borderRadius: 8,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 2,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span className={`api-status-dot ${info.configured ? 'dot-green' : 'dot-red'}`} />
                    <span style={{ fontSize: 11, fontWeight: 600, color: '#e2e8f0' }}>
                      {key.replace(/_API_KEY|_TOKEN/g, '').replace(/_/g, ' ')}
                    </span>
                    <span className={`chip ${info.configured ? 'chip-green' : 'chip-red'}`} style={{ marginLeft: 'auto' }}>
                      {info.configured ? 'SET' : 'MISSING'}
                    </span>
                  </div>
                  <div style={{ fontSize: 10.5, color: '#64748b' }}>{info.used_for}</div>
                  {!info.configured && (
                    <a
                      href={info.get_at} target="_blank" rel="noreferrer"
                      style={{ fontSize: 10, color: '#60a5fa', textDecoration: 'none' }}
                    >
                      Get key →
                    </a>
                  )}
                </div>
              ))}
              <div style={{ fontSize: 10, color: '#475569', marginTop: 2 }}>
                Set keys in <code style={{ color: '#93c5fd' }}>api.py</code> at the top of the file
              </div>
            </div>
          )}
        </div>

        {/* ── Analyze Button ────────────────────────── */}
        <button
          className={`btn-analyze ${loading ? 'loading' : ''}`}
          onClick={handleAnalyze}
          disabled={loading}
        >
          {loading ? '⏳ Analyzing…' : '🚀 Run Site Analysis'}
        </button>

        {/* ── Reset Button ─────────────────────────── */}
        <button
          onClick={onReset}
          disabled={loading || !hasResults}
          style={{
            marginTop: 8,
            width: '100%',
            padding: 10,
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: 'transparent',
            color: 'var(--text-secondary)',
            fontSize: 12.5,
            fontWeight: 600,
            cursor: loading || !hasResults ? 'not-allowed' : 'pointer',
            fontFamily: 'inherit',
            opacity: loading || !hasResults ? 0.6 : 1,
          }}
          title={hasResults ? 'Clear results and unlock map selection' : 'Run an analysis to enable reset'}
        >
          Reset (unlock map)
        </button>

        <div style={{ fontSize: 10, color: '#475569', textAlign: 'center', marginTop: 8 }}>
          Data: OpenStreetMap · Open-Meteo · WorldPop · OSM Overpass
        </div>
      </div>
    </div>
  );
}

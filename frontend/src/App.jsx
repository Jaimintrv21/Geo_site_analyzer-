import { useState, useCallback, useEffect, useRef } from 'react';
import MapView from './components/MapView.jsx';
import Sidebar from './components/Sidebar.jsx';
import ResultsPanel from './components/ResultsPanel.jsx';
import ReportModal from './components/ReportModal.jsx';
import Toast from './components/Toast.jsx';
import { api } from './utils/api.js';

const DEFAULT_LOCATION = { lat: 28.6139, lon: 77.2090 }; // New Delhi

export default function App() {
  const [location, setLocation]         = useState(DEFAULT_LOCATION);
  const [radius, setRadius]             = useState(2000);
  const [loading, setLoading]           = useState(false);
  const [results, setResults]           = useState(null);
  const [reportOpen, setReportOpen]     = useState(false);
  const [toasts, setToasts]             = useState([]);
  const [businessTypes, setBusinessTypes] = useState([]);
  const [apiStatus, setApiStatus]       = useState(null);
  const [analysisConfig, setAnalysisConfig] = useState(null);

  // Analysis config passed up from Sidebar
  const latestConfig = useRef(null);

  useEffect(() => {
    // Fetch business types + API status on load
    api.businessTypes()
      .then(r => setBusinessTypes(r.data.business_types))
      .catch(() => {});

    api.apiStatus()
      .then(r => setApiStatus(r.data))
      .catch(() => {});
  }, []);

  const addToast = useCallback((msg, type = 'info') => {
    const id = Date.now();
    setToasts(t => [...t, { id, msg, type }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 4000);
  }, []);

  const handleLocationChange = useCallback((loc) => {
    setLocation(loc);
  }, []);

  const handleAnalyze = useCallback(async (config) => {
    latestConfig.current = config;
    setAnalysisConfig(config);
    setLoading(true);
    setResults(null);

    try {
      const populationRadiusPixels = Math.max(1, Math.round((config.radius || radius) / 100));
      const payload = {
        lat:    config.lat,
        lon:    config.lon,
        radius: config.radius,
        run_roads:       config.runRoads,
        run_competitors: config.runCompetitors,
        run_weather:     config.runWeather,
        run_population:  config.runPopulation,
        business_type:   config.businessType,
        start_date:      config.startDate || undefined,
        end_date:        config.endDate   || undefined,
        population_radius_pixels: config.runPopulation ? populationRadiusPixels : 5,
        competitor_source: config.competitorSource || 'osm',
        weight_roads:       config.weightRoads       ?? 0.25,
        weight_competitors: config.weightCompetitors ?? 0.25,
        weight_weather:     config.weightWeather     ?? 0.20,
        weight_population:  config.weightPopulation  ?? 0.30,
      };

      const res = await api.analyze(payload);
      setResults(res.data);

      const score = res.data?.scoring?.composite_score;
      addToast(`Analysis complete! Site Score: ${score}/100`, 'success');
    } catch (err) {
      const msg = err?.response?.data?.detail || err.message || 'Analysis failed';
      addToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  const handleReset = useCallback(() => {
    setResults(null);
    setReportOpen(false);
  }, []);

  const handleImportResults = useCallback((payload) => {
    // Expect backend-like shape: { location, scoring, results, errors, ... }
    if (!payload || typeof payload !== 'object') {
      addToast('Invalid JSON (expected an object)', 'error');
      return;
    }
    if (!payload.location || !payload.results || !payload.scoring) {
      addToast('JSON does not match backend response shape (missing location/results/scoring)', 'error');
      return;
    }
    const loc = payload.location;
    if (typeof loc.lat === 'number' && typeof loc.lon === 'number') {
      setLocation({ lat: loc.lat, lon: loc.lon });
    }
    if (typeof loc.radius === 'number') {
      setRadius(loc.radius);
    }
    setResults(payload);
    addToast('Loaded results from file', 'success');
  }, [addToast]);

  return (
    <div className="app-container">
      {/* Left Sidebar */}
      <Sidebar
        location={location}
        radius={radius}
        onRadiusChange={setRadius}
        onLocationChange={handleLocationChange}
        onAnalyze={handleAnalyze}
        onReset={handleReset}
        onImportResults={handleImportResults}
        hasResults={!!results}
        loading={loading}
        businessTypes={businessTypes}
        apiStatus={apiStatus}
      />

      {/* Map Area */}
      <div className="map-wrapper">
        <MapView
          location={location}
          radius={radius}
          results={results}
          onLocationChange={handleLocationChange}
          locked={loading || !!results}
        />

        {/* Results Panel */}
        {results && (
          <ResultsPanel
            results={results}
            onGenerateReport={() => setReportOpen(true)}
            onClose={() => setResults(null)}
          />
        )}

        {/* Loading Overlay */}
        {loading && (
          <div className="loading-overlay">
            <div className="spinner" />
            <div className="loading-text">Running site analysis…</div>
            <div className="progress-steps">
              <div className="progress-step active">🛣 Analyzing road network</div>
              <div className="progress-step">🏪 Fetching competitors</div>
              <div className="progress-step">🌤 Checking weather & AQI</div>
              <div className="progress-step">👥 Estimating population</div>
              <div className="progress-step">📊 Computing readiness score</div>
            </div>
          </div>
        )}
      </div>

      {/* Report Modal */}
      {reportOpen && results && (
        <ReportModal
          results={results}
          config={analysisConfig}
          onClose={() => setReportOpen(false)}
        />
      )}

      {/* Toast Notifications */}
      <Toast toasts={toasts} />
    </div>
  );
}

import axios from 'axios';

const BASE = import.meta.env?.VITE_API_BASE || 'http://localhost:8000';

export const api = {
  health:        ()          => axios.get(`${BASE}/health`),
  businessTypes: ()          => axios.get(`${BASE}/business-types`),
  apiStatus:     ()          => axios.get(`${BASE}/api-status`),
  geocode:       (q)         => axios.get(`${BASE}/geocode`, { params: { q } }),
  analyze:       (payload)   => axios.post(`${BASE}/analyze`, payload),
};

// Score color helpers
export function scoreColor(val) {
  if (val === null || val === undefined) return '#64748b';
  if (val >= 80) return '#10b981';
  if (val >= 60) return '#3b82f6';
  if (val >= 40) return '#f59e0b';
  return '#ef4444';
}

export function scoreLabel(val) {
  if (val === null || val === undefined) return 'N/A';
  if (val >= 80) return 'Excellent';
  if (val >= 60) return 'Good';
  if (val >= 40) return 'Moderate';
  return 'Poor';
}

export function scoreChipClass(val) {
  if (val === null || val === undefined) return 'chip';
  if (val >= 80) return 'chip chip-green';
  if (val >= 60) return 'chip chip-blue';
  if (val >= 40) return 'chip chip-yellow';
  return 'chip chip-red';
}

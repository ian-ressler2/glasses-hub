// Weather from Open-Meteo (free, no key, non-commercial use). Last result is kept for offline.
import { state, save } from './store.js';
import { toast } from './ui.js';

const CACHE = 'glasseshub.weather';
const CODES = { 0: ['☀️', 'Clear'], 1: ['🌤️', 'Mostly clear'], 2: ['⛅', 'Partly cloudy'], 3: ['☁️', 'Cloudy'], 45: ['🌫️', 'Fog'], 48: ['🌫️', 'Fog'] };
const describe = (c) => CODES[c] || (c >= 95 ? ['⛈️', 'Storms'] : c >= 85 ? ['🌨️', 'Snow showers'] : c >= 80 ? ['🌦️', 'Showers'] : c >= 71 ? ['🌨️', 'Snow'] : c >= 51 ? ['🌧️', 'Rain'] : ['🌡️', '']);

const cached = () => { try { return JSON.parse(localStorage.getItem(CACHE)); } catch { return null; } };

export async function weather(force = false) {
  const loc = state.location;
  if (!loc) return null;
  const id = `${loc.lat},${loc.lon},${state.settings.unit}`;
  const old = cached();
  if (!force && old?.id === id && Date.now() - old.at < 30 * 60000) return old;
  try {
    const q = new URLSearchParams({ latitude: loc.lat, longitude: loc.lon, current: 'temperature_2m,apparent_temperature,weather_code', daily: 'temperature_2m_max,temperature_2m_min', temperature_unit: state.settings.unit, timezone: 'auto', forecast_days: 1 });
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`);
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    const [icon, text] = describe(data.current.weather_code);
    const result = { id, at: Date.now(), icon, text, temp: Math.round(data.current.temperature_2m), feels: Math.round(data.current.apparent_temperature), high: Math.round(data.daily.temperature_2m_max[0]), low: Math.round(data.daily.temperature_2m_min[0]) };
    try { localStorage.setItem(CACHE, JSON.stringify(result)); } catch { /* ignore */ }
    return result;
  } catch {
    return old?.id === id ? { ...old, stale: true } : null;
  }
}

// Rounded to about 1 km before saving.
const setLocation = (lat, lon, name) => { state.location = { lat: Math.round(lat * 100) / 100, lon: Math.round(lon * 100) / 100, name }; save(); };

export function useMyLocation() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) { toast('Location is not available here. Type a city instead.'); return resolve(false); }
    navigator.geolocation.getCurrentPosition(
      (p) => { setLocation(p.coords.latitude, p.coords.longitude, 'My location'); resolve(true); },
      () => { toast('Could not get your location. Type a city instead.'); resolve(false); },
      { timeout: 15000, maximumAge: 600000 });
  });
}

export async function searchCity(name) {
  try {
    const q = new URLSearchParams({ name, count: 5 });
    const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${q}`);
    const data = await res.json();
    return (data.results || []).map((r) => ({ label: [r.name, r.admin1, r.country_code].filter(Boolean).join(', '), choose: () => setLocation(r.latitude, r.longitude, r.name) }));
  } catch {
    toast('City search needs an internet connection.');
    return [];
  }
}

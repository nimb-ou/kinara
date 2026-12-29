// Weather and sea from Open-Meteo (free, no key). Fetched when there is a network, kept for when there is not.
import { signal } from "@preact/signals";
import { online } from "./state";
export interface Weather { at: number; lat: number; lon: number; temp: number; feels: number; code: number; wind: number; hours: { t: number; rain: number; temp: number }[]; days: { d: string; max: number; min: number; rain: number; code: number; uv: number }[]; wave?: { h: number; period: number; max: number } }
export const weather = signal<Weather | null>((() => { try { return JSON.parse(localStorage.getItem("k.weather") ?? "null"); } catch { return null; } })());
export const SKY = (c: number) => (c === 0 ? "Clear" : c <= 2 ? "Some cloud" : c === 3 ? "Cloudy" : c <= 48 ? "Fog" : c <= 57 ? "Drizzle" : c <= 67 ? "Rain" : c <= 77 ? "Snow" : c <= 82 ? "Showers" : "Thunderstorm");
let busy = false, next: { lat: number; lon: number } | null = null;
export async function getWeather(at: { lat: number; lon: number }) {
  const w = weather.value, close = w && Math.abs(w.lat - at.lat) + Math.abs(w.lon - at.lon) < 0.12;
  if (!online.value || (close && Date.now() - w.at < 40 * 60_000)) return;
  if (busy) { next = at; return; } // the place changed while asking: ask again after
  busy = true;
  // rounded to about a kilometre: the forecast needs no more, and the exact position stays here
  const q = `latitude=${at.lat.toFixed(2)}&longitude=${at.lon.toFixed(2)}&timezone=Asia%2FKolkata`;
  try {
    const [a, m] = await Promise.all([fetch(`https://api.open-meteo.com/v1/forecast?${q}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m&hourly=temperature_2m,precipitation_probability&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max&forecast_days=5`).then((r) => r.json()), fetch(`https://marine-api.open-meteo.com/v1/marine?${q}&current=wave_height,wave_period&daily=wave_height_max&forecast_days=1`).then((r) => r.json()).catch(() => null)]);
    const from = Math.max(0, a.hourly.time.findIndex((t: string) => new Date(`${t}:00+05:30`).getTime() > Date.now()) - 1);
    const v: Weather = { at: Date.now(), lat: at.lat, lon: at.lon, temp: a.current.temperature_2m, feels: a.current.apparent_temperature, code: a.current.weather_code, wind: a.current.wind_speed_10m, hours: a.hourly.time.slice(from, from + 18).map((t: string, i: number) => ({ t: new Date(`${t}:00+05:30`).getTime(), rain: a.hourly.precipitation_probability[from + i] ?? 0, temp: a.hourly.temperature_2m[from + i] })), days: a.daily.time.map((d: string, i: number) => ({ d, max: a.daily.temperature_2m_max[i], min: a.daily.temperature_2m_min[i], rain: a.daily.precipitation_probability_max[i] ?? 0, code: a.daily.weather_code[i], uv: a.daily.uv_index_max[i] })), wave: m?.current?.wave_height != null ? { h: m.current.wave_height, period: m.current.wave_period, max: m.daily.wave_height_max[0] } : undefined };
    weather.value = v; localStorage.setItem("k.weather", JSON.stringify(v));
  } catch { /* stays with what it had */ } finally { busy = false; if (next) { const n = next; next = null; void getWeather(n); } }
}

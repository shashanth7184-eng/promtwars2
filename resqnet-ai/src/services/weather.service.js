import { getSupabaseClient } from "./supabase.js";
import { isDemoMode } from "./store.js";
import { DEFAULT_CENTER } from "../utils/constants.js";

function simulatedWeather(lat, lng) {
  return {
    provider: "RESQNET simulated model",
    source: "SIMULATED DATA (fallback)",
    fallback: true,
    retrieved_at: new Date().toISOString(),
    location: { lat, lng },
    current: { rain_mm_hr: 6.5, temperature_c: 29, wind_kmh: 18 },
    daily_precip_mm: [12, 8, 4],
  };
}

async function fetchWithTimeout(url, ms = 6000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    if (!r.ok) throw new Error(`Weather provider returned ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

export async function getWeather(lat = DEFAULT_CENTER.lat, lng = DEFAULT_CENTER.lng) {
  if (!isDemoMode()) {
    const sb = getSupabaseClient();
    if (sb) {
      try {
        const { data, error } = await sb.functions.invoke("weather", { body: { lat, lng } });
        if (error) throw new Error(error.message);
        if (data?.current) return data;
        throw new Error("Weather function returned an unexpected response.");
      } catch (err) {
        console.error("Weather Edge Function failed; using labelled simulated fallback.", err);
        return simulatedWeather(lat, lng);
      }
    }
  }
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,rain,wind_speed_10m&daily=precipitation_sum&forecast_days=3&timezone=Asia%2FKolkata`;
    const j = await fetchWithTimeout(url);
    return {
      provider: "Open-Meteo",
      source: "LIVE DATA",
      fallback: false,
      retrieved_at: new Date().toISOString(),
      location: { lat, lng },
      current: {
        rain_mm_hr: Number(j.current?.rain ?? 0),
        temperature_c: Number(j.current?.temperature_2m ?? 0),
        wind_kmh: Number(j.current?.wind_speed_10m ?? 0),
      },
      daily_precip_mm: Array.isArray(j.daily?.precipitation_sum) ? j.daily.precipitation_sum.map(Number) : [],
    };
  } catch (err) {
    console.error("Open-Meteo fetch failed; using labelled simulated fallback.", err);
    return simulatedWeather(lat, lng);
  }
}

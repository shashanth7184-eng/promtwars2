const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function simulated(lat, lng, reason) {
  return {
    provider: "RESQNET simulated model",
    source: "SIMULATED DATA (fallback)",
    fallback: true,
    fallback_reason: reason,
    retrieved_at: new Date().toISOString(),
    location: { lat, lng },
    current: { rain_mm_hr: 6.5, temperature_c: 29, wind_kmh: 18 },
    daily_precip_mm: [12, 8, 4],
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed. Use POST with {lat,lng}." });

  let lat = 26.1445;
  let lng = 91.7362;
  try {
    const body = await req.json().catch(() => ({}));
    if (Number.isFinite(Number(body.lat))) lat = Number(body.lat);
    if (Number.isFinite(Number(body.lng))) lng = Number(body.lng);
  } catch (err) {
    return json(400, { error: `Invalid JSON body: ${err.message}` });
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return json(400, { error: "lat must be -90..90 and lng -180..180." });
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,rain,wind_speed_10m&daily=precipitation_sum&forecast_days=3&timezone=Asia%2FKolkata`;
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Open-Meteo responded ${res.status}`);
    const j = await res.json();
    return json(200, {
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
    });
  } catch (err) {
    console.error("weather function: provider failed, returning labelled simulated fallback.", err);
    return json(200, simulated(lat, lng, err.name === "AbortError" ? "Provider timeout after 6s" : err.message));
  } finally {
    clearTimeout(timer);
  }
});

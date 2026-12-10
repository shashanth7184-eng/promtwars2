"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { State } from "@/lib/types";

const VEHICLE_STYLE: Record<string, { bg: string; label: string }> = {
  truck: { bg: "#0ea5e9", label: "T" },
  van: { bg: "#22c55e", label: "V" },
  "4x4": { bg: "#eab308", label: "X" },
  boat: { bg: "#38bdf8", label: "B" },
};

function badge(bg: string, label: string, size = 22): L.DivIcon {
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;font:700 ${size * 0.5}px system-ui;color:#fff">${label}</div>`,
  });
}

function hazardColor(sev: number): string {
  if (sev >= 0.75) return "#ef4444";
  if (sev >= 0.5) return "#f97316";
  if (sev >= 0.3) return "#eab308";
  return "#3b82f6";
}

export default function MapView({ state, horizon = 0 }: { state: State; horizon?: number }) {
  const elRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const sigRef = useRef("");

  useEffect(() => {
    if (!elRef.current || mapRef.current) return;
    const map = L.map(elRef.current, { scrollWheelZoom: true }).setView(
      [state.incident.center.lat, state.incident.center.lng], 12);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      maxZoom: 18,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const sig = JSON.stringify([
      state.vehicles.map(v => [v.id, v.lat.toFixed(4), v.lng.toFixed(4), v.status]),
      state.missions.map(m => [m.id, m.status, m.route.points.length, m.route.risk_score.toFixed(2)]),
      state.hazard_zones.map(z => [z.id, z.severity.toFixed(2), z.radius_km]),
      state.blockages.map(b => b.id),
      state.suppliers.map(s => s.online),
      horizon,
      (state.forecast.find(f => f.horizon_h === horizon)?.zones ?? []).map(z => [z.id, z.severity.toFixed(2)]),
    ]);
    if (sig === sigRef.current) return;
    sigRef.current = sig;
    layer.clearLayers();

    // road segments (context) + blockages
    for (const seg of state.road_segments) {
      L.polyline([[seg.from.lat, seg.from.lng], [seg.to.lat, seg.to.lng]],
        { color: "#a1a1aa", weight: 2, dashArray: "4 4", opacity: 0.5 })
        .bindPopup(`<b>${seg.name}</b><br/>Scenario-controllable road segment`).addTo(layer);
    }
    for (const b of state.blockages) {
      if (!b.active) continue;
      L.polyline([[b.from.lat, b.from.lng], [b.to.lat, b.to.lng]],
        { color: "#ef4444", weight: 6, opacity: 0.95 })
        .bindPopup(`<b>⛔ Blocked: ${b.name}</b><br/>${b.reason}`).addTo(layer);
    }

    // hazard zones
    for (const z of state.hazard_zones) {
      const c = hazardColor(z.severity);
      L.circle([z.center.lat, z.center.lng], {
        radius: z.radius_km * 1000, color: c, weight: 2, fillColor: c, fillOpacity: 0.22,
      }).bindPopup(`<b>${z.name}</b><br/>Severity ${z.severity.toFixed(2)} · radius ${z.radius_km} km<br/>Source: ${z.source}`).addTo(layer);
    }

    // forecast hazard zones (time-slider preview, +2h/+4h/+6h)
    if (horizon > 0) {
      const fc = state.forecast.find(f => f.horizon_h === horizon);
      for (const z of fc?.zones ?? []) {
        L.circle([z.center.lat, z.center.lng], {
          radius: z.radius_km * 1000, color: "#c084fc", weight: 2, dashArray: "8 6",
          fillColor: "#a855f7", fillOpacity: 0.18,
        }).bindPopup(`<b>🔮 ${z.name}</b><br/>Predicted severity ${z.severity.toFixed(2)} · radius ${z.radius_km} km<br/>Forecast horizon +${horizon}h · source: ${z.source}`).addTo(layer);
      }
    }

    // routes
    for (const m of state.missions) {
      const active = ["dispatched", "in-transit", "confirmed"].includes(m.status);
      const color = m.route.risk_score >= 0.5 ? "#ef4444" : m.route.risk_score >= 0.25 ? "#f59e0b" : "#38bdf8";
      L.polyline(m.route.points.map(pt => [pt.lat, pt.lng] as [number, number]), {
        color, weight: active ? 3 : 2, opacity: active ? 0.85 : 0.15,
        dashArray: m.status === "delivered" ? "3 6" : undefined,
      }).bindPopup(`<b>${m.id}</b> · ${m.vehicle_name} → ${m.shelter_name}<br/>Status: ${m.status} · Risk ${m.route.risk_score.toFixed(2)} · ETA ${m.route.eta_min} min<br/>From ${m.supplier_name}`).addTo(layer);
    }

    // suppliers
    for (const s of state.suppliers) {
      const inv = Object.entries(s.inventory).filter(([, q]) => q > 0)
        .map(([k, q]) => `${k}: ${q.toLocaleString()}`).join(" · ");
      L.marker([s.lat, s.lng], { icon: badge(s.online ? "#f97316" : "#525252", "W") })
        .bindPopup(`<b>${s.name}</b> (${s.kind}) ${s.online ? "" : "— OFFLINE"}<br/>Reliability ${(s.reliability * 100).toFixed(0)}% · lead ${s.lead_time_min} min<br/>${inv}`)
        .addTo(layer);
    }

    // shelters (numbered)
    state.shelters.forEach((sh, i) => {
      const pcts = Object.entries(sh.needs).map(([k, q]) => sh.delivered[k] / Math.max(1, q));
      const worst = Math.min(...pcts);
      const bg = worst >= 0.8 ? "#22c55e" : worst >= 0.4 ? "#eab308" : "#ef4444";
      L.marker([sh.lat, sh.lng], { icon: badge(bg, String(i + 1)) })
        .bindPopup(`<b>${sh.name}</b><br/>Population ${sh.population.toLocaleString()} · priority ${sh.priority}<br/>` +
          Object.entries(sh.needs).map(([k, q]) => `${k}: ${sh.delivered[k] ?? 0}/${q}`).join("<br/>"))
        .addTo(layer);
    });

    // vehicles
    for (const v of state.vehicles) {
      const st = VEHICLE_STYLE[v.type] ?? VEHICLE_STYLE.truck;
      const bg = v.status === "stuck" ? "#ef4444" : v.status === "en-route" ? st.bg : "#71717a";
      L.marker([v.lat, v.lng], { icon: badge(bg, st.label, v.status === "en-route" ? 24 : 20) })
        .bindPopup(`<b>${v.name}</b> (${v.type}) · ${v.driver}<br/>Status: ${v.status} · Fuel ${v.fuel.toFixed(0)}% · Capacity ${v.capacity}`)
        .addTo(layer);
    }
  }, [state, horizon]);

  return <div ref={elRef} className="h-full w-full rounded-xl" role="application" aria-label="Relief operations map" />;
}

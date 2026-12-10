"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle, ArrowLeft, Ban, CloudRain, MapPin, Package, Truck,
} from "lucide-react";
import type { LatLng, Mission, State } from "@/lib/types";
import { MOCK_STATE } from "@/lib/mock";

<<<<<<< HEAD
const API = process.env.NEXT_PUBLIC_API_URL || "/api";
=======
const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
>>>>>>> b425c983e2eec9f92d8d8260eeba25f3d1854046
const ACTIVE = (m: Mission) => m.status !== "delivered" && m.status !== "failed";

function haversineKm(a: LatLng, b: LatLng): number {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

function pointSegKm(p: LatLng, a: LatLng, b: LatLng): number {
  const kx = 111.32 * Math.cos((p.lat * Math.PI) / 180);
  const ky = 110.57;
  const px = (p.lng - a.lng) * kx;
  const py = (p.lat - a.lat) * ky;
  const dx = (b.lng - a.lng) * kx;
  const dy = (b.lat - a.lat) * ky;
  const lenSq = dx * dx + dy * dy;
  const t = lenSq === 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / lenSq));
  const cx = px - t * dx;
  const cy = py - t * dy;
  return Math.sqrt(cx * cx + cy * cy);
}

function riskLabel(r: number): string {
  if (r >= 0.75) return "Critical";
  if (r >= 0.5) return "High";
  if (r >= 0.3) return "Moderate";
  return "Low";
}

export default function DriverView() {
  const [state, setState] = useState<State | null>(null);
  const [live, setLive] = useState(false);
  const [vehicleId, setVehicleId] = useState<string>("");
  const [roadId, setRoadId] = useState("causeway");
  const [shelterId, setShelterId] = useState("");
  const [needItem, setNeedItem] = useState("water");
  const [needQty, setNeedQty] = useState(200);
  const [hazardMsg, setHazardMsg] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const picked = useRef(false);

  const poll = useCallback(async () => {
    try {
      const r = await fetch(`${API}/state`, { cache: "no-store" });
      if (!r.ok) throw new Error("bad state");
      setState((await r.json()) as State);
      setLive(true);
    } catch {
      setLive(false);
      setState(cur => cur ?? MOCK_STATE);
    }
  }, []);

  useEffect(() => {
    poll();
    const id = setInterval(poll, 2000);
    return () => clearInterval(id);
  }, [poll]);

  useEffect(() => {
    if (!state || picked.current) return;
    const withMission = state.vehicles.find(v => state.missions.some(m => m.vehicle_id === v.id && ACTIVE(m)));
    const initial = withMission ?? state.vehicles[0];
    if (initial) setVehicleId(initial.id);
    const firstShelter = state.missions.find(ACTIVE)?.shelter_id;
    if (firstShelter) setShelterId(firstShelter);
    picked.current = true;
  }, [state]);

  const vehicle = state?.vehicles.find(v => v.id === vehicleId);
  const mission = useMemo(
    () => state?.missions.find(m => m.vehicle_id === vehicleId && ACTIVE(m)),
    [state, vehicleId],
  );

  const steps = useMemo(() => {
    if (!mission) return [];
    const pts = mission.route.points;
    if (!pts.length) return [];
    const total = Math.max(0.1, mission.route_length_km);
    const frac = Math.min(1, Math.max(0, mission.dist_along_km / total));
    const currentIdx = Math.min(pts.length - 1, Math.floor(frac * (pts.length - 1)));
    let acc = 0;
    return pts.map((pt, i) => {
      const leg = i === 0 ? 0 : haversineKm(pts[i - 1], pt);
      acc += leg;
      const label =
        i === 0
          ? `Start — load up at ${mission.supplier_name}`
          : i === pts.length - 1
            ? `Arrive — deliver to ${mission.shelter_name}`
            : `Waypoint ${i} — keep following the route`;
      return { pt, label, done: i < currentIdx, current: i === currentIdx && mission.dist_along_km < total - 0.01, distKm: acc };
    });
  }, [mission]);

  const routeWarnings = useMemo(() => {
    if (!state) return [];
    const pts = mission?.route.points ?? [];
    const origin = vehicle ? { lat: vehicle.lat, lng: vehicle.lng } : null;
    const warnings: { key: string; text: string; level: "critical" | "warning" }[] = [];
    for (const hz of state.hazard_zones) {
      const fromRoute = pts.length ? Math.min(...pts.map(p => haversineKm(p, hz.center))) : Infinity;
      const fromVehicle = origin ? haversineKm(origin, hz.center) : Infinity;
      const near = Math.min(fromRoute, fromVehicle);
      if (near <= hz.radius_km + 0.5) {
        warnings.push({
          key: hz.id,
          text: `${hz.name} — severity ${riskLabel(hz.severity)} (${hz.severity.toFixed(2)}), ${near.toFixed(1)} km away. ${fromVehicle <= hz.radius_km ? "You are inside this zone — proceed with caution." : "This zone touches your route."}`,
          level: hz.severity >= 0.6 ? "critical" : "warning",
        });
      }
    }
    for (const b of state.blockages.filter(x => x.active)) {
      const mid = { lat: (b.from.lat + b.to.lat) / 2, lng: (b.from.lng + b.to.lng) / 2 };
      const onRoute = pts.some(p => pointSegKm(p, b.from, b.to) < 1.5) || pts.some(p => haversineKm(p, mid) < 1.5);
      warnings.push({
        key: b.id,
        text: `Road blocked: ${b.name} — ${b.reason}.${onRoute ? " This is on/near your planned route — the swarm should reroute you; if not, report it below." : ""}`,
        level: onRoute ? "critical" : "warning",
      });
    }
    return warnings;
  }, [state, mission, vehicle]);

  const report = async (body: Record<string, unknown>, okMsg: string) => {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const r = await fetch(`${API}/crowd/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setFeedback(r.ok ? okMsg : "Report failed — the swarm did not accept it. Try again.");
    } catch {
      setFeedback("Report failed — you appear to be offline. Your message was NOT sent.");
    } finally {
      setBusy(false);
      poll();
    }
  };

  if (!state || !vehicle) {
    return (
      <div className="mx-auto flex min-h-screen max-w-xl flex-col gap-3 p-3" aria-busy="true" aria-label="Loading driver view">
        <div className="h-16 animate-pulse rounded-xl bg-zinc-800/70" />
        <div className="h-64 animate-pulse rounded-xl bg-zinc-800/70" />
        <p className="text-center text-sm text-zinc-300">Loading your mission…</p>
      </div>
    );
  }

  const remainingKm = mission ? Math.max(0, mission.route_length_km - mission.dist_along_km) : 0;
  const etaRemaining = mission
    ? Math.max(0, Math.round(mission.route.eta_min * (remainingKm / Math.max(0.1, mission.route_length_km))))
    : 0;
  const risk = mission?.route.risk_score ?? 0;
  const bigBtn = "flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-base font-bold disabled:opacity-40";
  const selectCls = "min-h-[48px] w-full rounded-lg bg-zinc-800 px-3 py-2 text-base text-zinc-100 outline-none focus:ring-2 focus:ring-emerald-500";

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col gap-3 p-3">
      <header className="flex flex-wrap items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-3">
        <Link href="/" aria-label="Back to operations dashboard"
          className="flex min-h-[44px] items-center gap-1 rounded-lg bg-zinc-800 px-3 py-2 text-sm font-semibold text-zinc-100 hover:bg-zinc-700">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Dashboard
        </Link>
        <h1 className="flex items-center gap-2 text-lg font-bold">
          <Truck className="h-5 w-5 text-emerald-400" aria-hidden="true" /> Driver View
        </h1>
        <span className="ml-auto flex items-center gap-1.5 rounded-full bg-zinc-800 px-3 py-1.5 text-xs text-zinc-100" role="status">
          <span className={`h-2.5 w-2.5 rounded-full rs-live-dot ${live ? "bg-emerald-400" : "bg-amber-400"}`} aria-hidden="true" />
          {live ? `Live · T+${Math.floor(state.meta.sim_minutes / 60)}h ${String(state.meta.sim_minutes % 60).padStart(2, "0")}m` : "Reconnecting… showing last/bundled data"}
        </span>
      </header>

      <main id="main-content" className="flex flex-col gap-3">
        <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" aria-labelledby="veh-h">
          <label htmlFor="vehicle-picker" className="text-xs font-semibold uppercase tracking-wide text-zinc-300" id="veh-h">
            I am driving
          </label>
          <select id="vehicle-picker" className={`${selectCls} mt-1.5`} value={vehicleId}
            onChange={e => { picked.current = true; setVehicleId(e.target.value); }}>
            {state.vehicles.map(v => (
              <option key={v.id} value={v.id}>
                {v.name} — {v.driver} ({v.type}, fuel {Math.round(v.fuel)}%)
              </option>
            ))}
          </select>
          <p className="mt-2 text-sm text-zinc-300">
            Vehicle {vehicle.name} · {vehicle.status} · fuel {Math.round(vehicle.fuel)}% · capacity {vehicle.capacity} units
          </p>
        </section>

        {mission ? (
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" aria-labelledby="mission-h">
            <h2 id="mission-h" className="flex flex-wrap items-center gap-2 text-base font-bold">
              <Package className="h-5 w-5 text-emerald-400" aria-hidden="true" />
              Mission {mission.id}
              <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-100">{mission.status}</span>
            </h2>
            <p className="mt-2 text-sm text-zinc-200">
              <strong>{mission.supplier_name}</strong> <MapPin className="inline h-4 w-4 text-zinc-400" aria-hidden="true" /> → <strong>{mission.shelter_name}</strong>
            </p>
            <ul className="mt-2 space-y-1 text-sm text-zinc-200" aria-label="Load on board">
              {Object.entries(mission.items).map(([item, qty]) => (
                <li key={item} className="flex justify-between rounded-lg bg-zinc-800/70 px-3 py-1.5">
                  <span className="capitalize">{item}</span><span className="font-bold">{qty} units</span>
                </li>
              ))}
            </ul>
            <div className="mt-3">
              <div className="flex justify-between text-xs text-zinc-300">
                <span>{mission.dist_along_km.toFixed(1)} km done</span>
                <span>~{etaRemaining} min left · {remainingKm.toFixed(1)} km to go</span>
              </div>
              <div className="mt-1 h-3 overflow-hidden rounded-full bg-zinc-800" role="progressbar"
                aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((mission.dist_along_km / Math.max(0.1, mission.route_length_km)) * 100)}
                aria-label={`Journey progress: ${mission.dist_along_km.toFixed(1)} of ${mission.route_length_km.toFixed(1)} kilometres`}>
                <div className="h-full bg-emerald-500" style={{ width: `${Math.min(100, (mission.dist_along_km / Math.max(0.1, mission.route_length_km)) * 100)}%` }} />
              </div>
            </div>
            <p className={`mt-3 rounded-lg px-3 py-2 text-sm font-semibold ${risk >= 0.5 ? "bg-red-500/20 text-red-100" : risk >= 0.3 ? "bg-amber-500/20 text-amber-100" : "bg-emerald-500/20 text-emerald-100"}`}>
              Route safety: {riskLabel(risk)} ({risk.toFixed(2)}) via {mission.route.source} · full-route ETA ~{mission.route.eta_min} min
            </p>
            {mission.assignment && (
              <p className="mt-1.5 text-xs text-zinc-400">
                Why you? Assignment score {mission.assignment.score.toFixed(2)} (confidence {Math.round(mission.assignment.confidence * 100)}%) — ETA, risk, fuel and capacity fit scored against other vehicles.
              </p>
            )}

            <h3 className="mt-4 text-sm font-semibold uppercase tracking-wide text-zinc-100">Turn-by-turn</h3>
            <ol className="mt-2 space-y-1.5 text-sm">
              {steps.map((s, i) => (
                <li key={i} aria-current={s.current ? "step" : undefined}
                  className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 ${s.current ? "bg-emerald-700 text-white" : s.done ? "bg-zinc-800/50 text-zinc-400 line-through" : "bg-zinc-800 text-zinc-100"}`}>
                  <span>{s.label}{s.current ? " — you are here" : ""}</span>
                  <span className="shrink-0 text-xs opacity-80">{s.distKm.toFixed(1)} km</span>
                </li>
              ))}
            </ol>
          </section>
        ) : (
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" aria-labelledby="nomission-h">
            <h2 id="nomission-h" className="text-base font-bold">No active mission for {vehicle.name}</h2>
            <p className="mt-1 text-sm text-zinc-300">
              You are {vehicle.status}. Stay available — Dispatch assigns the next load automatically. If you can see an urgent need on the ground, report it below.
            </p>
          </section>
        )}

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" aria-labelledby="warn-h">
          <h2 id="warn-h" className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-zinc-100">
            <AlertTriangle className="h-4 w-4 text-amber-400" aria-hidden="true" /> Warnings on your route
          </h2>
          {routeWarnings.length ? (
            <ul className="mt-2 space-y-1.5 text-sm">
              {routeWarnings.map(w => (
                <li key={w.key} className={`rounded-lg px-3 py-2 ${w.level === "critical" ? "bg-red-500/15 text-red-100" : "bg-amber-500/15 text-amber-100"}`}>{w.text}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-emerald-200">No hazard zones or blockages near your route right now. Rain: {state.weather.rain_mm_hr} mm/hr ({state.weather.source}).</p>
          )}
          {state.alerts.filter(a => a.level === "critical").length > 0 && (
            <ul className="mt-2 space-y-1.5 text-sm" aria-label="Critical alerts">
              {state.alerts.filter(a => a.level === "critical").slice(0, 3).map(a => (
                <li key={a.id} className="rounded-lg bg-red-500/15 px-3 py-2 text-red-100">{a.message}</li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" aria-labelledby="report-h">
          <h2 id="report-h" className="text-sm font-semibold uppercase tracking-wide text-zinc-100">Report from the field</h2>
          <p className="mt-1 text-xs text-zinc-400">Reports go straight to the swarm: Commander re-checks routes, Dispatch plans new deliveries.</p>

          <div className="mt-3 space-y-1.5">
            <label htmlFor="road-picker" className="text-sm font-medium text-zinc-200">Blocked road</label>
            <select id="road-picker" className={selectCls} value={roadId} onChange={e => setRoadId(e.target.value)}>
              {state.road_segments.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <button type="button" disabled={!live || busy}
              className={`${bigBtn} bg-red-700 text-white hover:bg-red-600`}
              onClick={() => report({ type: "blockage", road_id: roadId, message: `Blocked road reported by ${vehicle.driver} (${vehicle.name})` }, "Blocked road sent — Commander is re-checking routes now.")}>
              <Ban className="h-5 w-5" aria-hidden="true" /> Report blocked road
            </button>
          </div>

          <div className="mt-4 space-y-1.5">
            <label htmlFor="shelter-picker" className="text-sm font-medium text-zinc-200">Shelter that needs supplies</label>
            <select id="shelter-picker" className={selectCls} value={shelterId} onChange={e => setShelterId(e.target.value)}>
              {state.shelters.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <div className="flex gap-2">
              <div className="flex-1">
                <label htmlFor="need-item" className="text-sm text-zinc-300">Item</label>
                <select id="need-item" className={selectCls} value={needItem} onChange={e => setNeedItem(e.target.value)}>
                  {["water", "food", "medicine", "blankets", "hygiene"].map(i => <option key={i} value={i} className="capitalize">{i}</option>)}
                </select>
              </div>
              <div className="w-28">
                <label htmlFor="need-qty" className="text-sm text-zinc-300">Qty needed</label>
                <input id="need-qty" type="number" min={1} value={needQty}
                  onChange={e => setNeedQty(Math.max(1, Number(e.target.value) || 1))}
                  className={selectCls} />
              </div>
            </div>
            <button type="button" disabled={!live || busy}
              className={`${bigBtn} bg-emerald-700 text-white hover:bg-emerald-600`}
              onClick={() => report({ type: "needs", shelter_id: shelterId, items: { [needItem]: needQty } }, `Supply need sent — Dispatch is planning ${needQty} ${needItem}.`)}>
              <Package className="h-5 w-5" aria-hidden="true" /> Report supply need
            </button>
          </div>

          <div className="mt-4 space-y-1.5">
            <label htmlFor="hazard-msg" className="text-sm font-medium text-zinc-200">Hazard you can see (rising water, debris, stranded people…)</label>
            <input id="hazard-msg" value={hazardMsg} onChange={e => setHazardMsg(e.target.value)}
              placeholder="e.g. Water over the road near the ghat, knee-deep"
              className="min-h-[48px] w-full rounded-lg bg-zinc-800 px-3 py-2 text-base outline-none placeholder:text-zinc-400 focus:ring-2 focus:ring-emerald-500" />
            <button type="button" disabled={!live || busy}
              className={`${bigBtn} bg-amber-600 text-white hover:bg-amber-500`}
              onClick={() => report({ type: "hazard", shelter_id: shelterId || undefined, message: hazardMsg.trim() || `Hazard seen by ${vehicle.driver} (${vehicle.name})` }, "Hazard report sent — Commander is re-checking routes.")}>
              <CloudRain className="h-5 w-5" aria-hidden="true" /> Report hazard
            </button>
          </div>

          {!live && <p className="mt-3 rounded-lg bg-amber-500/15 p-2.5 text-sm text-amber-100">Offline — reporting buttons are disabled so nothing is silently lost. They re-enable when the swarm reconnects.</p>}
          <div aria-live="polite" className="sr-only">{feedback ?? ""}</div>
          {feedback && <p role="status" className="mt-3 rounded-lg bg-zinc-800 px-3 py-2 text-sm text-zinc-100">{feedback}</p>}
        </section>

        <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" aria-labelledby="field-h">
          <h2 id="field-h" className="text-sm font-semibold uppercase tracking-wide text-zinc-100">Recent field reports (swarm received)</h2>
          {state.crowd_reports.length ? (
            <ul className="mt-2 space-y-1.5 text-sm text-zinc-200">
              {state.crowd_reports.slice(0, 6).map((r, i) => (
                <li key={i} className="rounded-lg bg-zinc-800/70 px-3 py-2">
                  <span className="font-bold capitalize text-teal-300">{r.type}</span> — {r.message || "no detail"}
                  <span className="block text-xs text-zinc-400">{r.created_at}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-zinc-400">No field reports yet this incident.</p>
          )}
        </section>
      </main>

      <footer className="px-2 pb-2 text-center text-xs text-zinc-500">
        ReliefSwarm Driver View · simulated fleet · your reports update the live operations map instantly.
      </footer>
    </div>
  );
}

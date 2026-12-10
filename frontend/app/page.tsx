"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Activity, AlertTriangle, Ban, Bot, CloudRain, CloudLightning, PackageCheck,
  PlusCircle, RefreshCw, RotateCcw, Send, ShieldAlert, SlidersHorizontal, Truck,
  Users, WifiOff, X,
} from "lucide-react";
import type { State } from "@/lib/types";
import { MOCK_STATE } from "@/lib/mock";

const MapView = dynamic(() => import("@/components/MapView"), { ssr: false });
const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

const AGENT_COLORS: Record<string, string> = {
  Commander: "bg-violet-500", WeatherMonitor: "bg-sky-500", RoutePlanner: "bg-amber-500",
  Dispatch: "bg-emerald-500", SupplierDiscovery: "bg-pink-500", FleetTracker: "bg-cyan-500",
  Comms: "bg-rose-500", Simulator: "bg-slate-400", System: "bg-zinc-500", Operator: "bg-orange-500",
};
const agentColor = (a: string) => AGENT_COLORS[a] || "bg-zinc-500";

const STATUS_STYLE: Record<string, string> = {
  dispatched: "bg-sky-500/20 text-sky-300", "in-transit": "bg-amber-500/20 text-amber-300",
  confirmed: "bg-indigo-500/20 text-indigo-300", delivered: "bg-emerald-500/20 text-emerald-300",
  requested: "bg-zinc-500/20 text-zinc-300", rerouted: "bg-orange-500/20 text-orange-300",
  failed: "bg-red-500/20 text-red-300",
};

interface ChatLine { role: "you" | "commander"; text: string }

export default function Dashboard() {
  const [state, setState] = useState<State>(MOCK_STATE);
  const [live, setLive] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [chat, setChat] = useState<ChatLine[]>([
    { role: "commander", text: "Commander online. Ask me things like \"Which shelters are low on water?\" or order \"Prioritise medicine for Shelter 3\"." },
  ]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const poll = useCallback(async () => {
    try {
      const r = await fetch(`${API}/state`, { cache: "no-store" });
      if (!r.ok) throw new Error("bad state");
      setState((await r.json()) as State);
      setLive(true);
    } catch {
      setLive(false);
    }
  }, []);

  useEffect(() => {
    poll();
    const id = setInterval(poll, 1500);
    return () => clearInterval(id);
  }, [poll]);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chat]);

  const post = async (path: string, body?: unknown) => {
    if (!live) return;
    try {
      await fetch(`${API}${path}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      poll();
    } catch { /* surfaced via degraded badge */ }
  };

  const sendChat = async () => {
    const text = draft.trim();
    if (!text || busy) return;
    setDraft("");
    setChat(c => [...c, { role: "you", text }]);
    setBusy(true);
    try {
      const r = await fetch(`${API}/chat`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      const d = await r.json();
      setChat(c => [...c, { role: "commander", text: d.reply || "No reply." }]);
      setLive(true);
    } catch {
      setChat(c => [...c, { role: "commander", text: "Commander is unreachable (backend offline) — showing bundled demo data. Start the backend with: cd backend && uvicorn app.main:app --port 8000" }]);
    } finally {
      setBusy(false);
    }
  };

  const k = state.kpis, m = state.meta, w = state.weather;
  const degraded: string[] = [];
  if (m.llm === "mock") degraded.push("LLM: offline mock");
  if (m.weather === "simulated") degraded.push("Weather: simulated");
  if (m.routing === "fallback") degraded.push("Routing: fallback");
  const simTime = `${Math.floor(m.sim_minutes / 60)}h ${String(m.sim_minutes % 60).padStart(2, "0m")}`;

  const btn = "flex w-full items-center gap-2 rounded-lg bg-zinc-800 px-3 py-2 text-sm font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-40";

  return (
    <div className="mx-auto flex min-h-screen max-w-[1600px] flex-col gap-3 p-3">
      {/* ---------- header ---------- */}
      <header className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-600"><Truck className="h-5 w-5 text-white" /></span>
          <div>
            <h1 className="text-lg font-bold leading-tight">ReliefSwarm</h1>
            <p className="text-xs text-zinc-400">{state.incident.title} · {state.incident.region_name}</p>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 rounded-full bg-zinc-800 px-3 py-1 text-xs text-zinc-300">
            <span className={`h-2 w-2 rounded-full rs-live-dot ${live ? "bg-emerald-400" : "bg-red-400"}`} />
            {live ? `Live · T+${simTime}` : "Backend offline"}
          </span>
          {!live ? (
            <span className="flex items-center gap-1 rounded-full bg-red-500/20 px-3 py-1 text-xs font-semibold text-red-300"><WifiOff className="h-3.5 w-3.5" /> Offline demo data</span>
          ) : degraded.length > 0 ? (
            <span className="rounded-full bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-300">Degraded: {degraded.join(" · ")}</span>
          ) : (
            <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-semibold text-emerald-300">All systems live</span>
          )}
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${m.hitl ? "bg-violet-500/20 text-violet-300" : "bg-zinc-800 text-zinc-300"}`}>
            Human-in-the-loop {m.hitl ? "ON" : "OFF"}
          </span>
          <button onClick={() => setShowControls(s => !s)} className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold hover:bg-emerald-500">
            <SlidersHorizontal className="h-4 w-4" /> Scenario Controls
          </button>
        </div>
      </header>

      {/* ---------- KPIs ---------- */}
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5" aria-label="Key performance indicators">
        {[
          { icon: Users, label: "People served (≥80% needs)", value: `${k.people_served.toLocaleString()} / ${k.population_total.toLocaleString()}` },
          { icon: PackageCheck, label: "Supplies delivered", value: `${k.supplies_delivered.toLocaleString()} / ${k.supplies_needed.toLocaleString()}` },
          { icon: Activity, label: "Avg delivery time", value: k.avg_delivery_min ? `${k.avg_delivery_min} sim-min` : "—" },
          { icon: RefreshCw, label: "Routes re-planned", value: String(k.routes_replanned) },
          { icon: ShieldAlert, label: "Unsafe routes avoided", value: String(k.unsafe_avoided) },
        ].map(({ icon: Icon, label, value }) => (
          <div key={label} className="rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-3">
            <div className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-zinc-400"><Icon className="h-4 w-4 text-emerald-400" />{label}</div>
            <div className="mt-1 text-xl font-bold">{value}</div>
          </div>
        ))}
      </section>

      {/* ---------- main row ---------- */}
      <main className="grid gap-3 lg:grid-cols-12">
        {/* left: needs */}
        <aside className="space-y-3 lg:col-span-3">
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" aria-label="Needs versus fulfilled">
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-300">Needs vs fulfilled</h2>
            <div className="space-y-2.5">
              {state.items_progress.map(it => (
                <div key={it.item}>
                  <div className="flex justify-between text-xs text-zinc-400">
                    <span className="capitalize text-zinc-200">{it.item}</span>
                    <span>{it.delivered.toLocaleString()} / {it.needed.toLocaleString()} · {it.pct}%</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-800" role="progressbar" aria-valuenow={it.pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${it.item} fulfilled`}>
                    <div className={`h-full rounded-full transition-all duration-700 ${it.pct >= 80 ? "bg-emerald-500" : it.pct >= 40 ? "bg-amber-500" : "bg-red-500"}`} style={{ width: `${Math.min(100, it.pct)}%` }} />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" aria-label="Weather hazard">
            <h2 className="mb-2 flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-zinc-300">
              <CloudRain className="h-4 w-4 text-sky-400" /> Weather · {w.source}
            </h2>
            <p className="text-sm text-zinc-300">{w.rain_mm_hr.toFixed(0)} mm/hr rain · {w.rain_24h_mm.toFixed(0)} mm/24h · wind {w.wind_kmh.toFixed(0)} km/h</p>
            <div className="mt-2 flex justify-between text-xs text-zinc-400"><span>Hazard score</span><span className="font-bold text-zinc-200">{w.hazard_score.toFixed(2)}</span></div>
            <div className="mt-1 h-2 rounded-full bg-zinc-800"><div className={`h-full rounded-full ${w.hazard_score >= 0.75 ? "bg-red-500" : w.hazard_score >= 0.5 ? "bg-orange-500" : w.hazard_score >= 0.3 ? "bg-amber-500" : "bg-sky-500"}`} style={{ width: `${w.hazard_score * 100}%` }} /></div>
          </section>

          <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" aria-label="Suppliers">
            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-300">Suppliers</h2>
            <ul className="space-y-1.5 text-sm">
              {state.suppliers.map(s => (
                <li key={s.id} className="flex items-center justify-between gap-2">
                  <span className={s.online ? "text-zinc-200" : "text-red-300 line-through"}>{s.name}</span>
                  <span className={`text-xs ${s.online ? "text-zinc-500" : "font-semibold text-red-400"}`}>{s.online ? `${(s.reliability * 100).toFixed(0)}% reliable` : "OFFLINE"}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>

        {/* centre: map */}
        <section className="lg:col-span-6" aria-label="Live operations map">
          <div className="h-[420px] overflow-hidden rounded-xl border border-zinc-800 lg:h-full lg:min-h-[560px]">
            <MapView state={state} />
          </div>
          <p className="mt-1.5 px-1 text-xs text-zinc-500">
            Green/amber/red shelter badges = worst-item fulfilment · trucks/vans/4×4/boats in motion ·
            red lines = blocked roads · coloured circles = hazard zones. Click any marker for detail.
          </p>
        </section>

        {/* right: swarm feed + chat */}
        <aside className="flex flex-col gap-3 lg:col-span-3">
          <section className="flex min-h-[300px] flex-1 flex-col rounded-xl border border-zinc-800 bg-zinc-900/70" aria-label="Swarm feed">
            <h2 className="flex items-center gap-1.5 border-b border-zinc-800 px-4 py-2.5 text-sm font-semibold uppercase tracking-wide text-zinc-300">
              <Bot className="h-4 w-4 text-violet-400" /> Swarm Feed — agents talking
            </h2>
            <div className="rs-scroll max-h-[380px] flex-1 space-y-2 overflow-y-auto p-3">
              {[...state.messages].reverse().slice(0, 60).map(msg => (
                <article key={msg.id} className="rounded-lg bg-zinc-800/60 p-2.5">
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${agentColor(msg.from_agent)}`} />
                    <span className="font-semibold text-zinc-100">{msg.from_agent}</span>
                    {msg.to_agent && <span className="text-zinc-500">→ {msg.to_agent}</span>}
                    <span className="ml-auto rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">{msg.type}</span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-zinc-300">{msg.reasoning}</p>
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-emerald-400 hover:text-emerald-300">Reasoning · T+{msg.sim_minutes}m</summary>
                    <p className="mt-1 text-xs leading-relaxed text-zinc-400">{msg.reasoning}</p>
                  </details>
                </article>
              ))}
              {state.messages.length === 0 && <p className="p-2 text-sm text-zinc-500">Waiting for agents…</p>}
            </div>
          </section>

          <section className="rounded-xl border border-zinc-800 bg-zinc-900/70" aria-label="Ask the commander">
            <h2 className="border-b border-zinc-800 px-4 py-2.5 text-sm font-semibold text-zinc-200">Commander Chat</h2>
            <div className="rs-scroll max-h-44 space-y-2 overflow-y-auto p-3">
              {chat.map((c, i) => (
                <div key={i} className={c.role === "you" ? "text-right" : "text-left"}>
                  <p className={`inline-block max-w-[92%] whitespace-pre-line rounded-lg px-2.5 py-1.5 text-sm ${c.role === "you" ? "bg-emerald-600 text-white" : "bg-zinc-800 text-zinc-200"}`}>{c.text}</p>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>
            <form className="flex gap-2 border-t border-zinc-800 p-2.5" onSubmit={e => { e.preventDefault(); sendChat(); }}>
              <input
                value={draft} onChange={e => setDraft(e.target.value)}
                placeholder='e.g. "Which shelters are low on water?"'
                className="min-w-0 flex-1 rounded-lg bg-zinc-800 px-3 py-2 text-sm outline-none placeholder:text-zinc-500 focus:ring-2 focus:ring-emerald-500"
                aria-label="Message to Commander agent"
              />
              <button type="submit" disabled={busy} className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold hover:bg-emerald-500 disabled:opacity-50">
                <Send className="h-4 w-4" /> Ask
              </button>
            </form>
          </section>
        </aside>
      </main>

      {/* ---------- bottom: missions + alerts ---------- */}
      <section className="grid gap-3 lg:grid-cols-12">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 lg:col-span-8" aria-label="Missions">
          <h2 className="border-b border-zinc-800 px-4 py-2.5 text-sm font-semibold uppercase tracking-wide text-zinc-300">
            Missions <span className="text-zinc-500">({k.missions_active} active · {k.missions_delivered} delivered)</span>
          </h2>
          <div className="rs-scroll max-h-64 overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-zinc-900 text-xs uppercase text-zinc-500">
                <tr>
                  <th className="px-4 py-2">Mission</th><th className="px-2 py-2">Vehicle</th>
                  <th className="px-2 py-2">Route</th><th className="px-2 py-2">Load</th>
                  <th className="px-2 py-2">Status</th><th className="px-2 py-2">Risk</th><th className="px-2 py-2">ETA</th>
                </tr>
              </thead>
              <tbody>
                {[...state.missions].reverse().slice(0, 40).map(mt => (
                  <tr key={mt.id} className="border-t border-zinc-800/70">
                    <td className="px-4 py-2 font-mono text-xs">{mt.id}</td>
                    <td className="px-2 py-2 whitespace-nowrap">{mt.vehicle_name}</td>
                    <td className="px-2 py-2 text-xs text-zinc-400">{mt.supplier_name} → {mt.shelter_name}</td>
                    <td className="px-2 py-2 text-xs text-zinc-300">{Object.entries(mt.items).map(([i, q]) => `${q} ${i}`).join(", ")}</td>
                    <td className="px-2 py-2"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[mt.status] || "bg-zinc-500/20 text-zinc-300"}`}>{mt.status}</span></td>
                    <td className={`px-2 py-2 font-semibold ${mt.route.risk_score >= 0.5 ? "text-red-400" : mt.route.risk_score >= 0.25 ? "text-amber-400" : "text-emerald-400"}`}>{mt.route.risk_score.toFixed(2)}</td>
                    <td className="px-2 py-2 text-xs text-zinc-300">{mt.status === "delivered" ? `${mt.delivered_after_min} min ✓` : `~${Math.max(0, Math.round(mt.route.eta_min - mt.route.eta_min * (mt.dist_along_km / Math.max(0.1, mt.route_length_km))))} min`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 lg:col-span-4" aria-label="Alerts and SITREPs">
          <h2 className="flex items-center gap-1.5 border-b border-zinc-800 px-4 py-2.5 text-sm font-semibold uppercase tracking-wide text-zinc-300">
            <AlertTriangle className="h-4 w-4 text-amber-400" /> Alerts
          </h2>
          <ul className="rs-scroll max-h-40 space-y-1.5 overflow-y-auto p-3 text-sm">
            {state.alerts.map(a => (
              <li key={a.id} className={`rounded-lg px-2.5 py-1.5 ${a.level === "critical" ? "bg-red-500/15 text-red-200" : a.level === "warning" ? "bg-amber-500/15 text-amber-200" : "bg-zinc-800 text-zinc-300"}`}>{a.message}</li>
            ))}
            {state.alerts.length === 0 && <li className="text-zinc-500">No active alerts.</li>}
          </ul>
          {state.sitreps[0] && (
            <div className="border-t border-zinc-800 p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">Latest SITREP</h3>
              <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-zinc-300">{state.sitreps[0].body}</p>
            </div>
          )}
        </div>
      </section>

      {/* ---------- scenario drawer ---------- */}
      {showControls && (
        <div className="fixed inset-y-0 right-0 z-50 flex w-80 max-w-[92vw] flex-col border-l border-zinc-800 bg-zinc-950 shadow-2xl" role="dialog" aria-label="Scenario controls">
          <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
            <h2 className="font-semibold">Scenario Controls</h2>
            <button onClick={() => setShowControls(false)} aria-label="Close controls" className="rounded p-1 hover:bg-zinc-800"><X className="h-5 w-5" /></button>
          </div>
          <div className="rs-scroll flex-1 space-y-4 overflow-y-auto p-4">
            <p className="text-xs text-zinc-400">Demo director&apos;s panel. Every action flows through the agent bus — watch the Swarm Feed react.</p>
            <div className="space-y-2">
              <button className={btn} disabled={!live} onClick={() => post("/scenario/incident")}><PlusCircle className="h-4 w-4 text-emerald-400" /> Create / re-plan incident</button>
              <button className={btn} disabled={!live} onClick={() => post("/scenario/rain")}><CloudLightning className="h-4 w-4 text-sky-400" /> Inject heavy rain (75 mm/hr)</button>
              {state.road_segments.map(seg => {
                const blocked = state.blockages.some(b => b.name === seg.name && b.active);
                return (
                  <button key={seg.id} className={btn} disabled={!live || blocked}
                    onClick={() => post("/scenario/road", { road_id: seg.id })}>
                    <Ban className="h-4 w-4 text-red-400" /> Block {seg.name}{blocked ? " (blocked)" : ""}
                  </button>
                );
              })}
            </div>
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">Take a supplier offline</h3>
              <div className="space-y-1.5">
                {state.suppliers.map(s => (
                  <button key={s.id} disabled={!live || !s.online} onClick={() => post("/scenario/supplier", { supplier_id: s.id })}
                    className="flex w-full items-center justify-between rounded-lg bg-zinc-800 px-3 py-1.5 text-sm hover:bg-zinc-700 disabled:opacity-40">
                    <span className={s.online ? "" : "text-red-300 line-through"}>{s.name}</span>
                    <span className="text-xs text-zinc-500">{s.online ? "take offline" : "offline"}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-400">Simulation speed (sim-min / sec)</h3>
              <div className="flex gap-1.5">
                {[1, 3, 6, 12, 30].map(v => (
                  <button key={v} disabled={!live} onClick={() => post("/scenario/speed", { sim_speed: v })}
                    className={`flex-1 rounded-lg py-1.5 text-sm font-semibold ${m.sim_speed === v ? "bg-emerald-600" : "bg-zinc-800 hover:bg-zinc-700"}`}>{v}×</button>
                ))}
              </div>
            </div>
            <label className="flex cursor-pointer items-center justify-between rounded-lg bg-zinc-800 px-3 py-2 text-sm">
              <span>Human-in-the-loop approvals</span>
              <input type="checkbox" checked={m.hitl} disabled={!live} className="h-4 w-4 accent-emerald-500"
                onChange={e => post("/scenario/hitl", { hitl: e.target.checked })} />
            </label>
            <p className="text-xs text-zinc-500">With HITL on, reroutes pause ~2s as Commander approval requests (try typing “veto reroute” in chat).</p>
            <button className={`${btn} border border-red-900`} disabled={!live} onClick={() => post("/scenario/reset")}><RotateCcw className="h-4 w-4 text-red-400" /> Reset demo scenario</button>
            {!live && <p className="rounded-lg bg-red-500/15 p-2.5 text-xs text-red-200">Backend unreachable — controls disabled. Start it: <code className="font-mono">cd backend; uvicorn app.main:app --port 8000</code></p>}
          </div>
        </div>
      )}
    </div>
  );
}

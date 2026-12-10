"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Activity, AlertTriangle, Ban, CloudLightning, Contrast, PackageCheck, Play,
  PlusCircle, RotateCcw, ShieldAlert, SlidersHorizontal, Square, Truck, Users, X,
} from "lucide-react";
import type { State } from "@/lib/types";
import { MOCK_STATE } from "@/lib/mock";
import { NeedsPanel } from "@/components/NeedsPanel";
import { SwarmFeed } from "@/components/SwarmFeed";
import { ApprovalCard } from "@/components/ApprovalCard";
import { MissionsTable } from "@/components/MissionsTable";
import { ImpactPanel } from "@/components/ImpactPanel";
import { MapDataTable } from "@/components/MapDataTable";

const MapView = dynamic(() => import("@/components/MapView"), { ssr: false });
<<<<<<< HEAD
const API = process.env.NEXT_PUBLIC_API_URL || "/api";
=======
const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
>>>>>>> b425c983e2eec9f92d8d8260eeba25f3d1854046

interface ChatLine { role: "you" | "commander"; text: string }

function Skeleton() {
  return (
    <div className="mx-auto flex min-h-screen max-w-[1600px] flex-col gap-3 p-3" aria-busy="true" aria-label="Loading ReliefSwarm dashboard">
      <div className="h-16 animate-pulse rounded-xl bg-zinc-800/70" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {[0, 1, 2, 3, 4].map(i => <div key={i} className="h-20 animate-pulse rounded-xl bg-zinc-800/70" />)}
      </div>
      <div className="grid gap-3 lg:grid-cols-12">
        <div className="h-96 animate-pulse rounded-xl bg-zinc-800/70 lg:col-span-3" />
        <div className="h-96 animate-pulse rounded-xl bg-zinc-800/70 lg:col-span-6" />
        <div className="h-96 animate-pulse rounded-xl bg-zinc-800/70 lg:col-span-3" />
      </div>
      <p className="text-center text-sm text-zinc-300">Connecting to the swarm…</p>
    </div>
  );
}

export default function Dashboard() {
  const [state, setState] = useState<State | null>(null);
  const [everConnected, setEverConnected] = useState(false);
  const [live, setLive] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const [horizon, setHorizon] = useState(0);
  const [highContrast, setHighContrast] = useState(false);
  const [chat, setChat] = useState<ChatLine[]>([
    { role: "commander", text: 'Commander online. Ask me things like "Which shelters are low on water?" or order "Prioritise medicine for Shelter 3".' },
  ]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [demoCaption, setDemoCaption] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const demoAbort = useRef(false);
  const demoRunning = useRef(false);
  const lastAnnounced = useRef("");

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(t => (t === msg ? null : t)), 4000);
  }, []);

  const poll = useCallback(async () => {
    try {
      const r = await fetch(`${API}/state`, { cache: "no-store" });
      if (!r.ok) throw new Error("bad state");
      setState((await r.json()) as State);
      setLive(true);
      setEverConnected(true);
    } catch {
      setLive(false);
      setEverConnected(prev => {
        if (!prev) setState(cur => cur ?? MOCK_STATE); // bundled fallback only until first connect
        return prev;
      });
    }
  }, []);

  useEffect(() => {
    poll();
    const id = setInterval(poll, 1500);
    return () => clearInterval(id);
  }, [poll]);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chat]);

  // Throttled screen-reader announcements (polite, max 1 per 15s, only on change)
  useEffect(() => {
    const id = setInterval(() => {
      if (!state) return;
      const latest = state.messages[state.messages.length - 1];
      if (!latest) return;
      const text = `Latest swarm update: ${latest.from_agent} — ${latest.type}. ${latest.reasoning.slice(0, 140)}`;
      if (text !== lastAnnounced.current) {
        lastAnnounced.current = text;
        setAnnouncement(text);
      }
    }, 15000);
    return () => clearInterval(id);
  }, [state]);

  // Scenario drawer: focus trap + Escape close + focus restore
  useEffect(() => {
    if (!showControls) return;
    const root = drawerRef.current;
    const focusables = () =>
      Array.from(root?.querySelectorAll<HTMLElement>("button:not([disabled]), [href], input:not([disabled]), select, textarea") ?? []);
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setShowControls(false); return; }
      if (e.key !== "Tab") return;
      const f = focusables();
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      triggerRef.current?.focus();
    };
  }, [showControls]);

  const postRaw = useCallback(async (path: string, body?: unknown): Promise<boolean> => {
    try {
      const r = await fetch(`${API}${path}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      poll();
      return r.ok;
    } catch { return false; }
  }, [poll]);

  const post = useCallback(async (path: string, body?: unknown, label?: string) => {
    if (!live && !everConnected) { showToast("Backend unreachable — start the FastAPI service on port 8000."); return; }
    const ok = await postRaw(path, body);
    showToast(ok ? (label ?? "Done.") : "Request failed — backend may be unreachable.");
  }, [live, everConnected, postRaw, showToast]);

  const sendChat = async (preset?: string) => {
    const text = (preset ?? draft).trim();
    if (!text || busy) return;
    if (!preset) setDraft("");
    setChat(c => [...c, { role: "you", text }]);
    setBusy(true);
    try {
      const r = await fetch(`${API}/chat`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text }),
      });
      const d = await r.json();
      setChat(c => [...c, { role: "commander", text: d.reply || "No reply." }]);
      setLive(true); setEverConnected(true);
    } catch {
      setChat(c => [...c, { role: "commander", text: "Commander is unreachable (backend offline) — showing last synced/bundled data. Start the backend: cd backend && uvicorn app.main:app --port 8000" }]);
      showToast("Commander unreachable — backend offline.");
    } finally { setBusy(false); }
  };

  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

  const stopDemo = () => { demoAbort.current = true; setDemoCaption(null); demoRunning.current = false; };

  const playDemo = async () => {
    if (demoRunning.current) return;
    demoRunning.current = true;
    demoAbort.current = false;
    const step = async (caption: string, action: (() => Promise<unknown>) | null, wait: number) => {
      if (demoAbort.current) return false;
      setDemoCaption(caption);
      if (action) await action();
      await sleep(wait);
      return !demoAbort.current;
    };
    const ok = (a: () => Promise<unknown>) => a;
    if (await step("Demo 1/6 — Flood in the river belt: 7,390 people need food, water, medicine and blankets. Resetting the scenario; watch the swarm plan without any human clicks.",
      ok(() => postRaw("/scenario/reset")), 6000) &&
      await step("Demo 2/6 — Vehicles are already rolling: suppliers allocated, routes safety-scored, assignments optimised (see the score chips in the missions table). Try the forecast slider above the map: +2h/+4h/+6h preview.",
        () => { setHorizon(6); return sleep(3500); }, 4500) &&
      await step("Demo 3/6 — Heavy Rain Event! Weather alert → Commander orders a re-check → Route Planner flags unsafe routes → Dispatch reroutes. Watch the Swarm Feed and the KPIs.",
        ok(() => postRaw("/scenario/rain")), 10000) &&
      await step("Demo 4/6 — The causeway floods shut. Routes through it are re-planned around the red segment.",
        ok(() => postRaw("/scenario/road", { road_id: "causeway" })), 8000) &&
      await step("Demo 5/6 — Coordinators just ask questions in plain language:",
        ok(() => sendChat("Which shelters are low on water?")), 6000)) {
      setHorizon(0);
      setDemoCaption("Demo 6/6 — Every decision explained, every route safer. Routes re-planned and unsafe routes avoided are counting up top. Press Stop to end the guided demo.");
      await sleep(9000);
    }
    setHorizon(0);
    setDemoCaption(null);
    demoRunning.current = false;
  };

  if (!state) return <Skeleton />;

  const k = state.kpis, m = state.meta;
  const degraded: string[] = [];
  if (m.llm === "mock") degraded.push("LLM: offline mock");
  if (m.weather === "simulated") degraded.push("Weather: simulated");
  if (m.routing === "fallback") degraded.push("Routing: fallback");
  const simTime = `${Math.floor(m.sim_minutes / 60)}h ${String(m.sim_minutes % 60).padStart(2, "0m")}`;
  const fc2 = state.forecast.find(f => f.horizon_h === 2);
  const btn = "flex min-h-[44px] w-full items-center gap-2 rounded-lg bg-zinc-800 px-3 py-2 text-sm font-medium text-zinc-100 hover:bg-zinc-700 disabled:opacity-40";

  return (
    <div className={highContrast ? "rs-hc" : undefined}>
      <div className="mx-auto flex min-h-screen max-w-[1600px] flex-col gap-3 p-3">
        {/* ---------- header ---------- */}
        <header className="flex flex-wrap items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-700" aria-hidden="true">
              <Truck className="h-5 w-5 text-white" />
            </span>
            <div>
              <h1 className="text-lg font-bold leading-tight">ReliefSwarm</h1>
              <p className="text-xs text-zinc-300">{state.incident.title} · {state.incident.region_name}</p>
            </div>
          </div>
          <nav aria-label="Primary" className="ml-2 flex items-center gap-2">
            <Link href="/driver" className="flex min-h-[44px] items-center rounded-lg bg-zinc-800 px-3 py-2 text-sm font-semibold text-zinc-100 hover:bg-zinc-700">
              Driver View
            </Link>
            <button type="button" onClick={() => (demoCaption ? stopDemo() : playDemo())} aria-pressed={!!demoCaption}
              className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-violet-700 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-600">
              {demoCaption ? <Square className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
              {demoCaption ? "Stop Demo" : "Demo Mode"}
            </button>
          </nav>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 rounded-full bg-zinc-800 px-3 py-1.5 text-xs text-zinc-100" role="status" aria-label="Backend connection status">
              <span className={`h-2.5 w-2.5 rounded-full rs-live-dot ${live ? "bg-emerald-400" : everConnected ? "bg-amber-400" : "bg-red-400"}`} aria-hidden="true" />
              {live ? `Live · T+${simTime}` : everConnected ? "Reconnecting… showing last synced data" : "Offline demo data (bundled)"}
            </span>
            <span className="rounded-full bg-zinc-800 px-3 py-1.5 text-xs text-zinc-300">
              Backend: {m.llm} LLM · {m.weather} weather · {m.routing} routing
            </span>
            {!live && everConnected ? (
              <span className="rounded-full bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200">Auto-reconnecting…</span>
            ) : degraded.length > 0 && live ? (
              <span className="rounded-full bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200">Degraded: {degraded.join(" · ")}</span>
            ) : live ? (
              <span className="rounded-full bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-200">All systems live</span>
            ) : null}
            <span className={`rounded-full px-3 py-1.5 text-xs font-semibold ${m.hitl ? "bg-violet-500/25 text-violet-100" : "bg-zinc-800 text-zinc-200"}`}>
              Human-in-the-loop {m.hitl ? "ON" : "OFF"}
            </span>
            <button type="button" onClick={() => setHighContrast(h => !h)} aria-pressed={highContrast} aria-label="Toggle high contrast"
              className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-2 text-sm text-zinc-100 hover:bg-zinc-700">
              <Contrast className="h-4 w-4" aria-hidden="true" /> Contrast
            </button>
            <button type="button" ref={triggerRef} onClick={() => setShowControls(s => !s)} aria-expanded={showControls} aria-haspopup="dialog"
              className="flex min-h-[44px] items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-600">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> Scenario Controls
            </button>
          </div>
        </header>

        {/* ---------- KPIs ---------- */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-5" aria-label="Key performance indicators">
          {[
            { icon: Users, label: "People served (≥80% needs)", value: `${k.people_served.toLocaleString()} / ${k.population_total.toLocaleString()}` },
            { icon: PackageCheck, label: "Supplies delivered", value: `${k.supplies_delivered.toLocaleString()} / ${k.supplies_needed.toLocaleString()}` },
            { icon: Activity, label: "Avg delivery time", value: k.avg_delivery_min ? `${k.avg_delivery_min} sim-min` : "—" },
            { icon: RotateCcw, label: "Routes re-planned", value: String(k.routes_replanned) },
            { icon: ShieldAlert, label: "Unsafe routes avoided", value: String(k.unsafe_avoided) },
          ].map(({ icon: Icon, label, value }) => (
            <div key={label} className="rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-3">
              <div className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-zinc-300">
                <Icon className="h-4 w-4 text-emerald-400" aria-hidden="true" />{label}
              </div>
              <div className="mt-1 text-xl font-bold">{value}</div>
            </div>
          ))}
        </section>

        {/* ---------- main row ---------- */}
        <main id="main-content" className="grid gap-3 lg:grid-cols-12">
          <aside className="space-y-3 lg:col-span-3" aria-label="Needs, weather and suppliers">
            <NeedsPanel state={state} />
            {fc2 && (
              <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" aria-labelledby="fc-h">
                <h2 id="fc-h" className="text-sm font-semibold uppercase tracking-wide text-zinc-100">Forecast +2h segment risk</h2>
                <ul className="mt-2 space-y-1 text-sm text-zinc-200">
                  {fc2.segments.map(sg => (
                    <li key={sg.id} className="flex items-center justify-between gap-2">
                      <span>{sg.name}</span>
                      <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${sg.risk >= 0.75 ? "bg-red-500/25 text-red-100" : sg.risk >= 0.5 ? "bg-orange-500/25 text-orange-100" : sg.risk >= 0.3 ? "bg-amber-500/25 text-amber-100" : "bg-sky-500/25 text-sky-100"}`}>
                        {sg.label} {sg.risk.toFixed(2)}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1.5 text-xs text-zinc-400">Forecast Agent: rainfall + elevation + river proximity. ≥0.80 triggers proactive rerouting.</p>
              </section>
            )}
          </aside>

          <section className="lg:col-span-6" aria-labelledby="map-h">
            <h2 id="map-h" className="sr-only">Live operations map</h2>
            <div className="mb-2 flex flex-wrap items-center gap-2" role="group" aria-label="Forecast time slider">
              <span className="text-xs font-semibold uppercase tracking-wide text-zinc-300">Forecast preview:</span>
              {[0, 2, 4, 6].map(h => (
                <button key={h} type="button" onClick={() => setHorizon(h)} aria-pressed={horizon === h}
                  className={`min-h-[44px] rounded-lg px-3 py-2 text-sm font-semibold ${horizon === h ? "bg-purple-700 text-white" : "bg-zinc-800 text-zinc-100 hover:bg-zinc-700"}`}>
                  {h === 0 ? "Now" : `+${h}h`}
                </button>
              ))}
              {horizon > 0 && <span className="text-xs text-purple-300">Dashed purple circles = predicted hazard zones</span>}
            </div>
            <div className="h-[420px] overflow-hidden rounded-xl border border-zinc-800 lg:h-full lg:min-h-[560px]">
              <MapView state={state} horizon={horizon} />
            </div>
            <ul className="mt-2 grid gap-1 px-1 text-xs text-zinc-300 sm:grid-cols-2" aria-label="Map legend">
              <li><strong className="text-zinc-100">Numbered badge</strong> = shelter (number; colour = worst-item fulfilment: green ≥80%, amber ≥40%, red &lt;40%)</li>
              <li><strong className="text-zinc-100">Letter badge</strong> = vehicle (T truck · V van · X 4×4 · B boat; grey = idle)</li>
              <li><strong className="text-zinc-100">W/ ⛔</strong> = supplier warehouse (⛔/grey = offline) · <strong className="text-zinc-100">Red thick line ⛔</strong> = blocked road</li>
              <li><strong className="text-zinc-100">Coloured circle</strong> = hazard zone (label in popup: Low/Moderate/High/Critical) · <strong className="text-purple-300">dashed purple</strong> = forecast zone</li>
            </ul>
            <p className="mt-1 px-1 text-xs text-zinc-400">Keyboard/screen-reader users: use the Map data (text alternative) table below — it carries the same information as the markers.</p>
          </section>

          <aside className="flex flex-col gap-3 lg:col-span-3" aria-label="Swarm activity and commander chat">
            {state.meta.pending_details && (
              <ApprovalCard details={state.meta.pending_details}
                onDecide={d => post("/scenario/decision", { decision: d, mission_id: state.meta.pending_details?.mission_id }, d === "approve" ? "Approved." : "Rejected.")} />
            )}
            <SwarmFeed messages={state.messages} />
            <section className="rounded-xl border border-zinc-800 bg-zinc-900/70" aria-labelledby="chat-h">
              <h2 id="chat-h" className="border-b border-zinc-800 px-4 py-2.5 text-sm font-semibold text-zinc-100">Commander Chat</h2>
              <div className="rs-scroll max-h-44 space-y-2 overflow-y-auto p-3">
                {chat.map((c, i) => (
                  <div key={i} className={c.role === "you" ? "text-right" : "text-left"}>
                    <p className={`inline-block max-w-[92%] whitespace-pre-line rounded-lg px-2.5 py-1.5 text-sm ${c.role === "you" ? "bg-emerald-700 text-white" : "bg-zinc-800 text-zinc-100"}`}>{c.text}</p>
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>
              <form className="flex gap-2 border-t border-zinc-800 p-2.5" onSubmit={e => { e.preventDefault(); sendChat(); }}>
                <label htmlFor="commander-chat" className="sr-only">Message to Commander agent</label>
                <input id="commander-chat" value={draft} onChange={e => setDraft(e.target.value)}
                  placeholder='e.g. "Which shelters are low on water?"'
                  className="min-w-0 flex-1 rounded-lg bg-zinc-800 px-3 py-2 text-sm outline-none placeholder:text-zinc-400 focus:ring-2 focus:ring-emerald-500" />
                <button type="submit" disabled={busy} aria-label="Send message to Commander"
                  className="flex min-h-[44px] items-center gap-1 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-50">
                  Ask
                </button>
              </form>
            </section>
          </aside>
        </main>

        <MapDataTable state={state} />

        {/* ---------- bottom: missions + alerts/SMS ---------- */}
        <section className="grid gap-3 lg:grid-cols-12">
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 lg:col-span-8" aria-labelledby="missions-h">
            <h2 id="missions-h" className="border-b border-zinc-800 px-4 py-2.5 text-sm font-semibold uppercase tracking-wide text-zinc-100">
              Missions <span className="text-zinc-400">({k.missions_active} active · {k.missions_delivered} delivered · hover score for breakdown)</span>
            </h2>
            <MissionsTable missions={state.missions} />
          </div>

          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 lg:col-span-4" aria-labelledby="alerts-h">
            <h2 id="alerts-h" className="flex items-center gap-1.5 border-b border-zinc-800 px-4 py-2.5 text-sm font-semibold uppercase tracking-wide text-zinc-100">
              <AlertTriangle className="h-4 w-4 text-amber-400" aria-hidden="true" /> Alerts
            </h2>
            <ul className="rs-scroll max-h-40 space-y-1.5 overflow-y-auto p-3 text-sm">
              {state.alerts.map(a => (
                <li key={a.id} className={`rounded-lg px-2.5 py-1.5 ${a.level === "critical" ? "bg-red-500/15 text-red-100" : a.level === "warning" ? "bg-amber-500/15 text-amber-100" : "bg-zinc-800 text-zinc-200"}`}>{a.message}</li>
              ))}
              {state.alerts.length === 0 && <li className="text-zinc-400">No active alerts.</li>}
            </ul>
            <div className="border-t border-zinc-800 p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-300">Field alerts (SMS / WhatsApp)</h3>
              <ul className="rs-scroll mt-1 max-h-36 space-y-1.5 overflow-y-auto text-xs text-zinc-200">
                {state.sms_log.map((s, i) => (
                  <li key={i} className="rounded-lg bg-zinc-800/70 px-2.5 py-1.5">
                    <span className="font-bold text-teal-300">{s.channel}</span> → {s.to}: {s.body}
                  </li>
                ))}
                {state.sms_log.length === 0 && <li className="text-zinc-400">No field alerts sent yet.</li>}
              </ul>
            </div>
            {state.sitreps[0] && (
              <div className="border-t border-zinc-800 p-3">
                <h3 className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-zinc-300">
                  Latest SITREP
                  <button type="button" onClick={() => window.print()} className="min-h-[44px] rounded-lg bg-zinc-800 px-3 py-2 text-xs font-bold text-zinc-100 hover:bg-zinc-700">
                    Export SITREP (PDF)
                  </button>
                </h3>
                <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-zinc-200">{state.sitreps[0].body}</p>
              </div>
            )}
          </div>
        </section>

        <ImpactPanel kpis={k} />

        <footer className="rounded-xl border border-zinc-800 bg-zinc-900/70 px-4 py-3 text-xs text-zinc-400">
          ReliefSwarm demo · simulated fleet (GPS-ready interface) · weather: {state.weather.source} · routing: {m.routing} ·
          crowd reports received: {state.crowd_reports.length} ·
          <Link href="/driver" className="ml-1 font-semibold text-emerald-300 underline">Driver View &amp; crowd reports</Link>
        </footer>
      </div>

      {/* ---------- scenario drawer ---------- */}
      {showControls && (
        <div ref={drawerRef} className="fixed inset-y-0 right-0 z-50 flex w-80 max-w-[92vw] flex-col border-l border-zinc-800 bg-zinc-950 shadow-2xl"
          role="dialog" aria-modal="true" aria-labelledby="controls-h">
          <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
            <h2 id="controls-h" className="font-semibold">Scenario Controls</h2>
            <button type="button" onClick={() => setShowControls(false)} aria-label="Close scenario controls"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg hover:bg-zinc-800">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <div className="rs-scroll flex-1 space-y-4 overflow-y-auto p-4">
            <p className="text-xs text-zinc-300">Demo director&apos;s panel. Every action flows through the agent bus — watch the Swarm Feed react.</p>
            <div className="space-y-2">
              <button type="button" className={btn} disabled={!live} onClick={() => post("/scenario/incident", undefined, "Incident re-planned.")}>
                <PlusCircle className="h-4 w-4 text-emerald-400" aria-hidden="true" /> Create / re-plan incident
              </button>
              <button type="button" className={btn} disabled={!live} onClick={() => post("/scenario/rain", undefined, "Heavy Rain Event injected — watch the swarm react.")}>
                <CloudLightning className="h-4 w-4 text-sky-400" aria-hidden="true" /> ⚡ Heavy Rain Event (75 mm/hr)
              </button>
              <button type="button" className={btn} disabled={!live} onClick={() => post("/scenario/shelter", undefined, "Shelter 7 added with urgent needs.")}>
                <PlusCircle className="h-4 w-4 text-amber-400" aria-hidden="true" /> Add urgent shelter (Shelter 7)
              </button>
              {state.road_segments.map(seg => {
                const blocked = state.blockages.some(b => b.name === seg.name && b.active);
                return (
                  <button type="button" key={seg.id} className={btn} disabled={!live || blocked}
                    onClick={() => post("/scenario/road", { road_id: seg.id }, `${seg.name} blocked.`)}>
                    <Ban className="h-4 w-4 text-red-400" aria-hidden="true" /> Block {seg.name}{blocked ? " (already blocked)" : ""}
                  </button>
                );
              })}
            </div>
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-300">Take a supplier offline (swarm re-sources)</h3>
              <div className="space-y-1.5">
                {state.suppliers.map(s => (
                  <button type="button" key={s.id} disabled={!live || !s.online}
                    onClick={() => post("/scenario/supplier", { supplier_id: s.id }, `${s.name} offline — re-sourcing.`)}
                    className="flex min-h-[44px] w-full items-center justify-between rounded-lg bg-zinc-800 px-3 py-2 text-sm hover:bg-zinc-700 disabled:opacity-40">
                    <span className={s.online ? "" : "text-red-300 line-through"}>{s.name}</span>
                    <span className="text-xs text-zinc-400">{s.online ? "take offline" : "offline"}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-300" id="speed-h">Simulation speed (sim-min / sec)</h3>
              <div className="flex gap-1.5" role="group" aria-labelledby="speed-h">
                {[1, 3, 6, 12, 30].map(v => (
                  <button type="button" key={v} disabled={!live} onClick={() => post("/scenario/speed", { sim_speed: v }, `Simulation speed ${v}×.`)}
                    aria-pressed={m.sim_speed === v}
                    className={`min-h-[44px] flex-1 rounded-lg py-2 text-sm font-semibold ${m.sim_speed === v ? "bg-emerald-700 text-white" : "bg-zinc-800 hover:bg-zinc-700"}`}>{v}×</button>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-lg bg-zinc-800 px-3 py-2">
              <label htmlFor="hitl-toggle" className="text-sm font-medium text-zinc-100">Human-in-the-loop approvals</label>
              <input id="hitl-toggle" type="checkbox" checked={m.hitl} disabled={!live} aria-label="Human in the loop approvals"
                className="h-6 w-6 shrink-0 accent-emerald-500"
                onChange={e => post("/scenario/hitl", { hitl: e.target.checked }, e.target.checked ? "HITL on — approvals required." : "HITL off — fully autonomous.")} />
            </div>
            <p className="text-xs text-zinc-400">With HITL on, reroutes and large orders appear as Approve/Reject cards with reasoning and confidence.</p>
            <button type="button" className={`${btn} border border-red-900`} disabled={!live} onClick={() => post("/scenario/reset", undefined, "Demo reset.")}>
              <RotateCcw className="h-4 w-4 text-red-400" aria-hidden="true" /> Reset demo scenario
            </button>
            {!live && <p className="rounded-lg bg-red-500/15 p-2.5 text-xs text-red-100">Backend unreachable — controls disabled. Start it: <code className="font-mono">cd backend; uvicorn app.main:app --port 8000</code></p>}
          </div>
        </div>
      )}

      {/* Demo Mode caption bar */}
      {demoCaption && (
        <div className="fixed inset-x-0 bottom-0 z-40 flex justify-center p-3" role="status" aria-label="Demo narration">
          <div className="flex max-w-3xl items-center gap-3 rounded-xl border border-violet-500/60 bg-zinc-950/95 px-4 py-3 shadow-2xl">
            <p className="text-sm font-medium text-zinc-50">{demoCaption}</p>
            <button type="button" onClick={stopDemo} aria-label="Stop guided demo"
              className="flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg bg-violet-700 px-3 py-2 text-sm font-bold text-white hover:bg-violet-600">
              <Square className="h-4 w-4" aria-hidden="true" /> Stop
            </button>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div role="status" className="fixed bottom-4 left-4 z-[60] max-w-sm rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm text-zinc-50 shadow-2xl">
          {toast}
        </div>
      )}

      {/* Throttled screen-reader announcer */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</div>

      {/* Print-only SITREP (Export as PDF via browser print) */}
      <div id="print-sitrep" aria-hidden="true">
        <h1>ReliefSwarm SITREP</h1>
        <p>{state.incident.title} · {state.incident.region_name} · Generated {new Date().toLocaleString()}</p>
        <pre>{state.sitreps[0]?.body ?? "No SITREP yet."}</pre>
        <p>Supplies delivered: {k.supplies_delivered.toLocaleString()} / {k.supplies_needed.toLocaleString()} ·
          People served: {k.people_served.toLocaleString()} · Routes re-planned: {k.routes_replanned} ·
          Unsafe routes avoided: {k.unsafe_avoided}</p>
      </div>
    </div>
  );
}

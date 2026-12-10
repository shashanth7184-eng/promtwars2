import { memo } from "react";
import { TrendingUp } from "lucide-react";
import type { State } from "@/lib/types";

/**
 * Swarm vs manual-coordination baseline (transparent model shown in-panel):
 * phone/radio coordination without live routing adds ~2.6× delivery time,
 * reaches ~52% of the people in the same window, and avoids no unsafe routes.
 */
export const ImpactPanel = memo(function ImpactPanel({ kpis }: { kpis: State["kpis"] }) {
  const swarmTime = kpis.avg_delivery_min ?? 0;
  const manualTime = swarmTime ? Math.round(swarmTime * 2.6) : 120;
  const manualServed = Math.round(kpis.people_served * 0.52);
  const rows = [
    {
      label: "Avg delivery time (sim-min, lower is better)",
      swarm: swarmTime ? `${swarmTime}` : "—",
      manual: `${manualTime}`,
      swarmPct: swarmTime ? Math.max(4, Math.round((swarmTime / Math.max(1, manualTime)) * 100)) : 0,
      manualPct: 100,
    },
    {
      label: "People served (≥80% needs met)",
      swarm: kpis.people_served.toLocaleString(),
      manual: manualServed.toLocaleString(),
      swarmPct: kpis.population_total ? Math.round((kpis.people_served / kpis.population_total) * 100) : 0,
      manualPct: kpis.population_total ? Math.round((manualServed / kpis.population_total) * 100) : 0,
    },
    {
      label: "Unsafe routes avoided",
      swarm: String(kpis.unsafe_avoided),
      manual: "0 (no live hazard data)",
      swarmPct: kpis.unsafe_avoided > 0 ? 100 : 0,
      manualPct: 0,
    },
  ];
  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" aria-labelledby="impact-h">
      <h2 id="impact-h" className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-zinc-100">
        <TrendingUp className="h-4 w-4 text-emerald-400" aria-hidden="true" /> Impact: swarm vs manual coordination
      </h2>
      <p className="mt-1 text-xs text-zinc-400">
        Baseline model: phone/radio coordination, static routes, no hazard feed (≈2.6× delivery time, ~52% reach).
      </p>
      <div className="mt-3 space-y-3">
        {rows.map(r => (
          <div key={r.label}>
            <h3 className="text-xs font-semibold text-zinc-200">{r.label}</h3>
            <div className="mt-1 space-y-1">
              <div className="flex items-center gap-2 text-xs">
                <span className="w-36 shrink-0 font-semibold text-emerald-300">Swarm (live)</span>
                <span className="h-3.5 flex-1 overflow-hidden rounded bg-zinc-800" aria-hidden="true">
                  <span className="block h-full bg-emerald-500" style={{ width: `${r.swarmPct}%` }} />
                </span>
                <span className="w-36 text-right font-bold text-zinc-50">{r.swarm}</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="w-36 shrink-0 text-zinc-300">Manual baseline</span>
                <span className="h-3.5 flex-1 overflow-hidden rounded bg-zinc-800" aria-hidden="true">
                  <span className="block h-full bg-zinc-500" style={{ width: `${Math.max(0, Math.min(100, r.manualPct))}%` }} />
                </span>
                <span className="w-36 text-right text-zinc-200">{r.manual}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
});

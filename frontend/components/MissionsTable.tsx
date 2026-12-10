import { memo } from "react";
import type { Mission } from "@/lib/types";

export const STATUS_STYLE: Record<string, string> = {
  dispatched: "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/50",
  "in-transit": "bg-amber-500/20 text-amber-100 ring-1 ring-amber-400/50",
  confirmed: "bg-indigo-500/20 text-indigo-200 ring-1 ring-indigo-400/50",
  "awaiting-approval": "bg-violet-500/25 text-violet-100 ring-1 ring-violet-400/60",
  delivered: "bg-emerald-500/20 text-emerald-100 ring-1 ring-emerald-400/50",
  requested: "bg-zinc-500/20 text-zinc-200 ring-1 ring-zinc-400/40",
  rerouted: "bg-orange-500/20 text-orange-100 ring-1 ring-orange-400/50",
  failed: "bg-red-500/20 text-red-100 ring-1 ring-red-400/50",
};

const fmtScore = (m: Mission) =>
  m.assignment
    ? `Score ${m.assignment.score.toFixed(2)} · ETA w${m.assignment.breakdown.eta?.toFixed(2) ?? "?"} · risk w${m.assignment.breakdown.risk?.toFixed(2) ?? "?"} · fuel w${m.assignment.breakdown.fuel?.toFixed(2) ?? "?"} · fit w${m.assignment.breakdown.capacity_fit?.toFixed(2) ?? "?"}`
    : "Score not recorded";

/** Missions table with assignment-score chips (title carries the full breakdown). */
export const MissionsTable = memo(function MissionsTable({ missions }: { missions: Mission[] }) {
  const rows = [...missions].reverse().slice(0, 40);
  return (
    <div className="rs-scroll max-h-64 overflow-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Relief missions with vehicle, load, status, route risk and assignment score</caption>
        <thead className="sticky top-0 bg-zinc-900 text-xs uppercase text-zinc-300">
          <tr>
            <th scope="col" className="px-4 py-2">Mission</th>
            <th scope="col" className="px-2 py-2">Vehicle</th>
            <th scope="col" className="px-2 py-2">Route</th>
            <th scope="col" className="px-2 py-2">Load</th>
            <th scope="col" className="px-2 py-2">Status</th>
            <th scope="col" className="px-2 py-2">Risk</th>
            <th scope="col" className="px-2 py-2">Score</th>
            <th scope="col" className="px-2 py-2">ETA</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(mt => (
            <tr key={mt.id} className="border-t border-zinc-800/70">
              <td className="px-4 py-2 font-mono text-xs">{mt.id}</td>
              <td className="whitespace-nowrap px-2 py-2">{mt.vehicle_name}</td>
              <td className="px-2 py-2 text-xs text-zinc-300">
                {mt.supplier_name} → {mt.shelter_name}
              </td>
              <td className="px-2 py-2 text-xs text-zinc-200">
                {Object.entries(mt.items).map(([i, q]) => `${q} ${i}`).join(", ")}
              </td>
              <td className="px-2 py-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[mt.status] || "bg-zinc-500/20 text-zinc-200"}`}>
                  {mt.status}
                </span>
              </td>
              <td className={`px-2 py-2 font-semibold ${mt.route.risk_score >= 0.5 ? "text-red-300" : mt.route.risk_score >= 0.25 ? "text-amber-200" : "text-emerald-300"}`}>
                {mt.route.risk_score.toFixed(2)}
              </td>
              <td className="px-2 py-2">
                {mt.assignment ? (
                  <span className="cursor-help rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-xs text-emerald-200" title={fmtScore(mt)}>
                    {mt.assignment.score.toFixed(2)}
                  </span>
                ) : (
                  <span className="text-xs text-zinc-400">—</span>
                )}
              </td>
              <td className="px-2 py-2 text-xs text-zinc-200">
                {mt.status === "delivered"
                  ? `${mt.delivered_after_min} min ✓`
                  : `~${Math.max(0, Math.round(mt.route.eta_min * (1 - mt.dist_along_km / Math.max(0.1, mt.route_length_km))))} min`}
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={8} className="px-4 py-6 text-center text-sm text-zinc-400">
                No missions yet — Dispatch will create them once planning completes.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
});

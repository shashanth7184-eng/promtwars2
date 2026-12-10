import { memo } from "react";
import { ListOrdered } from "lucide-react";
import type { State } from "@/lib/types";

const sevLabel = (s: number) => (s >= 0.75 ? "Critical" : s >= 0.5 ? "High" : s >= 0.3 ? "Moderate" : "Low");

/** Text alternative to the map: same shelters/vehicles/hazards/blockages as lists. */
export const MapDataTable = memo(function MapDataTable({ state }: { state: State }) {
  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" aria-labelledby="mapdata-h">
      <h2 id="mapdata-h" className="flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-zinc-100">
        <ListOrdered className="h-4 w-4 text-sky-400" aria-hidden="true" /> Map data (text alternative)
      </h2>
      <div className="mt-2 grid gap-4 sm:grid-cols-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-300">Shelters (worst-item fulfilment)</h3>
          <ul className="mt-1 space-y-0.5 text-sm text-zinc-200">
            {state.shelters.map(sh => {
              const worst = Math.min(...Object.entries(sh.needs).map(([k, q]) => sh.delivered[k] / Math.max(1, q)));
              const [item] = Object.entries(sh.needs).sort((a, b) => sh.delivered[a[0]] / a[1] - sh.delivered[b[0]] / b[1])[0] ?? [];
              return (
                <li key={sh.id}>
                  <strong>{sh.name}</strong> — pop {sh.population.toLocaleString()}, lowest: {item} {Math.round(worst * 100)}%
                </li>
              );
            })}
          </ul>
        </div>
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-300">Vehicles</h3>
          <ul className="mt-1 space-y-0.5 text-sm text-zinc-200">
            {state.vehicles.map(v => (
              <li key={v.id}>
                <strong>{v.name}</strong> ({v.type}) — {v.status}, fuel {v.fuel.toFixed(0)}%, driver {v.driver}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-300">Hazard zones</h3>
          <ul className="mt-1 space-y-0.5 text-sm text-zinc-200">
            {state.hazard_zones.map(z => (
              <li key={z.id}>
                <strong>{z.name}</strong> — {sevLabel(z.severity)} (severity {z.severity.toFixed(2)}), radius {z.radius_km} km
              </li>
            ))}
            {state.hazard_zones.length === 0 && <li>None active.</li>}
          </ul>
        </div>
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-zinc-300">Blocked roads</h3>
          <ul className="mt-1 space-y-0.5 text-sm text-zinc-200">
            {state.blockages.filter(b => b.active).map(b => (
              <li key={b.id}>
                <strong>⛔ {b.name}</strong> — {b.reason}
              </li>
            ))}
            {state.blockages.filter(b => b.active).length === 0 && <li>None reported.</li>}
          </ul>
        </div>
      </div>
    </section>
  );
});

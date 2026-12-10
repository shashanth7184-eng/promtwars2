import { memo } from "react";
import { CloudRain } from "lucide-react";
import type { State } from "@/lib/types";

/** Left column: needs-vs-fulfilled bars, live weather + forecast, supplier status. */
export const NeedsPanel = memo(function NeedsPanel({ state }: { state: State }) {
  const w = state.weather;
  const updated = w.updated_at ? new Date(w.updated_at).toLocaleTimeString() : "—";
  return (
    <>
      <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" aria-labelledby="needs-h">
        <h2 id="needs-h" className="mb-3 text-sm font-semibold uppercase tracking-wide text-zinc-100">
          Needs vs fulfilled
        </h2>
        <div className="space-y-2.5">
          {state.items_progress.map(it => (
            <div key={it.item}>
              <div className="flex justify-between text-xs text-zinc-300">
                <span className="capitalize text-zinc-100">{it.item}</span>
                <span>
                  {it.delivered.toLocaleString()} / {it.needed.toLocaleString()} · {it.pct}%
                </span>
              </div>
              <div
                className="mt-1 h-2.5 overflow-hidden rounded-full bg-zinc-800"
                role="progressbar"
                aria-valuenow={Math.round(it.pct)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${it.item}: ${it.pct}% fulfilled`}
              >
                <div
                  className={`h-full rounded-full transition-all duration-700 ${
                    it.pct >= 80 ? "bg-emerald-500" : it.pct >= 40 ? "bg-amber-500" : "bg-red-500"
                  }`}
                  style={{ width: `${Math.min(100, it.pct)}%` }}
                />
              </div>
            </div>
          ))}
          {state.items_progress.length === 0 && <p className="text-sm text-zinc-300">No needs recorded yet.</p>}
        </div>
      </section>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" aria-labelledby="weather-h">
        <h2 id="weather-h" className="mb-2 flex items-center gap-1.5 text-sm font-semibold uppercase tracking-wide text-zinc-100">
          <CloudRain className="h-4 w-4 text-sky-400" aria-hidden="true" /> Weather · {w.source}
        </h2>
        <p className="text-sm text-zinc-200">
          {w.rain_mm_hr.toFixed(0)} mm/hr rain · {w.rain_24h_mm.toFixed(0)} mm/24h · wind {w.wind_kmh.toFixed(0)} km/h
        </p>
        <p className="mt-0.5 text-xs text-zinc-400">Last updated {updated} · source: {w.source}</p>
        <div className="mt-2 flex justify-between text-xs text-zinc-300">
          <span>Hazard score</span>
          <span className="font-bold text-zinc-100">{w.hazard_score.toFixed(2)}</span>
        </div>
        <div
          className="mt-1 h-2.5 rounded-full bg-zinc-800"
          role="progressbar"
          aria-valuenow={Math.round(w.hazard_score * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Hazard score ${w.hazard_score.toFixed(2)} of 1`}
        >
          <div
            className={`h-full rounded-full ${
              w.hazard_score >= 0.75 ? "bg-red-500" : w.hazard_score >= 0.5 ? "bg-orange-500" : w.hazard_score >= 0.3 ? "bg-amber-500" : "bg-sky-500"
            }`}
            style={{ width: `${w.hazard_score * 100}%` }}
          />
        </div>
        {w.forecast_hours && w.forecast_hours.length > 0 && (
          <div className="mt-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-300">Rain forecast (next hours)</h3>
            <ul className="mt-1 flex items-end gap-1" aria-label="Hourly rain forecast">
              {w.forecast_hours.slice(0, 8).map((f, i) => (
                <li key={i} className="flex flex-1 flex-col items-center gap-0.5">
                  <span className="text-[10px] text-zinc-400">{f.rain_mm.toFixed(0)}</span>
                  <span
                    className="w-full rounded-sm bg-sky-500/80"
                    style={{ height: `${4 + Math.min(36, f.rain_mm * 1.5)}px` }}
                    aria-hidden="true"
                  />
                  <span className="text-[10px] text-zinc-400">{f.t.replace(":00", "")}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4" aria-labelledby="suppliers-h">
        <h2 id="suppliers-h" className="mb-2 text-sm font-semibold uppercase tracking-wide text-zinc-100">Suppliers</h2>
        <ul className="space-y-1.5 text-sm">
          {state.suppliers.map(s => (
            <li key={s.id} className="flex items-center justify-between gap-2">
              <span className={s.online ? "text-zinc-200" : "text-red-300 line-through"}>{s.name}</span>
              <span className={`text-xs ${s.online ? "text-zinc-400" : "font-semibold text-red-300"}`}>
                {s.online ? `${(s.reliability * 100).toFixed(0)}% reliable` : "OFFLINE"}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
});

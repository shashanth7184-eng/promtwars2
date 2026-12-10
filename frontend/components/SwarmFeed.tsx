import { memo } from "react";
import { Bot } from "lucide-react";
import type { AgentMessage } from "@/lib/types";

export const AGENT_COLORS: Record<string, string> = {
  Commander: "bg-violet-500", WeatherMonitor: "bg-sky-500", RoutePlanner: "bg-amber-500",
  Dispatch: "bg-emerald-500", SupplierDiscovery: "bg-pink-500", FleetTracker: "bg-cyan-500",
  Comms: "bg-rose-500", ForecastAgent: "bg-purple-500", Simulator: "bg-slate-400",
  System: "bg-zinc-500", Operator: "bg-orange-500", CrowdReport: "bg-teal-500",
};
export const agentColor = (a: string) => AGENT_COLORS[a] || "bg-zinc-500";

/** Live timeline of agent messages with expandable reasoning.
 *  Screen readers get a throttled summary via the page announcer instead of
 *  per-message announcements (role="log" without aria-live here). */
export const SwarmFeed = memo(function SwarmFeed({ messages }: { messages: AgentMessage[] }) {
  const items = [...messages].reverse().slice(0, 60);
  return (
    <section
      className="rs-scroll flex min-h-[300px] flex-1 flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/70"
      aria-labelledby="swarm-feed-h"
      role="log"
      aria-label="Agent swarm activity feed"
    >
      <h2 id="swarm-feed-h" className="flex items-center gap-1.5 border-b border-zinc-800 px-4 py-2.5 text-sm font-semibold uppercase tracking-wide text-zinc-100">
        <Bot className="h-4 w-4 text-violet-400" aria-hidden="true" /> Swarm Feed — agents talking
      </h2>
      <div className="rs-scroll max-h-[380px] flex-1 space-y-2 overflow-y-auto p-3">
        {items.map(msg => (
          <article key={msg.id} className="rs-feed-item rounded-lg bg-zinc-800/60 p-2.5">
            <div className="flex items-center gap-1.5 text-xs">
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${agentColor(msg.from_agent)}`} aria-hidden="true" />
              <span className="font-semibold text-zinc-100">{msg.from_agent}</span>
              {msg.to_agent && <span className="text-zinc-400">→ {msg.to_agent}</span>}
              <span className="ml-auto rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">{msg.type}</span>
            </div>
            <p className="mt-1 line-clamp-2 text-sm text-zinc-200">{msg.reasoning}</p>
            <details className="mt-1">
              <summary className="cursor-pointer text-xs text-emerald-300 hover:text-emerald-200">
                Reasoning · T+{msg.sim_minutes}m
              </summary>
              <p className="mt-1 text-xs leading-relaxed text-zinc-300">{msg.reasoning}</p>
            </details>
          </article>
        ))}
        {items.length === 0 && <p className="p-2 text-sm text-zinc-400">Waiting for agents…</p>}
      </div>
    </section>
  );
});

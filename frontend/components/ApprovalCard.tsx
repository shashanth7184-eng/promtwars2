import { memo } from "react";
import { Check, X } from "lucide-react";
import type { ApprovalDetails } from "@/lib/types";

/** Human-in-the-loop Approve/Reject card with reasoning, confidence, alternatives. */
export const ApprovalCard = memo(function ApprovalCard({
  details,
  onDecide,
}: {
  details: ApprovalDetails;
  onDecide: (decision: "approve" | "reject") => void;
}) {
  return (
    <section
      aria-labelledby="approval-h"
      className="rounded-xl border-2 border-violet-500/70 bg-violet-950/40 p-4"
    >
      <h2 id="approval-h" className="text-sm font-bold uppercase tracking-wide text-violet-200">
        Approval needed — {details.kind === "reroute" ? "reroute" : "large order"}
      </h2>
      <p className="mt-1 font-semibold text-zinc-50">{details.title}</p>
      <p className="mt-0.5 text-sm text-zinc-200">{details.detail}</p>
      <p className="mt-1 text-xs text-zinc-300">
        Agent confidence: <strong className="text-zinc-50">{(details.confidence * 100).toFixed(0)}%</strong>
      </p>
      {details.alternatives && details.alternatives.length > 0 && (
        <div className="mt-1.5">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-300">Alternatives considered</h3>
          <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-xs text-zinc-300">
            {details.alternatives.slice(0, 3).map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => onDecide("approve")}
          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white hover:bg-emerald-600"
        >
          <Check className="h-4 w-4" aria-hidden="true" /> Approve
        </button>
        <button
          type="button"
          onClick={() => onDecide("reject")}
          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-800 px-3 py-2 text-sm font-bold text-white hover:bg-red-700"
        >
          <X className="h-4 w-4" aria-hidden="true" /> Reject
        </button>
      </div>
    </section>
  );
});

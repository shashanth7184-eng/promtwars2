import { dbList } from "../services/store.js";
import { canWrite, getSession } from "../services/auth.service.js";
import { runCoordination, latestAgentLogs } from "../agents/orchestrator.js";
import { AGENT_NAMES } from "../utils/constants.js";
import { statusBadge, toneBadge, emptyState, errorPanel, loadingPanel } from "../components/cards.js";
import { icon } from "../components/icons.js";
import { fmtDate } from "../utils/formatters.js";
import { escapeHtml } from "../utils/validation.js";
import { toastSuccess, toastError } from "../components/notifications.js";

const RESPONSIBILITIES = {
  "Disaster Intelligence Agent": "Classifies the disaster, scores severity 1–10, estimates affected population and sets priority — estimates are labelled, never presented as verified facts.",
  "Supply & Inventory Agent": "Computes demand vs. stock per supply line. Shortage = max(0, required − available). Allocations are capped at stock that actually exists.",
  "Fleet Coordination Agent": "Ranks free vehicles by capacity fit and fuel, and excludes any vehicle already committed to an active mission.",
  "Route Intelligence Agent": "Estimates distance/duration (straight-line) and flags reported disruptions. Output is a CANDIDATE ROUTE with unverified road conditions — never a safety guarantee.",
  "Relief Order Agent": "Validates relief orders, prioritises by urgency, and checks each against available stock cover.",
  "Central Mission Coordinator": "Combines the five specialists into one PROPOSED mission for human approval. Proposing never deducts stock or dispatches vehicles.",
};

export async function render(el, ctx) {
  el.innerHTML = loadingPanel("Loading AI Agent Command Center…");
  const session = getSession();
  const writable = canWrite(session);
  let incidents = [];
  let agentMap = new Map();

  const agentCardsHTML = () => Object.values(AGENT_NAMES)
    .map((name) => {
      const log = agentMap.get(name);
      return `
      <article class="agent-card">
        <h3>${icon("cpu")} ${escapeHtml(name)}</h3>
        <p class="agent-resp">${escapeHtml(RESPONSIBILITIES[name])}</p>
        ${log ? `
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            ${statusBadge(log.status)}
            ${log.llm_used ? toneBadge("LLM USED", "cyan") : toneBadge("RULE-BASED", "slate")}
            ${log.status === "FALLBACK" ? toneBadge("FALLBACK ACTIVE", "amber") : ""}
          </div>
          <dl class="agent-meta">
            <dt>Last execution</dt><dd>${fmtDate(log.created_at)}</dd>
            <dt>Duration</dt><dd>${log.duration_ms ?? "—"} ms</dd>
            <dt>Input summary</dt><dd>${escapeHtml(log.input_summary || "—")}</dd>
            <dt>Output summary</dt><dd>${escapeHtml(log.output_summary || "—")}</dd>
          </dl>
          ${log.error_message ? `<p class="agent-error" role="alert">${escapeHtml(log.error_message)}</p>` : ""}
        ` : `<p class="muted small">Not run yet in this workspace. Run AI Coordination to execute it for real against current records.</p>`}
      </article>`;
    })
    .join("");

  const refreshCards = async () => {
    agentMap = await latestAgentLogs();
    const host = el.querySelector("#agent-cards");
    if (host) host.innerHTML = agentCardsHTML();
  };

  try {
    incidents = await dbList("incidents");
    agentMap = await latestAgentLogs();
    const activeFirst = incidents.find((i) => i.status === "active") || incidents[0];

    el.innerHTML = `
      <div class="page-head">
        <div><h2>AI Agent Command Center</h2>
        <p class="page-sub">Six specialised agents coordinated by the Central Mission Coordinator. With no Gemini secret configured they run deterministic rule-based algorithms and say so (RULE-BASED FALLBACK badge) — they never pretend an LLM was used.</p></div>
      </div>

      <div class="panel">
        <div class="filter-row">
          <label class="form-field" style="flex:2;max-width:520px"><span>Incident to coordinate</span>
            <select class="input" id="run-incident" ${writable ? "" : "disabled"}>
              ${incidents.map((i) => `<option value="${escapeHtml(i.id)}" ${i.id === activeFirst?.id ? "selected" : ""}>${escapeHtml(i.title)} — ${escapeHtml(i.disaster_type)}, severity ${i.severity}/10</option>`).join("")}
            </select>
          </label>
          <button type="button" class="btn btn-primary" id="btn-run" ${writable && incidents.length ? "" : "disabled"}>${icon("play")} RUN AI COORDINATION</button>
        </div>
        ${!writable ? `<p class="small muted" style="margin-top:8px">Viewer role cannot run coordination (it writes agent logs and a proposed mission). Ask a coordinator for access.</p>` : ""}
        ${!incidents.length ? `<p class="small muted" style="margin-top:8px">No incidents exist yet. Create one on the Disasters page first.</p>` : ""}
        <div id="run-timeline-host" style="margin-top:16px" hidden>
          <h3 class="section-title">Coordination timeline</h3>
          <p class="panel-sub">Each step appears only after that agent's real computation finishes${""} — no simulated progress.</p>
          <ol class="timeline" id="run-timeline"></ol>
          <div id="run-result"></div>
        </div>
      </div>

      <section class="agent-grid" id="agent-cards" aria-label="Agent status cards">${agentCardsHTML()}</section>`;

    el.querySelector("#btn-run")?.addEventListener("click", async () => {
      const incidentId = el.querySelector("#run-incident").value;
      const btn = el.querySelector("#btn-run");
      const timelineHost = el.querySelector("#run-timeline-host");
      const timeline = el.querySelector("#run-timeline");
      const resultHost = el.querySelector("#run-result");
      btn.disabled = true;
      timelineHost.hidden = false;
      timeline.innerHTML = "";
      resultHost.innerHTML = "";
      let stepCount = 0;

      const onStep = (log) => {
        stepCount += 1;
        const li = document.createElement("li");
        li.className = `timeline-step ${log.status === "FAILED" ? "failed" : log.status === "FALLBACK" ? "fallback" : "done"}`;
        li.innerHTML = `
          <div class="timeline-dot" aria-hidden="true">${stepCount}</div>
          <div class="timeline-body">
            <strong>${escapeHtml(log.agent_name)}</strong>
            <p>${escapeHtml(log.output_summary || "")}</p>
            ${log.error ? `<p class="agent-error" role="alert">${escapeHtml(log.error)}</p>` : ""}
          </div>
          <div class="timeline-meta">${statusBadge(log.status)}<br>${log.duration_ms ?? "—"} ms</div>`;
        timeline.appendChild(li);
      };

      try {
        const result = await runCoordination(incidentId, session.user, onStep);
        const modeNote = result.mode === "edge-function"
          ? "Executed by the <strong>coordinate-mission Edge Function</strong> (authenticated, server-side)."
          : result.fallback
            ? "Edge Function unavailable — completed with the <strong>local rule-based orchestrator</strong> against database records (see console for the function error)."
            : "Executed by the local rule-based orchestrator (demo mode).";
        if (result.mission) {
          resultHost.innerHTML = `
            <div class="alert-item alert-info" style="margin-top:14px">${icon("target")}
              <span><strong>Proposed mission created:</strong> ${escapeHtml(result.mission.title)}<br>
              <span class="small">${modeNote} ${escapeHtml(result.summary)}</span><br>
              <a class="btn btn-success btn-sm" href="#/missions" style="margin-top:8px">Review in Mission Control →</a></span>
            </div>`;
          toastSuccess("AI coordination complete — a proposed mission awaits human approval.");
        } else {
          const coord = (result.logs || []).find((l) => l.agent_key === "coordinator");
          const missing = coord?.output?.missing_resources || [];
          resultHost.innerHTML = `
            <div class="alert-item alert-warning" style="margin-top:14px">${icon("alert")}
              <span><strong>No mission proposed.</strong> ${modeNote}<br>
              <span class="small">${escapeHtml(result.summary || "")}</span>
              ${missing.length ? `<br><span class="small">Missing: ${missing.map(escapeHtml).join("; ")}</span>` : ""}
              </span></div>`;
          toastError("Coordination finished without a mission — see the timeline for missing resources.");
        }
        await refreshCards();
      } catch (err) {
        console.error(err);
        const li = document.createElement("li");
        li.className = "timeline-step failed";
        li.innerHTML = `<div class="timeline-dot">!</div><div class="timeline-body"><strong>Coordination stopped</strong><p class="agent-error" role="alert">${escapeHtml(err.message)}</p></div>`;
        timeline.appendChild(li);
        toastError(err.message);
      } finally {
        btn.disabled = false;
      }
    });
    ctx?.notifyReady?.();
  } catch (err) {
    console.error(err);
    el.innerHTML = errorPanel(err.message);
  }
}

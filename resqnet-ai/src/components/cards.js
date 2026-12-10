import { icon } from "./icons.js";
import { escapeHtml } from "../utils/validation.js";

export function toneBadge(text, tone = "slate") {
  return `<span class="badge badge-${tone}">${escapeHtml(text)}</span>`;
}

export function sourceBadges(label) {
  if (!label) return toneBadge("UNVERIFIED", "red");
  const parts = String(label).split("·").map((s) => s.trim()).filter(Boolean);
  return parts
    .map((part) => {
      let tone = "slate";
      if (part.includes("LIVE")) tone = "green";
      else if (part.includes("SIMULATED")) tone = "amber";
      else if (part.includes("AI GENERATED")) tone = "cyan";
      else if (part === "VERIFIED") tone = "green";
      else if (part.includes("UNVERIFIED")) tone = "red";
      return toneBadge(part, tone);
    })
    .join(" ");
}

export function statusBadge(status) {
  const map = {
    active: "red", contained: "amber", closed: "slate",
    CRITICAL: "red", HIGH: "orange", MEDIUM: "amber", LOW: "sky",
    AVAILABLE: "green", ASSIGNED: "cyan", IN_TRANSIT: "amber", MAINTENANCE: "red",
    PENDING: "amber", UNDER_REVIEW: "cyan", APPROVED: "green", PREPARING: "cyan", FULFILLED: "green", REJECTED: "red",
    PROPOSED: "amber", IN_TRANSIT_SIMULATED: "cyan", COMPLETED_SIMULATED: "green",
    SUCCESS: "green", FALLBACK: "amber", FAILED: "red",
  };
  const tone = map[String(status)] || "slate";
  const label = String(status || "").replaceAll("_", " ");
  return toneBadge(label, tone);
}

export function statCard({ label, value, sub = "", iconName = "grid", tone = "cyan" }) {
  return `
    <article class="stat-card tone-${tone}">
      <div class="stat-icon" aria-hidden="true">${icon(iconName)}</div>
      <div class="stat-body">
        <p class="stat-label">${escapeHtml(label)}</p>
        <p class="stat-value">${escapeHtml(value)}</p>
        ${sub ? `<p class="stat-sub">${escapeHtml(sub)}</p>` : ""}
      </div>
    </article>`;
}

export function emptyState(title, message) {
  return `
    <div class="empty-state" role="status">
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(message)}</p>
    </div>`;
}

export function errorPanel(message) {
  return `
    <div class="empty-state error-state" role="alert">
      <h3>Something went wrong</h3>
      <p>${escapeHtml(message)}</p>
      <button type="button" class="btn btn-secondary" data-action="retry">Retry</button>
    </div>`;
}

export function loadingPanel(message = "Loading…") {
  return `<div class="loading-panel" aria-busy="true"><span class="spinner" aria-hidden="true"></span><span>${escapeHtml(message)}</span></div>`;
}

import { icon } from "./icons.js";
import { escapeHtml } from "../utils/validation.js";

export function renderNavbar(title, session) {
  const user = session?.user || {};
  return `
    <header class="topbar">
      <button type="button" class="btn btn-ghost btn-icon menu-btn" data-action="toggle-sidebar" aria-label="Toggle navigation menu">${icon("menu")}</button>
      <h1 class="topbar-title" id="page-title">${escapeHtml(title)}</h1>
      <div class="topbar-right">
        <span class="mode-badge" id="mode-badge" role="status">…</span>
        <span class="nav-user" title="Signed in">
          <strong>${escapeHtml(user.name || user.email || "User")}</strong>
          <small>${escapeHtml(user.role || "")} · ${escapeHtml(user.email || "")}</small>
        </span>
        <button type="button" class="btn btn-secondary" data-action="logout">${icon("logout")} Logout</button>
      </div>
    </header>`;
}

export function updateModeBadge(session) {
  const el = document.getElementById("mode-badge");
  if (!el) return;
  if (session?.mode === "demo") {
    el.textContent = "DEMO MODE · SIMULATED DATA";
    el.className = "mode-badge mode-demo";
  } else {
    el.textContent = "CONNECTED · SUPABASE";
    el.className = "mode-badge mode-live";
  }
}

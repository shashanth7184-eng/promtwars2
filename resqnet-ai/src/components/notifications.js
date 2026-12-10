import { escapeHtml } from "../utils/validation.js";

export function toast(message, type = "success") {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.setAttribute("role", type === "error" ? "alert" : "status");
  el.innerHTML = `<span>${escapeHtml(message)}</span><button type="button" aria-label="Dismiss notification">×</button>`;
  el.querySelector("button").addEventListener("click", () => el.remove());
  root.appendChild(el);
  setTimeout(() => {
    el.classList.add("toast-out");
    setTimeout(() => el.remove(), 350);
  }, 4500);
}

export const toastSuccess = (m) => toast(m, "success");
export const toastError = (m) => toast(m, "error");

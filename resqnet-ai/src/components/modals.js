import { escapeHtml } from "../utils/validation.js";

let activeCleanup = null;

export function openModal({ title, bodyHTML, submitLabel = "Save", onSubmit = null, size = "" }) {
  closeModal();
  const previouslyFocused = document.activeElement;
  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal ${size}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-head">
        <h2 id="modal-title">${escapeHtml(title)}</h2>
        <button type="button" class="btn btn-ghost btn-icon" data-close aria-label="Close dialog">×</button>
      </div>
      <form class="modal-form" novalidate>
        <div class="modal-body">${bodyHTML}</div>
        <p class="modal-error" role="alert" hidden></p>
        <div class="modal-foot">
          <button type="button" class="btn btn-secondary" data-close>Cancel</button>
          ${onSubmit ? `<button type="submit" class="btn btn-primary">${escapeHtml(submitLabel)}</button>` : ""}
        </div>
      </form>
    </div>`;
  document.body.appendChild(overlay);

  const errorEl = overlay.querySelector(".modal-error");
  const onKey = (e) => {
    if (e.key === "Escape") closeModal();
  };
  document.addEventListener("keydown", onKey);
  activeCleanup = () => {
    document.removeEventListener("keydown", onKey);
    overlay.remove();
    if (previouslyFocused?.focus) previouslyFocused.focus();
  };

  overlay.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", closeModal));
  overlay.addEventListener("mousedown", (e) => {
    if (e.target === overlay) closeModal();
  });

  const form = overlay.querySelector("form");
  if (onSubmit) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      errorEl.hidden = true;
      const submitBtn = form.querySelector('[type="submit"]');
      submitBtn.disabled = true;
      try {
        const data = Object.fromEntries(new FormData(form).entries());
        await onSubmit(data, form);
        closeModal();
      } catch (err) {
        errorEl.textContent = err.message;
        errorEl.hidden = false;
        submitBtn.disabled = false;
      }
    });
  } else {
    form.addEventListener("submit", (e) => e.preventDefault());
  }

  const firstField = overlay.querySelector("input, select, textarea, button:not([data-close])");
  (firstField || overlay.querySelector("[data-close]"))?.focus();
  return overlay;
}

export function closeModal() {
  if (activeCleanup) {
    const fn = activeCleanup;
    activeCleanup = null;
    fn();
  }
}

export function confirmDialog(title, message, confirmLabel = "Confirm") {
  return new Promise((resolve) => {
    const overlay = openModal({
      title,
      bodyHTML: `<p class="confirm-text">${escapeHtml(message)}</p>`,
      submitLabel: confirmLabel,
      onSubmit: async () => resolve(true),
    });
    overlay.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => resolve(false), { once: true }));
  });
}

export function field(label, controlHTML, hint = "") {
  return `
    <label class="form-field">
      <span>${escapeHtml(label)}</span>
      ${controlHTML}
      ${hint ? `<small>${escapeHtml(hint)}</small>` : ""}
    </label>`;
}

export function input(name, { value = "", type = "text", required = false, min = null, max = null, step = null, placeholder = "" } = {}) {
  return `<input class="input" name="${name}" type="${type}" value="${escapeHtml(value)}" ${required ? "required" : ""} ${min !== null ? `min="${min}"` : ""} ${max !== null ? `max="${max}"` : ""} ${step !== null ? `step="${step}"` : ""} placeholder="${escapeHtml(placeholder)}">`;
}

export function select(name, options, selected = "") {
  const opts = options
    .map((o) => {
      const val = typeof o === "string" ? o : o.value;
      const lab = typeof o === "string" ? o : o.label;
      return `<option value="${escapeHtml(val)}" ${String(val) === String(selected) ? "selected" : ""}>${escapeHtml(lab)}</option>`;
    })
    .join("");
  return `<select class="input" name="${name}">${opts}</select>`;
}

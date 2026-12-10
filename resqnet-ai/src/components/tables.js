import { escapeHtml } from "../utils/validation.js";
import { emptyState } from "./cards.js";

export function renderDataTable(container, { columns, rows, pageSize = 8, searchPlaceholder = "Search…", emptyTitle = "No records", emptyMessage = "Nothing matches the current filters." }) {
  let query = "";
  let sortKey = null;
  let sortDir = 1;
  let page = 1;

  const filtered = () => {
    let out = rows;
    if (query) {
      const q = query.toLowerCase();
      out = out.filter((r) => columns.some((c) => String(c.searchValue ? c.searchValue(r) : r[c.key] ?? "").toLowerCase().includes(q)));
    }
    if (sortKey) {
      out = [...out].sort((a, b) => {
        const av = a[sortKey], bv = b[sortKey];
        const cmp = typeof av === "number" && typeof bv === "number" ? av - bv : String(av ?? "").localeCompare(String(bv ?? ""));
        return cmp * sortDir;
      });
    }
    return out;
  };

  const draw = () => {
    const all = filtered();
    const pages = Math.max(1, Math.ceil(all.length / pageSize));
    page = Math.min(page, pages);
    const slice = all.slice((page - 1) * pageSize, page * pageSize);
    const head = columns
      .map((c) => `<th scope="col" ${c.sortable === false ? "" : `data-sort="${escapeHtml(c.key)}" tabindex="0" role="button" aria-label="Sort by ${escapeHtml(c.label)}"`}>${escapeHtml(c.label)}${sortKey === c.key ? (sortDir === 1 ? " ↑" : " ↓") : ""}</th>`)
      .join("");
    const body = slice.length
      ? slice.map((r) => `<tr>${columns.map((c) => `<td>${c.render ? c.render(r) : escapeHtml(r[c.key] ?? "—")}</td>`).join("")}</tr>`).join("")
      : `<tr><td colspan="${columns.length}">${emptyState(emptyTitle, emptyMessage)}</td></tr>`;
    container.innerHTML = `
      <div class="table-toolbar">
        <label class="sr-only" for="table-search-${Math.random().toString(36).slice(2, 7)}">Search table</label>
        <input id="table-search-x" class="input table-search" type="search" placeholder="${escapeHtml(searchPlaceholder)}" value="${escapeHtml(query)}" aria-label="${escapeHtml(searchPlaceholder)}">
        <span class="table-count" aria-live="polite">${all.length} record${all.length === 1 ? "" : "s"}</span>
      </div>
      <div class="table-wrap">
        <table class="data-table">
          <thead><tr>${head}</tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
      <nav class="pagination" aria-label="Table pages">
        <button type="button" class="btn btn-secondary btn-sm" data-page="prev" ${page <= 1 ? "disabled" : ""}>← Prev</button>
        <span>Page ${page} of ${pages}</span>
        <button type="button" class="btn btn-secondary btn-sm" data-page="next" ${page >= pages ? "disabled" : ""}>Next →</button>
      </nav>`;

    const search = container.querySelector(".table-search");
    search.addEventListener("input", () => {
      query = search.value;
      page = 1;
      const pos = search.selectionStart;
      draw();
      const next = container.querySelector(".table-search");
      next.focus();
      next.setSelectionRange(pos, pos);
    });
    container.querySelectorAll("[data-sort]").forEach((th) => {
      const toggle = () => {
        const key = th.dataset.sort;
        if (sortKey === key) sortDir *= -1;
        else {
          sortKey = key;
          sortDir = 1;
        }
        draw();
      };
      th.addEventListener("click", toggle);
      th.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggle();
        }
      });
    });
    container.querySelectorAll("[data-page]").forEach((b) =>
      b.addEventListener("click", () => {
        page += b.dataset.page === "next" ? 1 : -1;
        draw();
      }),
    );
    bindRowActions(container);
  };

  draw();
  return { redraw: draw };
}

function bindRowActions(container) {
  container.querySelectorAll("[data-row-action]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      document.dispatchEvent(new CustomEvent("resqnet:row-action", { detail: { action: btn.dataset.rowAction, id: btn.dataset.rowId, payload: btn.dataset.rowPayload || "" } }));
    });
  });
}

import { escapeHtml } from "../utils/validation.js";

const PALETTE = ["#22d3ee", "#fb923c", "#34d399", "#f87171", "#a78bfa", "#facc15", "#38bdf8"];

function setupCanvas(container, height = 210) {
  const width = Math.max(280, container.clientWidth || 360);
  const canvas = document.createElement("canvas");
  canvas.width = width * 2;
  canvas.height = height * 2;
  canvas.style.width = "100%";
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext("2d");
  ctx.scale(2, 2);
  return { canvas, ctx, width, height };
}

function dataDetails(items, unit) {
  const rows = items.map((i) => `<li>${escapeHtml(i.label)}: <strong>${escapeHtml(i.value)}</strong> ${escapeHtml(unit)}</li>`).join("");
  return `<details class="chart-data"><summary>Chart data (text)</summary><ul>${rows}</ul></details>`;
}

export function drawBarChart(container, items, { unit = "" } = {}) {
  container.innerHTML = "";
  if (!items.length || items.every((i) => !Number(i.value))) {
    container.innerHTML = `<p class="chart-empty">No data to chart yet.</p>${dataDetails(items, unit)}`;
    return;
  }
  const { canvas, ctx, width, height } = setupCanvas(container);
  const max = Math.max(...items.map((i) => Number(i.value) || 0), 1);
  const pad = { l: 10, r: 10, t: 22, b: 34 };
  const plotW = width - pad.l - pad.r;
  const plotH = height - pad.t - pad.b;
  const gap = 10;
  const barW = Math.max(14, (plotW - gap * (items.length - 1)) / items.length);

  ctx.strokeStyle = "rgba(148,163,184,.25)";
  ctx.beginPath();
  ctx.moveTo(pad.l, pad.t + plotH);
  ctx.lineTo(pad.l + plotW, pad.t + plotH);
  ctx.stroke();

  items.forEach((item, idx) => {
    const v = Number(item.value) || 0;
    const h = (v / max) * plotH;
    const x = pad.l + idx * (barW + gap);
    const y = pad.t + plotH - h;
    ctx.fillStyle = item.color || PALETTE[idx % PALETTE.length];
    ctx.beginPath();
    ctx.roundRect(x, y, barW, Math.max(h, 2), [4, 4, 0, 0]);
    ctx.fill();
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "600 11px system-ui";
    ctx.textAlign = "center";
    ctx.fillText(String(v), x + barW / 2, y - 5);
    ctx.fillStyle = "#94a3b8";
    ctx.font = "10px system-ui";
    const label = String(item.label);
    ctx.fillText(label.length > 10 ? `${label.slice(0, 9)}…` : label, x + barW / 2, pad.t + plotH + 16);
  });

  const figure = document.createElement("figure");
  figure.className = "chart-figure";
  figure.appendChild(canvas);
  container.appendChild(figure);
  container.insertAdjacentHTML("beforeend", dataDetails(items, unit));
}

export function drawDoughnutChart(container, items, { unit = "" } = {}) {
  container.innerHTML = "";
  const total = items.reduce((s, i) => s + (Number(i.value) || 0), 0);
  if (!total) {
    container.innerHTML = `<p class="chart-empty">No data to chart yet.</p>${dataDetails(items, unit)}`;
    return;
  }
  const { canvas, ctx, width, height } = setupCanvas(container, 190);
  const cx = 95;
  const cy = height / 2;
  const rOuter = 72;
  const rInner = 42;
  let angle = -Math.PI / 2;
  items.forEach((item, idx) => {
    const v = Number(item.value) || 0;
    const slice = (v / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter, angle, angle + slice);
    ctx.arc(cx, cy, rInner, angle + slice, angle, true);
    ctx.closePath();
    ctx.fillStyle = item.color || PALETTE[idx % PALETTE.length];
    ctx.fill();
    angle += slice;
  });
  ctx.fillStyle = "#e2e8f0";
  ctx.font = "700 16px system-ui";
  ctx.textAlign = "center";
  ctx.fillText(String(total), cx, cy + 2);
  ctx.fillStyle = "#94a3b8";
  ctx.font = "10px system-ui";
  ctx.fillText("total", cx, cy + 18);

  const legend = items
    .map((item, idx) => `<li><span class="legend-swatch" style="background:${item.color || PALETTE[idx % PALETTE.length]}"></span>${escapeHtml(item.label)} — <strong>${escapeHtml(item.value)}</strong> (${total ? Math.round((Number(item.value) / total) * 100) : 0}%)</li>`)
    .join("");

  const figure = document.createElement("figure");
  figure.className = "chart-figure chart-row";
  figure.appendChild(canvas);
  figure.insertAdjacentHTML("beforeend", `<ul class="chart-legend">${legend}</ul>`);
  container.appendChild(figure);
  container.insertAdjacentHTML("beforeend", dataDetails(items, unit));
}

export function downloadCSV(filename, headers, rows) {
  const esc = (v) => {
    const s = String(v ?? "");
    return `"${s.replaceAll('"', '""')}"`;
  };
  const csv = [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

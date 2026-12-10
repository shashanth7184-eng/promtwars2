import { icon } from "./icons.js";

export const NAV_ITEMS = [
  { route: "/dashboard", label: "Command Center", iconName: "grid" },
  { route: "/incidents", label: "Disasters", iconName: "alert" },
  { route: "/inventory", label: "Supply Inventory", iconName: "box" },
  { route: "/vehicles", label: "Fleet", iconName: "truck" },
  { route: "/orders", label: "Relief Orders", iconName: "clipboard" },
  { route: "/map", label: "Operations Map", iconName: "pin" },
  { route: "/agents", label: "AI Agents", iconName: "cpu" },
  { route: "/missions", label: "Mission Control", iconName: "target" },
  { route: "/reports", label: "Reports & Analytics", iconName: "chart" },
];

export function renderSidebar(activeRoute) {
  const links = NAV_ITEMS.map(
    (item) => `
      <a class="nav-link ${item.route === activeRoute ? "active" : ""}" href="#${item.route}" ${item.route === activeRoute ? 'aria-current="page"' : ""}>
        ${icon(item.iconName)}<span>${item.label}</span>
      </a>`,
  ).join("");
  return `
    <aside class="sidebar" id="sidebar" aria-label="Primary">
      <div class="brand">
<<<<<<< HEAD
        <img src="${import.meta.env.BASE_URL}assets/logo.svg" alt="" width="38" height="38">
=======
        <img src="/assets/logo.svg" alt="" width="38" height="38">
>>>>>>> b425c983e2eec9f92d8d8260eeba25f3d1854046
        <div>
          <strong>RESQNET AI</strong>
          <small>Emergency Response Swarm</small>
        </div>
      </div>
      <nav class="side-nav">${links}</nav>
      <div class="sidebar-foot">
        <p class="sidebar-note">PROMPTWARS × NIAT_ANNAMACHARYA</p>
        <p class="sidebar-note">Proposals only — a human approves every mission. Nothing here dispatches real vehicles.</p>
        <button type="button" class="btn btn-ghost btn-sm" data-action="reset-demo">Reset demo data</button>
      </div>
    </aside>`;
}

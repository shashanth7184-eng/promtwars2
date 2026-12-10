import * as loginPage from "./pages/login.js";
import * as dashboardPage from "./pages/dashboard.js";
import * as incidentsPage from "./pages/incidents.js";
import * as inventoryPage from "./pages/inventory.js";
import * as vehiclesPage from "./pages/vehicles.js";
import * as reliefOrdersPage from "./pages/relief-orders.js";
import * as mapPage from "./pages/map.js";
import * as agentsPage from "./pages/agents.js";
import * as missionsPage from "./pages/missions.js";
import * as reportsPage from "./pages/reports.js";

export const ROUTES = [
  { path: "/dashboard", title: "Command Center Dashboard", page: dashboardPage },
  { path: "/incidents", title: "Disaster Management", page: incidentsPage },
  { path: "/inventory", title: "Supply Inventory", page: inventoryPage },
  { path: "/vehicles", title: "Vehicle Management", page: vehiclesPage },
  { path: "/orders", title: "Relief Request Management", page: reliefOrdersPage },
  { path: "/map", title: "Live Operations Map", page: mapPage },
  { path: "/agents", title: "AI Agent Command Center", page: agentsPage },
  { path: "/missions", title: "Mission Control", page: missionsPage },
  { path: "/reports", title: "Reports & Analytics", page: reportsPage },
];

export const LOGIN_PAGE = loginPage;
export const DEFAULT_ROUTE = "/dashboard";

export function parseRoute() {
  const raw = (window.location.hash || "").replace(/^#/, "");
  const path = raw.startsWith("/") ? raw : `/${raw}`;
  if (path === "/" || path === "") return DEFAULT_ROUTE;
  return ROUTES.some((r) => r.path === path) ? path : null;
}

export function routeFor(path) {
  return ROUTES.find((r) => r.path === path) || null;
}

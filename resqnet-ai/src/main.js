import "./styles/main.css";
import "./styles/dashboard.css";
import "./styles/responsive.css";
import { LOGIN_PAGE, parseRoute, routeFor, DEFAULT_ROUTE } from "./router.js";
import { renderSidebar } from "./components/sidebar.js";
import { renderNavbar, updateModeBadge } from "./components/navbar.js";
import { errorPanel } from "./components/cards.js";
import { confirmDialog } from "./components/modals.js";
import { toastSuccess, toastError } from "./components/notifications.js";
import { getSession, signOut, clearSession } from "./services/auth.service.js";
import { resetDemoDb } from "./services/store.js";

const appEl = document.getElementById("app");
let currentPageModule = null;
let delegationBound = false;

function bindGlobalActions() {
  if (delegationBound) return;
  delegationBound = true;
  document.addEventListener("click", async (e) => {
    const target = e.target.closest("[data-action]");
    if (!target) return;
    const action = target.dataset.action;
    try {
      if (action === "toggle-sidebar") {
        document.body.classList.toggle("nav-open");
      } else if (action === "logout") {
        await signOut();
        if (window.location.hash !== "#/login") window.location.hash = "#/login";
        boot();
        toastSuccess("Signed out.");
      } else if (action === "retry") {
        renderRoute();
      } else if (action === "reset-demo") {
        const ok = await confirmDialog("Reset demo data", "Replace all simulated demo records with the original seed data and sign out? Connected Supabase data is not affected.", "Reset demo data");
        if (!ok) return;
        try {
          localStorage.removeItem("resqnet_demo_v1");
          localStorage.removeItem("resqnet_demo_users");
        } catch (err) {
          console.error("Could not clear demo storage keys:", err);
        }
        resetDemoDb();
        clearSession();
        document.body.classList.remove("nav-open");
        boot();
        toastSuccess("Demo data reset to the original simulated seed.");
      }
    } catch (err) {
      console.error(err);
      toastError(err.message);
    }
  });
  window.addEventListener("hashchange", () => {
    if (getSession()) renderRoute();
    else boot();
  });
  document.addEventListener("resqnet:rerender", () => renderRoute());
}

async function renderRoute() {
  const session = getSession();
  if (!session) {
    boot();
    return;
  }
  const path = parseRoute() || DEFAULT_ROUTE;
  const route = routeFor(path);
  const host = document.getElementById("page-host");
  if (!host) {
    boot();
    return;
  }
  if (currentPageModule?.unmount) {
    try {
      currentPageModule.unmount();
    } catch (err) {
      console.error("Page unmount failed:", err);
    }
  }
  currentPageModule = route?.page || null;

  document.querySelectorAll(".nav-link").forEach((link) => {
    const active = link.getAttribute("href") === `#${path}`;
    link.classList.toggle("active", active);
    if (active) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  document.body.classList.remove("nav-open");

  const titleEl = document.getElementById("page-title");
  if (titleEl) titleEl.textContent = route ? route.title : "Not found";
  document.title = route ? `${route.title} · RESQNET AI` : "RESQNET AI";
  updateModeBadge(session);

  if (!route) {
    host.innerHTML = errorPanel(`Unknown page "${escapeHtml(path)}". Use the sidebar navigation.`);
    return;
  }
  host.innerHTML = `<div class="loading-panel" aria-busy="true"><span class="spinner" aria-hidden="true"></span><span>Loading ${route.title}…</span></div>`;
  try {
    await route.page.render(host, {
      session,
      navigate: (p) => {
        window.location.hash = `#${p}`;
      },
      notifyReady: () => {
        appEl.setAttribute("aria-busy", "false");
      },
    });
  } catch (err) {
    console.error(`Page ${route.path} failed to render:`, err);
    host.innerHTML = errorPanel(err.message);
  }
  appEl.setAttribute("aria-busy", "false");
}

function escapeHtml(v) {
  return String(v ?? "").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function boot() {
  const session = getSession();
  bindGlobalActions();
  if (currentPageModule?.unmount) {
    try {
      currentPageModule.unmount();
    } catch (err) {
      console.error("Page unmount failed:", err);
    }
    currentPageModule = null;
  }
  document.body.classList.remove("nav-open");
  if (!session) {
    document.title = "Sign in · RESQNET AI";
    LOGIN_PAGE.render(appEl, { onAuth: () => boot() }).catch((err) => {
      console.error("Login page failed:", err);
      appEl.innerHTML = errorPanel(err.message);
    });
    return;
  }
  appEl.innerHTML = `
    <div class="app-shell">
      ${renderSidebar(parseRoute() || DEFAULT_ROUTE)}
      <div class="main-column">
        ${renderNavbar(routeFor(parseRoute() || DEFAULT_ROUTE)?.title || "RESQNET AI", session)}
        <main id="main-content" class="page" tabindex="-1">
          <div id="page-host"></div>
        </main>
      </div>
    </div>`;
  renderRoute();
}

boot();

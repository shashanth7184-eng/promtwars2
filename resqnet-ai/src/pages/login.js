import { signIn, signUp, demoAccess } from "../services/auth.service.js";
import { isSupabaseConfigured } from "../services/supabase.js";
import { setMode, resetDemoDb } from "../services/store.js";
import { isEmail, passwordErrors } from "../utils/validation.js";
import { escapeHtml } from "../utils/validation.js";

export async function render(el, ctx) {
  const configured = isSupabaseConfigured();
  el.innerHTML = `
    <div class="login-shell">
      <main class="login-card" aria-labelledby="login-title">
        <div class="login-brand">
<<<<<<< HEAD
          <img src="${import.meta.env.BASE_URL}assets/logo.svg" alt="" width="46" height="46">
=======
          <img src="/assets/logo.svg" alt="" width="46" height="46">
>>>>>>> b425c983e2eec9f92d8d8260eeba25f3d1854046
          <div>
            <strong>RESQNET AI</strong>
            <small>Autonomous Emergency Response &amp; Supply Chain Logistics Swarm</small>
          </div>
        </div>
        <h1 id="login-title" class="sr-only">Sign in to RESQNET AI</h1>
        <p class="login-tagline">Coordinate disaster relief with specialised AI agents — every mission requires human approval before any stock is committed.</p>

        <div class="mode-banner ${configured ? "connected" : ""}" role="status">
          <span>${configured
            ? "<strong>Connected mode available:</strong> sign in with your Supabase account for live database records (auth + RLS enforced server-side)."
            : "<strong>Demo mode:</strong> no Supabase environment is configured, so this workspace runs on clearly-labelled <strong>SIMULATED DATA</strong> stored in your browser. Connect Supabase via <code>.env.local</code> (see README) for persistent records."}
          </span>
        </div>

        <div class="auth-tabs" role="tablist" aria-label="Authentication">
          <button type="button" class="auth-tab active" id="tab-login" role="tab" aria-selected="true" aria-controls="form-login">Sign in</button>
          <button type="button" class="auth-tab" id="tab-register" role="tab" aria-selected="false" aria-controls="form-register">Register</button>
        </div>

        <p class="login-error" id="login-error" role="alert" hidden></p>
        <p class="login-note" id="login-note" role="status" hidden></p>

        <form class="login-form" id="form-login" novalidate>
          <label class="form-field"><span>Email</span>
            <input class="input" name="email" type="email" autocomplete="email" required placeholder="you@example.org">
          </label>
          <label class="form-field"><span>Password</span>
            <input class="input" name="password" type="password" autocomplete="current-password" required placeholder="Your password">
          </label>
          <button type="submit" class="btn btn-primary" style="width:100%">Sign in</button>
        </form>

        <form class="login-form" id="form-register" novalidate hidden>
          <label class="form-field"><span>Full name</span>
            <input class="input" name="name" type="text" autocomplete="name" required placeholder="Your name">
          </label>
          <label class="form-field"><span>Email</span>
            <input class="input" name="email" type="email" autocomplete="email" required placeholder="you@example.org">
          </label>
          <label class="form-field"><span>Password</span>
            <input class="input" name="password" type="password" autocomplete="new-password" required placeholder="Min. 8 characters, letter + number">
          </label>
          <button type="submit" class="btn btn-success" style="width:100%">Create account</button>
          <small class="muted">New accounts start with the <strong>viewer</strong> role. An admin promotes coordinators in the database (see README) — roles are never taken from the browser.</small>
        </form>

        <div class="login-divider">or</div>
        <button type="button" class="btn btn-warning" id="demo-access" style="width:100%">Continue with Demo Access (Coordinator)</button>
        <p class="login-hint">
          Demo accounts (browser-only, simulated):<br>
          <code>coordinator@resqnet.demo</code> / <code>Demo1234</code> · <code>viewer@resqnet.demo</code> / <code>Demo1234</code><br>
          <button type="button" class="btn btn-ghost btn-sm" id="reset-demo">Reset simulated demo data</button>
        </p>
      </main>
    </div>`;

  const errorEl = el.querySelector("#login-error");
  const noteEl = el.querySelector("#login-note");
  const showError = (msg) => {
    errorEl.textContent = msg;
    errorEl.hidden = false;
    noteEl.hidden = true;
  };
  const showNote = (msg) => {
    noteEl.textContent = msg;
    noteEl.hidden = false;
    errorEl.hidden = true;
  };

  const tabLogin = el.querySelector("#tab-login");
  const tabRegister = el.querySelector("#tab-register");
  const formLogin = el.querySelector("#form-login");
  const formRegister = el.querySelector("#form-register");
  const activateTab = (login) => {
    tabLogin.classList.toggle("active", login);
    tabRegister.classList.toggle("active", !login);
    tabLogin.setAttribute("aria-selected", String(login));
    tabRegister.setAttribute("aria-selected", String(!login));
    formLogin.hidden = !login;
    formRegister.hidden = login;
    errorEl.hidden = true;
    noteEl.hidden = true;
  };
  tabLogin.addEventListener("click", () => activateTab(true));
  tabRegister.addEventListener("click", () => activateTab(false));

  formLogin.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(formLogin);
    const email = String(fd.get("email") || "").trim();
    const password = String(fd.get("password") || "");
    if (!isEmail(email)) return showError("Enter a valid email address.");
    if (!password) return showError("Enter your password.");
    const btn = formLogin.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      await signIn(email, password);
      ctx.onAuth();
    } catch (err) {
      showError(err.message);
      btn.disabled = false;
    }
  });

  formRegister.addEventListener("submit", async (e) => {
    e.preventDefault();
    const fd = new FormData(formRegister);
    const name = String(fd.get("name") || "").trim();
    const email = String(fd.get("email") || "").trim();
    const password = String(fd.get("password") || "");
    if (!name) return showError("Enter your full name.");
    if (!isEmail(email)) return showError("Enter a valid email address.");
    const pwErrs = passwordErrors(password);
    if (pwErrs.length) return showError(pwErrs.join(" "));
    const btn = formRegister.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      const result = await signUp(name, email, password);
      if (result?.pendingConfirmation) {
        showNote("Account created. Confirm the email Supabase sent you, then sign in.");
        btn.disabled = false;
        activateTab(true);
        return;
      }
      ctx.onAuth();
    } catch (err) {
      showError(err.message);
      btn.disabled = false;
    }
  });

  el.querySelector("#demo-access").addEventListener("click", () => {
    setMode("demo");
    demoAccess();
    ctx.onAuth();
  });

  el.querySelector("#reset-demo").addEventListener("click", () => {
    try {
      localStorage.removeItem("resqnet_demo_v1");
      localStorage.removeItem("resqnet_demo_users");
      resetDemoDb();
      showNote(`Demo data reset. Seeded demo accounts are unchanged in credentials (${escapeHtml("")}coordinator@resqnet.demo / Demo1234).`);
    } catch (err) {
      showError(err.message);
    }
  });
}

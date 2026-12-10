import { getSupabaseClient, isSupabaseConfigured } from "./supabase.js";
import { setMode } from "./store.js";

const SESSION_KEY = "resqnet_session";
const USERS_KEY = "resqnet_demo_users";

function demoHash(pw) {
  const s = `resqnet-demo:${pw}`;
  let h1 = 5381;
  let h2 = 52711;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = ((h1 << 5) + h1 + c) >>> 0;
    h2 = ((h2 << 5) + h2 + c) >>> 0;
  }
  return `${h1.toString(16)}-${h2.toString(16)}`;
}

const SEED_USERS = [
  { id: "demo-coordinator", email: "coordinator@resqnet.demo", name: "Demo Coordinator", role: "coordinator", pw: demoHash("Demo1234") },
  { id: "demo-viewer", email: "viewer@resqnet.demo", name: "Demo Viewer", role: "viewer", pw: demoHash("Demo1234") },
];

function loadDemoUsers() {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (raw) {
      const users = JSON.parse(raw);
      if (Array.isArray(users) && users.length) return users;
    }
  } catch (err) {
    console.error("Failed to load demo users, reseeding.", err);
  }
  saveDemoUsers(SEED_USERS);
  return [...SEED_USERS];
}

function saveDemoUsers(users) {
  try {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  } catch (err) {
    console.error("Failed to persist demo users.", err);
    throw new Error("Could not save demo account (browser storage unavailable).");
  }
}

export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function setSession(session) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch (err) {
    console.error("Failed to persist session.", err);
    throw new Error("Session could not be saved (browser storage unavailable).");
  }
  return session;
}

export function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch (err) {
    console.error("Failed to clear session.", err);
  }
}

export function canWrite(session = getSession()) {
  return Boolean(session && (session.user.role === "admin" || session.user.role === "coordinator"));
}

export function canApprove(session = getSession()) {
  return canWrite(session);
}

export function isAdmin(session = getSession()) {
  return Boolean(session?.user?.role === "admin");
}

async function fetchProfileRole(userId, email) {
  const sb = getSupabaseClient();
  const { data, error } = await sb.from("profiles").select("role,full_name").eq("id", userId).maybeSingle();
  if (error) throw new Error(`Signed in, but role lookup failed: ${error.message}`);
  if (!data) {
    const { error: insErr } = await sb.from("profiles").insert({ id: userId, email, role: "viewer" });
    if (insErr) throw new Error(`Signed in, but creating your profile failed: ${insErr.message}`);
    return { role: "viewer", full_name: "" };
  }
  return data;
}

export async function signIn(email, password) {
  email = String(email || "").trim().toLowerCase();
  if (isSupabaseConfigured() && localStorage.getItem("resqnet_mode") !== "demo") {
    const sb = getSupabaseClient();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    const profile = await fetchProfileRole(data.user.id, email);
    setMode("connected");
    return setSession({
      mode: "supabase",
      user: { id: data.user.id, email, name: profile.full_name || email, role: profile.role || "viewer" },
    });
  }
  const users = loadDemoUsers();
  const user = users.find((u) => u.email === email);
  if (!user || user.pw !== demoHash(password)) {
    throw new Error("Demo sign-in failed: wrong email or password. Use the Demo Access button on the login page.");
  }
  setMode("demo");
  return setSession({ mode: "demo", user: { id: user.id, email: user.email, name: user.name, role: user.role } });
}

export async function signUp(name, email, password) {
  email = String(email || "").trim().toLowerCase();
  name = String(name || "").trim();
  if (isSupabaseConfigured() && localStorage.getItem("resqnet_mode") !== "demo") {
    const sb = getSupabaseClient();
    const { data, error } = await sb.auth.signUp({ email, password });
    if (error) throw new Error(error.message);
    if (data.user && !data.session) {
      return { pendingConfirmation: true };
    }
    if (data.user) {
      const profile = await fetchProfileRole(data.user.id, email);
      setMode("connected");
      return setSession({
        mode: "supabase",
        user: { id: data.user.id, email, name: name || profile.full_name || email, role: profile.role || "viewer" },
      });
    }
    return { pendingConfirmation: true };
  }
  const users = loadDemoUsers();
  if (users.some((u) => u.email === email)) throw new Error("An account with this email already exists in demo mode.");
  const user = { id: `demo-${Date.now().toString(36)}`, email, name: name || email, role: "viewer", pw: demoHash(password) };
  users.push(user);
  saveDemoUsers(users);
  setMode("demo");
  return setSession({ mode: "demo", user: { id: user.id, email: user.email, name: user.name, role: user.role } });
}

export function demoAccess() {
  const users = loadDemoUsers();
  const user = users.find((u) => u.id === "demo-coordinator") || SEED_USERS[0];
  setMode("demo");
  return setSession({ mode: "demo", user: { id: user.id, email: user.email, name: user.name, role: user.role } });
}

export async function signOut() {
  const session = getSession();
  try {
    if (session?.mode === "supabase") {
      const sb = getSupabaseClient();
      if (sb) {
        const { error } = await sb.auth.signOut();
        if (error) console.error("Supabase sign-out error:", error.message);
      }
    }
  } finally {
    clearSession();
  }
}

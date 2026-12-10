import { createClient } from "@supabase/supabase-js";

export function supabaseUrl() {
  return import.meta.env.VITE_SUPABASE_URL || "";
}

export function supabaseAnonKey() {
  return import.meta.env.VITE_SUPABASE_ANON_KEY || "";
}

export function isSupabaseConfigured() {
  return Boolean(supabaseUrl() && supabaseAnonKey());
}

let client = null;

export function getSupabaseClient() {
  if (!isSupabaseConfigured()) return null;
  if (!client) {
    client = createClient(supabaseUrl(), supabaseAnonKey(), {
      auth: { persistSession: true, autoRefreshToken: true },
    });
  }
  return client;
}

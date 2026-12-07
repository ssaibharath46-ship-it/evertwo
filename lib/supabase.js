import { createClient } from "@supabase/supabase-js";

// Counts requests that are in flight so the UI can show loading effects on every screen.
let pending = 0;
const listeners = new Set();
const emit = () => listeners.forEach((f) => f(pending));
export const getPending = () => pending;
export const onBusy = (f) => { listeners.add(f); f(pending); return () => listeners.delete(f); };
const trackedFetch = async (...args) => {
  pending++; emit();
  try { return await fetch(...args); } finally { pending = Math.max(0, pending - 1); emit(); }
};

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "http://localhost",
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "missing",
  { global: { fetch: trackedFetch } }
);

export const friendlyErr = (m) => (/row-level security|violates|exceeded/i.test(m || "") ? "Your couple storage is full (or this upload isn’t allowed). Free up space in Settings › Storage & Data." : m);

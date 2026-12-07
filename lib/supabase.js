import { createClient } from "@supabase/supabase-js";
export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "http://localhost",
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "missing"
);

export const friendlyErr = (m) => (/row-level security|violates|exceeded/i.test(m || "") ? "Your couple storage is full (or this upload isn’t allowed). Free up space in Settings › Storage & Data." : m);

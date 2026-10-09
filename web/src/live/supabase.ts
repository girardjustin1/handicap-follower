/**
 * One Supabase client for the app. Requests carry the Clerk session token when
 * there is one (Supabase third-party auth: RLS sees the Clerk user id as
 * auth.jwt()->>'sub'); signed out, supabase-js falls back to the publishable key
 * (the anon role), which can only call handle_available.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
export const supabaseConfigured = !!(URL && KEY);

let tokenGetter: () => Promise<string | null> = async () => null;
let client: SupabaseClient | null = null;

/** Point the client at the current session's token getter (call on every render; it's cheap). */
export function setSupabaseToken(getToken: () => Promise<string | null>) {
  tokenGetter = getToken;
}

export function supabase(): SupabaseClient {
  if (!supabaseConfigured) throw new Error('Supabase is not configured');
  return (client ??= createClient(URL!, KEY!, { accessToken: () => tokenGetter() }));
}

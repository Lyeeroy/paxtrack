import { createServerClient, type CookieMethodsServer } from "@supabase/ssr";
import { cookies } from "next/headers";
import { SUPABASE_KEY, SUPABASE_URL } from "./config";

/**
 * Build a request-scoped Supabase client from a cookie adapter. Route Handlers
 * and Server Components adapt `next/headers`; the proxy adapts the request and
 * response cookies. Always create a new client per request.
 */
export function createServerSupabase(cookieMethods: CookieMethodsServer) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("Supabase is not configured");
  }
  return createServerClient(SUPABASE_URL, SUPABASE_KEY, { cookies: cookieMethods });
}

/**
 * Request-scoped Supabase client for Route Handlers and Server Components.
 * Always create a new one per request.
 */
export async function createClient() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("Supabase is not configured");
  }

  const cookieStore = await cookies();

  return createServerSupabase({
    getAll() {
      return cookieStore.getAll();
    },
    setAll(cookiesToSet) {
      try {
        cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
      } catch {
        // Server Components cannot write cookies. The proxy refreshes sessions.
      }
    },
  });
}

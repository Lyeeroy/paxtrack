import type { NextRequest } from "next/server";
import { finishAuthRedirect } from "@/lib/auth-redirect";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const code = new URL(request.url).searchParams.get("code");
  return finishAuthRedirect(
    request,
    code
      ? async () => {
          const supabase = await createClient();
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          return error;
        }
      : undefined,
    "auth code exchange failed",
    "auth callback failed",
  );
}

import type { NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { finishAuthRedirect } from "@/lib/auth-redirect";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * Server-side email verification for custom auth email templates.
 *
 * Supabase's default template links to its own /auth/v1/verify endpoint. If
 * you point the template at this route instead, the link stays on your domain
 * and the session is written as a cookie before we redirect into the app.
 */
export async function GET(request: NextRequest) {
  const params = new URL(request.url).searchParams;
  const tokenHash = params.get("token_hash");
  const type = (params.get("type") || "email") as EmailOtpType;

  return finishAuthRedirect(
    request,
    tokenHash
      ? async () => {
          const supabase = await createClient();
          const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
          return error;
        }
      : undefined,
    "email verification failed",
    "auth confirm failed",
  );
}

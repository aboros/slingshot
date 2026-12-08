import { createServerClient } from "@supabase/ssr";
import createIntlMiddleware from "next-intl/middleware";
import type { NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";
import { routing } from "@/i18n/routing";

const handleI18nRouting = createIntlMiddleware(routing);

// 1. next-intl resolves the locale and redirects/rewrites as needed.
// 2. Supabase refreshes the session cookies on the resulting response, so a
//    scorer is not signed out mid-tournament.
export async function proxy(request: NextRequest) {
  const response = handleI18nRouting(request);

  const supabase = createServerClient(
    publicEnv.NEXT_PUBLIC_SUPABASE_URL,
    publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Validates the JWT and refreshes the session when it is about to expire.
  await supabase.auth.getClaims();

  return response;
}

export const config = {
  // Everything except API routes, Next internals, the auth route handler
  // (which is outside the locale prefix) and files with an extension.
  matcher: "/((?!api|auth|_next|_vercel|.*\\..*).*)",
};

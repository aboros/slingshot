import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { routing } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";

const paramsSchema = z.object({
  token_hash: z.string().min(1),
  type: z.enum(["email", "magiclink"]),
  next: z.string().optional(),
});

// Only same-site destinations are allowed, to prevent open redirects.
function safeNextPath(next: string | undefined, origin: string): string {
  if (!next) return "/";
  try {
    const url = new URL(next, origin);
    if (url.origin !== origin) return "/";
    return `${url.pathname}${url.search}`;
  } catch {
    return "/";
  }
}

// Target of the link in the magic-link email (see supabase/templates).
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const parsed = paramsSchema.safeParse(Object.fromEntries(searchParams));
  const next = safeNextPath(
    parsed.success ? parsed.data.next : undefined,
    origin,
  );

  if (parsed.success) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({
      type: parsed.data.type,
      token_hash: parsed.data.token_hash,
    });
    if (!error) {
      return NextResponse.redirect(new URL(next, origin));
    }
  }

  // Invalid or expired link: back to the login page, which explains it.
  const first = next.split("/")[1] ?? "";
  const locale = (routing.locales as readonly string[]).includes(first)
    ? first
    : routing.defaultLocale;
  const loginUrl = new URL(`/${locale}/login`, origin);
  loginUrl.searchParams.set("error", "link");
  return NextResponse.redirect(loginUrl);
}

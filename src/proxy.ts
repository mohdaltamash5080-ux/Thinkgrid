import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { contentSecurityPolicy } from "@/lib/csp";
import { sessionCookies, supabaseConfig } from "@/lib/supabase/config";

const forGuests = ["/sign-in", "/sign-up", "/forgot-password"];
/** Works signed in or out. Listed so that a session is renewed here, where it can be saved. */
const forAnyone = /^\/(games|play|challenges|leaderboard|live|api)(\/|$)/;

/**
 * Refreshes an expired session before the page renders, since pages cannot set
 * cookies, and sends people to the right side of the sign-in wall.
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const guestPage = forGuests.includes(pathname);
  const config = supabaseConfig();

  // Pages rendered for this request get a nonce. Next.js finds it in the request's
  // copy of the policy and puts it on every script it writes. Without accounts,
  // most of these pages are prerendered, so they keep the policy from next.config.ts.
  const rendered = config !== null && !pathname.startsWith("/api/") && pathname !== "/forgot-password";
  const policy = rendered ? contentSecurityPolicy(crypto.randomUUID().replaceAll("-", "")) : null;
  if (policy) request.headers.set("Content-Security-Policy", policy);

  let response = NextResponse.next({ request });
  let signedIn = false;

  if (config) {
    const supabase = createServerClient(config.url, config.key, {
      cookieOptions: sessionCookies,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(items, headers) {
          for (const { name, value } of items) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of items) response.cookies.set(name, value, options);
          // Stops a CDN from caching one player's session for another.
          for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
        },
      },
    });
    const { data } = await supabase.auth.getClaims();
    signedIn = Boolean(data?.claims);
  }

  if (signedIn !== guestPage || forAnyone.test(pathname)) {
    if (policy) response.headers.set("Content-Security-Policy", policy);
    return response;
  }

  const destination = request.nextUrl.clone();
  destination.pathname = signedIn ? "/dashboard" : "/sign-in";
  destination.search = "";
  const redirect = NextResponse.redirect(destination);
  // Carry over any cookies that the refresh above set or cleared.
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  redirect.headers.set("Cache-Control", "private, no-store");
  return redirect;
}

// The landing page is left out, so it stays prerendered and fast.
export const config = {
  matcher: [
    "/dashboard/:path*",
    "/analytics",
    "/profile",
    "/settings",
    "/games",
    "/challenges/:path*",
    "/leaderboard",
    "/live/:path*",
    "/play/:path*",
    "/api/:path*",
    "/reset-password",
    "/sign-in",
    "/sign-up",
    "/forgot-password",
  ],
};

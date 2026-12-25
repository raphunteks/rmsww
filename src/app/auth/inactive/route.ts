import { NextResponse, type NextRequest } from "next/server";
import { destroySession, getAccess } from "@/lib/auth/session";

/**
 * Ends the session of a deactivated account and explains why on the login page.
 * Active users are not signed out (a cross-site link to this URL is harmless).
 */
export async function GET(request: NextRequest) {
  const access = await getAccess();
  if (access?.isActive) return NextResponse.redirect(new URL("/", request.nextUrl.origin));
  await destroySession();
  return NextResponse.redirect(new URL("/login?error=inactive", request.nextUrl.origin));
}

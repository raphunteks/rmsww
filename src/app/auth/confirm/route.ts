import { NextResponse, type NextRequest } from "next/server";
import { consumeResetToken } from "@/lib/server/staff";
import { issueSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/auth/session";
import { RECOVERY_COOKIE, issueRecoveryToken, recoveryCookieOptions } from "@/lib/auth/recovery";

/** Password-reset link target (uses single-use Redis token_hash + type=recovery). */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");

  if (tokenHash && type === "recovery") {
    const record = await consumeResetToken(tokenHash);
    if (record?.userId) {
      const sessionToken = await issueSessionToken(record.userId);
      const res = NextResponse.redirect(new URL("/reset-password/update", origin));
      res.cookies.set(SESSION_COOKIE, sessionToken, sessionCookieOptions);
      const { value, maxAge } = issueRecoveryToken(record.userId);
      res.cookies.set(RECOVERY_COOKIE, value, { ...recoveryCookieOptions, maxAge });
      return res;
    }
  }
  return NextResponse.redirect(new URL("/reset-password?error=link", origin));
}

import { NextResponse, type NextRequest } from "next/server";
import { destroySession } from "@/lib/auth/session";

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json({ error: { code: "FORBIDDEN" } }, { status: 403 });
  }
  await destroySession();
  return NextResponse.redirect(new URL("/login", request.nextUrl.origin), { status: 303 });
}

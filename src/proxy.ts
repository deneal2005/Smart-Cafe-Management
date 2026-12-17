import { NextResponse, type NextRequest } from "next/server";

/**
 * Gives portal visitors an anonymous random id (no personal data) so visits and scans can be
 * counted once per device. Set here because server components cannot write cookies.
 */
export function proxy(req: NextRequest) {
  if (req.cookies.get("vid")) return NextResponse.next();
  const vid = crypto.randomUUID();
  // Forward the new id so the first request can already use it.
  const headers = new Headers(req.headers);
  headers.set("x-visitor-id", vid);
  const res = NextResponse.next({ request: { headers } });
  {
    res.cookies.set("vid", vid, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  return res;
}

export const config = { matcher: ["/r/:path*", "/t/:path*"] };

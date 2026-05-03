import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { ANON_COOKIE_NAME, ANON_HEADER_NAME } from "@/server/papers/anonymous-user-constants";

function normalizeToken(token: string | undefined) {
  const value = token?.trim();
  return value ? value : null;
}

export function middleware(request: NextRequest) {
  const existingToken = normalizeToken(request.cookies.get(ANON_COOKIE_NAME)?.value);
  const headers = new Headers(request.headers);

  if (existingToken) {
    headers.set(ANON_HEADER_NAME, existingToken);
    return NextResponse.next({
      request: {
        headers
      }
    });
  }

  const token = crypto.randomUUID();
  headers.set(ANON_HEADER_NAME, token);

  const response = NextResponse.next({
    request: {
      headers
    }
  });

  response.cookies.set({
    name: ANON_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365
  });

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};

import { cookies, headers } from "next/headers";
import type { NextRequest } from "next/server";

import { ANON_COOKIE_NAME, ANON_HEADER_NAME } from "./anonymous-user-constants";

function normalizeToken(token: string | null | undefined) {
  const value = token?.trim();
  return value ? value : null;
}

export async function getAnonymousTokenFromRequestContext() {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);

  return (
    normalizeToken(cookieStore.get(ANON_COOKIE_NAME)?.value) ??
    normalizeToken(headerStore.get(ANON_HEADER_NAME))
  );
}

export function getAnonymousTokenFromRequest(request: NextRequest) {
  return (
    normalizeToken(request.cookies.get(ANON_COOKIE_NAME)?.value) ??
    normalizeToken(request.headers.get(ANON_HEADER_NAME))
  );
}

import { NextRequest, NextResponse } from "next/server";

import { getAnonymousTokenFromRequest } from "@/server/papers/anonymous-user";
import { toggleFavoriteForPaper } from "@/server/papers/engagement";

type RouteContext = {
  params: Promise<{
    paperId: string;
  }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  const { paperId } = await context.params;
  const formData = await request.formData();
  const responseFormat = request.nextUrl.searchParams.get("format");
  const redirectTo =
    typeof formData.get("redirectTo") === "string"
      ? String(formData.get("redirectTo"))
      : `/papers/${paperId}`;

  const result = await toggleFavoriteForPaper(getAnonymousTokenFromRequest(request), paperId);

  if (responseFormat === "json") {
    return NextResponse.json(
      {
        ok: result.status === "added" || result.status === "removed",
        status: result.status
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  }

  const redirectUrl = new URL(redirectTo, request.url);

  if (result.status === "added" || result.status === "removed") {
    redirectUrl.searchParams.set("favorite", result.status);
  }

  return NextResponse.redirect(redirectUrl, 303);
}

import { NextRequest, NextResponse } from "next/server";

import { generateBriefForPaperById } from "@/server/papers/service";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type RouteContext = {
  params: Promise<{
    paperId: string;
  }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  const { paperId } = await context.params;
  const formData = await request.formData();
  const responseFormat = request.nextUrl.searchParams.get("format");
  const forceRegenerate =
    String(formData.get("forceRegenerate") ?? "").trim() === "1";
  const redirectTo =
    typeof formData.get("redirectTo") === "string"
      ? String(formData.get("redirectTo"))
      : `/papers/${paperId}`;
  const result = await generateBriefForPaperById(paperId, {
    forceRegenerate
  });

  if (responseFormat === "json") {
    return NextResponse.json(
      {
        ok:
          result.status === "completed" ||
          result.status === "degraded" ||
          result.status === "already_generated",
        status: result.status,
        briefId: "briefId" in result ? result.briefId : undefined,
        reason: "reason" in result ? result.reason : undefined
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  }

  const redirectUrl = new URL(redirectTo, request.url);

  if (result.status === "completed") {
    redirectUrl.searchParams.set("brief", "completed");
  } else if (result.status === "degraded") {
    redirectUrl.searchParams.set("brief", "degraded");
  } else if (result.status === "processing") {
    redirectUrl.searchParams.set("brief", "processing");
  } else if (result.status === "already_generated") {
    redirectUrl.searchParams.set("brief", "already_generated");
  } else if (result.status === "missing_config") {
    redirectUrl.searchParams.set("brief", "missing_config");
  } else if (result.status === "not_ready") {
    redirectUrl.searchParams.set("brief", "not_ready");
  } else if (result.status === "not_found") {
    redirectUrl.searchParams.set("brief", "not_found");
  } else {
    redirectUrl.searchParams.set("brief", "failed");
  }

  if ("reason" in result && result.reason) {
    redirectUrl.searchParams.set("reason", result.reason);
  }

  return NextResponse.redirect(redirectUrl, 303);
}

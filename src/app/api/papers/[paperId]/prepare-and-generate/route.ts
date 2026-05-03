import { NextRequest, NextResponse } from "next/server";

import { prepareAndGenerateBriefForPaperById } from "@/server/papers/service";

type RouteContext = {
  params: Promise<{
    paperId: string;
  }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  const { paperId } = await context.params;
  const formData = await request.formData();
  const forceRegenerate =
    String(formData.get("forceRegenerate") ?? "").trim() === "1";
  const redirectTo =
    typeof formData.get("redirectTo") === "string"
      ? String(formData.get("redirectTo"))
      : `/papers/${paperId}`;
  const result = await prepareAndGenerateBriefForPaperById(paperId, {
    forceRegenerate
  });

  const redirectUrl = new URL(redirectTo, request.url);

  if (result.prepStatus) {
    redirectUrl.searchParams.set("prep", result.prepStatus);
  }

  if (result.status === "not_found") {
    redirectUrl.searchParams.set("brief", "not_found");
  } else if (result.status === "failed") {
    redirectUrl.searchParams.set("brief", "failed");
  } else if (result.briefStatus) {
    redirectUrl.searchParams.set("brief", result.briefStatus);
  }

  if (result.reason) {
    redirectUrl.searchParams.set("reason", result.reason);
  }

  return NextResponse.redirect(redirectUrl, 303);
}

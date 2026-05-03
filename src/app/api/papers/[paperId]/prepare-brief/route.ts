import { NextRequest, NextResponse } from "next/server";

import { preparePaperForBriefById } from "@/server/papers/service";

type RouteContext = {
  params: Promise<{
    paperId: string;
  }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  const { paperId } = await context.params;
  const formData = await request.formData();
  const redirectTo = typeof formData.get("redirectTo") === "string" ? String(formData.get("redirectTo")) : `/papers/${paperId}`;
  const result = await preparePaperForBriefById(paperId);

  const redirectUrl = new URL(redirectTo, request.url);

  if (result.status === "prepared") {
    redirectUrl.searchParams.set("prep", "prepared");
  } else if (result.status === "already_prepared") {
    redirectUrl.searchParams.set("prep", "already_prepared");
  } else if (result.status === "not_found") {
    redirectUrl.searchParams.set("prep", "not_found");
  } else {
    redirectUrl.searchParams.set("prep", "failed");
  }

  if ("reason" in result && result.reason) {
    redirectUrl.searchParams.set("reason", result.reason);
  }

  return NextResponse.redirect(redirectUrl, 303);
}

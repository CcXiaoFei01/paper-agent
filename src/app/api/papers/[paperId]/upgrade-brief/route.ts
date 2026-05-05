import { NextRequest, NextResponse } from "next/server";

import { upgradeBriefForPaperById } from "@/server/papers/service";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type RouteContext = {
  params: Promise<{
    paperId: string;
  }>;
};

export async function POST(_request: NextRequest, context: RouteContext) {
  const { paperId } = await context.params;
  const result = await upgradeBriefForPaperById(paperId);

  return NextResponse.json(
    {
      ok:
        result.status === "completed" ||
        result.status === "degraded",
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

import { NextRequest, NextResponse } from "next/server";

import { generateQuickBriefForPaperById } from "@/server/papers/service";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

type RouteContext = {
  params: Promise<{
    paperId: string;
  }>;
};

export async function POST(_request: NextRequest, context: RouteContext) {
  const { paperId } = await context.params;
  const result = await generateQuickBriefForPaperById(paperId, {
    forceRegenerate: false
  });

  return NextResponse.json(
    {
      ok: result.status === "processing" || result.status === "already_generated",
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

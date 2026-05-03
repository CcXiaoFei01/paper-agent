import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { DIRECTION_TAGS } from "@/server/papers/types";
import { listRecommendations } from "@/server/papers/query-service";

const querySchema = z.object({
  direction: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value && DIRECTION_TAGS.includes(value as (typeof DIRECTION_TAGS)[number]) ? value : null)),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
  offset: z.coerce.number().int().min(0).optional().default(0),
  daysWindow: z.coerce.number().int().min(1).max(90).optional().default(30)
});

export async function GET(request: NextRequest) {
  try {
    const parsed = querySchema.parse({
      direction: request.nextUrl.searchParams.get("direction") ?? undefined,
      limit: request.nextUrl.searchParams.get("limit") ?? undefined,
      offset: request.nextUrl.searchParams.get("offset") ?? undefined,
      daysWindow: request.nextUrl.searchParams.get("daysWindow") ?? undefined
    });

    const recommendations = await listRecommendations({
      direction: parsed.direction,
      limit: parsed.limit,
      offset: parsed.offset,
      daysWindow: parsed.daysWindow
    });

    return NextResponse.json({
      items: recommendations
    });
  } catch (error) {
    return NextResponse.json(
      {
        items: [],
        error: error instanceof Error ? error.message : "Failed to load recommendations"
      },
      {
        status: 503
      }
    );
  }
}

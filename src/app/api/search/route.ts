import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { searchPaperCatalog } from "@/server/papers/query-service";

const querySchema = z.object({
  q: z.string().trim().min(1).max(200),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20)
});

export async function GET(request: NextRequest) {
  try {
    const parsed = querySchema.parse({
      q: request.nextUrl.searchParams.get("q") ?? undefined,
      limit: request.nextUrl.searchParams.get("limit") ?? undefined
    });

    const results = await searchPaperCatalog({
      query: parsed.q,
      limit: parsed.limit
    });

    return NextResponse.json({
      query: parsed.q,
      items: results
    });
  } catch (error) {
    return NextResponse.json(
      {
        items: [],
        error: error instanceof Error ? error.message : "Failed to search papers"
      },
      {
        status: 400
      }
    );
  }
}

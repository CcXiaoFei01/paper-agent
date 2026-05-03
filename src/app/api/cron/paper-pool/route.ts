import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { runPaperPoolRefresh } from "@/server/papers/maintenance";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  maxResults: z.coerce.number().int().min(1).max(100).optional(),
  prepareLimit: z.coerce.number().int().min(1).max(100).optional(),
  batchSize: z.coerce.number().int().min(1).max(20).optional(),
  maxRounds: z.coerce.number().int().min(1).max(50).optional()
});

function isAuthorized(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET?.trim();

  if (!cronSecret) {
    return {
      ok: false,
      reason: "CRON_SECRET is not configured"
    };
  }

  const authorization = request.headers.get("authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";

  if (token !== cronSecret) {
    return {
      ok: false,
      reason: "Unauthorized"
    };
  }

  return {
    ok: true,
    reason: null
  };
}

export async function GET(request: NextRequest) {
  const auth = isAuthorized(request);

  if (!auth.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: auth.reason
      },
      {
        status: auth.reason === "Unauthorized" ? 401 : 503,
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  }

  try {
    const parsed = querySchema.parse({
      maxResults: request.nextUrl.searchParams.get("maxResults") ?? undefined,
      prepareLimit: request.nextUrl.searchParams.get("prepareLimit") ?? undefined,
      batchSize: request.nextUrl.searchParams.get("batchSize") ?? undefined,
      maxRounds: request.nextUrl.searchParams.get("maxRounds") ?? undefined
    });

    const summary = await runPaperPoolRefresh(parsed);

    return NextResponse.json(
      {
        ok: true,
        summary
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error: error instanceof Error ? error.message : "Failed to refresh paper pool"
      },
      {
        status: 500,
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  }
}

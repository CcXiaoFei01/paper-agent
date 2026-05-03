import { NextRequest, NextResponse } from "next/server";

import { resolveAndGenerateBrief } from "@/server/papers/service";

export async function POST(request: NextRequest) {
  const formData = await request.formData();
  const query = String(formData.get("q") ?? "").trim();

  if (!query) {
    return NextResponse.redirect(new URL("/", request.url), 303);
  }

  const result = await resolveAndGenerateBrief(query);

  if (result.status !== "resolved") {
    const redirectUrl = new URL(`/resolve?q=${encodeURIComponent(query)}`, request.url);
    return NextResponse.redirect(redirectUrl, 303);
  }

  const redirectUrl = new URL(`/papers/${result.paperId}`, request.url);

  if ("prepStatus" in result && result.prepStatus) {
    redirectUrl.searchParams.set("prep", result.prepStatus);
  }

  if ("briefStatus" in result && result.briefStatus) {
    redirectUrl.searchParams.set("brief", result.briefStatus);
  }

  if ("reason" in result && result.reason) {
    redirectUrl.searchParams.set("reason", result.reason);
  }

  return NextResponse.redirect(redirectUrl, 303);
}

import { redirect } from "next/navigation";

import { normalizeArxivInput } from "@/server/papers/arxiv";

export const dynamic = "force-dynamic";

type LookupPageProps = {
  searchParams?: Promise<{
    q?: string;
  }>;
};

export default async function LookupPage({ searchParams }: LookupPageProps) {
  const resolvedSearchParams = (await searchParams) ?? {};
  const query = resolvedSearchParams.q?.trim() ?? "";

  if (!query) {
    redirect("/");
  }

  if (normalizeArxivInput(query)) {
    redirect(`/resolve?q=${encodeURIComponent(query)}`);
  }

  redirect(`/search?q=${encodeURIComponent(query)}`);
}

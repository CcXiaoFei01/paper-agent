import Link from "next/link";
import { redirect } from "next/navigation";

import { resolvePaperInput } from "@/server/papers/service";

export const dynamic = "force-dynamic";

type ResolvePageProps = {
  searchParams?: Promise<{
    q?: string;
  }>;
};

export default async function ResolvePage({ searchParams }: ResolvePageProps) {
  const resolvedSearchParams = (await searchParams) ?? {};
  const query = resolvedSearchParams.q?.trim() ?? "";

  if (!query) {
    redirect("/");
  }

  const result = await resolvePaperInput(query);

  if (result.status === "resolved") {
    redirect(`/papers/${result.paperId}`);
  }

  return (
    <main
      style={{
        minHeight: "100vh",
        padding: "40px 20px 72px"
      }}
    >
      <section
        style={{
          maxWidth: 760,
          margin: "0 auto",
          display: "grid",
          gap: 20
        }}
      >
        <Link
          href="/"
          style={{
            color: "var(--accent)",
            fontSize: 14
          }}
        >
          ← 返回首页
        </Link>

        <section
          style={{
            background: "white",
            border: "1px solid var(--border)",
            borderRadius: 28,
            padding: 28,
            display: "grid",
            gap: 16
          }}
        >
          <p
            style={{
              margin: 0,
              color: "var(--accent)",
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              fontSize: 12
            }}
          >
            Resolve Result
          </p>

          <h1
            style={{
              margin: 0,
              fontSize: "clamp(2rem, 5vw, 3.2rem)",
              lineHeight: 1.02
            }}
          >
            当前还没能直接打开这条输入。
          </h1>

          <p
            style={{
              margin: 0,
              color: "var(--muted)",
              lineHeight: 1.7
            }}
          >
            {result.message}
          </p>

          <div
            style={{
              borderRadius: 20,
              padding: 18,
              background: "var(--panel)",
              border: "1px solid var(--border)",
              color: "var(--muted)",
              lineHeight: 1.7
            }}
          >
            当前输入内容：
            <br />
            <strong style={{ color: "var(--text)" }}>{query}</strong>
          </div>

          <div
            style={{
              display: "grid",
              gap: 8,
              color: "var(--muted)",
              lineHeight: 1.7
            }}
          >
            <strong style={{ color: "var(--text)" }}>当前第一版建议：</strong>
            <span>1. 粘贴 arXiv 链接，例如 `https://arxiv.org/abs/2604.21927`</span>
            <span>2. 或直接输入 arXiv ID，例如 `2604.21927`</span>
            <span>3. 如果你想按标题或关键词找论文，可以回到首页使用“搜索论文”入口</span>
            <span>4. OpenReview 链接解析会按后续计划补上</span>
          </div>
        </section>
      </section>
    </main>
  );
}

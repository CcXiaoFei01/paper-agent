"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState, useTransition } from "react";

import { NavigationLink } from "@/components/navigation-link";
import { useNavigationProgress } from "@/components/navigation-progress";

import styles from "./page.module.css";

export function HomeSearchForm() {
  const router = useRouter();
  const { showNavigationProgress } = useNavigationProgress();
  const [query, setQuery] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmed = query.trim();

    if (!trimmed) {
      return;
    }

    showNavigationProgress({
      title: "正在检索论文"
    });

    startTransition(() => {
      router.push(`/lookup?q=${encodeURIComponent(trimmed)}`);
    });
  }

  return (
    <form onSubmit={handleSubmit} className={styles.searchForm}>
      <div className={styles.searchRow}>
        <input
          type="text"
          name="q"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="粘贴 arXiv 链接、输入 arXiv ID、关键词或论文标题"
          className={styles.searchInput}
          autoComplete="off"
        />
        <button
          type="submit"
          className={isPending ? `${styles.searchButton} ${styles.searchButtonPending}` : styles.searchButton}
          disabled={isPending || query.trim().length === 0}
          aria-busy={isPending}
        >
          {isPending ? "正在检索..." : "开始检索"}
        </button>
      </div>

      <div className={styles.quickLinks}>
        <NavigationLink
          href="/lookup?q=2604.21927"
          className={styles.quickLink}
          pendingTitle="正在识别论文链接"
        >
          试试 arXiv ID
        </NavigationLink>
        <NavigationLink
          href="/lookup?q=retrieval%20augmented%20generation"
          className={styles.quickLink}
          pendingTitle="正在检索论文"
        >
          试试研究关键词
        </NavigationLink>
        <NavigationLink
          href="/search?q=multimodal%20reasoning"
          className={styles.quickLink}
          pendingTitle="正在打开论文池"
        >
          浏览本地论文池
        </NavigationLink>
      </div>
    </form>
  );
}

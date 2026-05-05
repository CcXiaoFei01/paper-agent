"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type FavoriteToggleButtonProps = {
  paperId: string;
  isFavorited: boolean;
};

type FavoriteResponse = {
  ok?: boolean;
  status?: string;
};

export function FavoriteToggleButton({
  paperId,
  isFavorited
}: FavoriteToggleButtonProps) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);
  const [optimisticFavorited, setOptimisticFavorited] = useState(isFavorited);

  return (
    <button
      type="button"
      disabled={isPending}
      aria-busy={isPending}
      onClick={async () => {
        if (isPending) {
          return;
        }

        const previous = optimisticFavorited;
        const next = !previous;

        setIsPending(true);
        setOptimisticFavorited(next);

        try {
          const formData = new FormData();
          const response = await fetch(`/api/papers/${paperId}/favorite?format=json`, {
            method: "POST",
            body: formData,
            cache: "no-store"
          });

          const payload = (await response.json()) as FavoriteResponse;

          if (!response.ok || !payload.ok) {
            throw new Error("favorite toggle failed");
          }

          router.refresh();
        } catch {
          setOptimisticFavorited(previous);
        } finally {
          setIsPending(false);
        }
      }}
      style={{
        width: "100%",
        padding: "12px 14px",
        borderRadius: 16,
        border: "1px solid var(--border)",
        background: optimisticFavorited ? "rgba(150, 86, 107, 0.08)" : "white",
        color: optimisticFavorited ? "var(--favorite)" : "var(--accent)",
        fontSize: 14,
        cursor: isPending ? "progress" : "pointer",
        opacity: isPending ? 0.78 : 1
      }}
    >
      {isPending
        ? optimisticFavorited
          ? "正在收藏..."
          : "正在移出..."
        : optimisticFavorited
          ? "取消收藏"
          : "收藏"}
    </button>
  );
}

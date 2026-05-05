"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type BriefStatus = "pending" | "processing" | "completed" | "degraded" | "failed";

type BriefGenerationControlProps = {
  paperId: string;
  briefGenerationStatus: BriefStatus;
  hasVisibleBrief: boolean;
};

type GenerationResponse = {
  ok?: boolean;
  status?: string;
  briefId?: string;
  reason?: string;
};

export function BriefGenerationControl({
  paperId,
  briefGenerationStatus,
  hasVisibleBrief
}: BriefGenerationControlProps) {
  const router = useRouter();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const canPoll = briefGenerationStatus === "pending" || briefGenerationStatus === "processing";

  useEffect(() => {
    if (!canPoll) {
      return;
    }

    const timer = window.setInterval(() => {
      router.refresh();
    }, 8000);

    return () => {
      window.clearInterval(timer);
    };
  }, [canPoll, router]);

  const startGeneration = useCallback(async () => {
    if (isSubmitting) {
      return;
    }

    setIsSubmitting(true);

    try {
      const quickResponse = await fetch(`/api/papers/${paperId}/generate-quick-brief`, {
        method: "POST",
        cache: "no-store"
      });

      const quickPayload = (await quickResponse.json()) as GenerationResponse;

      if (!quickResponse.ok || quickPayload.status === "failed" || quickPayload.status === "not_found") {
        throw new Error(quickPayload.reason || "快速版速览生成失败");
      }

      router.refresh();

      void fetch(`/api/papers/${paperId}/upgrade-brief`, {
        method: "POST",
        cache: "no-store"
      })
        .then(async (response) => {
          const payload = (await response.json()) as GenerationResponse;

          if (!response.ok || payload.status === "failed" || payload.status === "not_found") {
            throw new Error(payload.reason || "完整版速览生成失败");
          }
        })
        .catch(() => {})
        .finally(() => {
          router.refresh();
        });
    } catch (error) {
      router.refresh();
    } finally {
      setIsSubmitting(false);
    }
  }, [isSubmitting, paperId, router]);

  const buttonText = isSubmitting
    ? "正在生成..."
    : briefGenerationStatus === "failed"
      ? "重新生成速览"
      : hasVisibleBrief
        ? "重新生成完整版"
        : "生成结构化速览";

  return (
    <button
      type="button"
      onClick={() => {
        void startGeneration();
      }}
      disabled={isSubmitting}
      aria-busy={isSubmitting || canPoll}
      style={{
        width: "100%",
        padding: "12px 16px",
        borderRadius: 16,
        border: "none",
        background: "var(--accent)",
        color: "white",
        fontSize: 14,
        fontWeight: 600,
        lineHeight: 1.2,
        cursor: isSubmitting ? "progress" : "pointer",
        opacity: isSubmitting ? 0.84 : 1
      }}
    >
      {buttonText}
    </button>
  );
}

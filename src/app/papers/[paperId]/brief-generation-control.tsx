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
  const [message, setMessage] = useState<string | null>(null);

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
    setMessage("正在生成快速版速览。");

    try {
      const quickResponse = await fetch(`/api/papers/${paperId}/generate-quick-brief`, {
        method: "POST",
        cache: "no-store"
      });

      const quickPayload = (await quickResponse.json()) as GenerationResponse;

      if (!quickResponse.ok || quickPayload.status === "failed" || quickPayload.status === "not_found") {
        throw new Error(quickPayload.reason || "快速版速览生成失败");
      }

      setMessage("快速版已生成，正在后台补全完整版。");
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
        .catch((error) => {
          setMessage(
            error instanceof Error
              ? `完整版补全中断：${error.message}`
              : "完整版补全中断，请稍后重试。"
          );
        })
        .finally(() => {
          router.refresh();
        });
    } catch (error) {
      setMessage(error instanceof Error ? `生成中断：${error.message}` : "生成中断，请稍后重试。");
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

  const infoMessage =
    message ??
    (canPoll
      ? hasVisibleBrief
        ? "当前显示的是快速版速览，完整版生成完成后会自动替换。"
        : "速览仍在处理中，页面会自动刷新检查最新结果。"
      : null);

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <button
        type="button"
        onClick={() => {
          void startGeneration();
        }}
        disabled={isSubmitting}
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

      {infoMessage ? (
        <div
          style={{
            borderRadius: 14,
            padding: "10px 12px",
            background: "rgba(90, 109, 95, 0.08)",
            border: "1px solid rgba(90, 109, 95, 0.12)",
            color: "var(--muted)",
            fontSize: 13,
            lineHeight: 1.5
          }}
        >
          {infoMessage}
        </div>
      ) : null}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

type BriefStatus = "pending" | "processing" | "completed" | "degraded" | "failed";

type BriefGenerationControlProps = {
  paperId: string;
  briefGenerationStatus: BriefStatus;
};

type PrepareResponse = {
  ok: boolean;
  status?: string;
  prepStatus?: string;
  briefStatus?: string;
  briefId?: string;
  reason?: string;
};

type GenerateResponse = {
  ok?: boolean;
  status?: string;
  reason?: string;
};

function buildCleanUrl(pathname: string, searchParams: URLSearchParams) {
  const nextParams = new URLSearchParams(searchParams);
  nextParams.delete("autostart");
  const query = nextParams.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function BriefGenerationControl({
  paperId,
  briefGenerationStatus
}: BriefGenerationControlProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const startedRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const cleanUrl = useMemo(
    () => buildCleanUrl(pathname, new URLSearchParams(searchParams.toString())),
    [pathname, searchParams]
  );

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
    setMessage("正在准备正文并生成速览，页面会自动刷新。");

    try {
      const prepareFormData = new FormData();
      prepareFormData.set("redirectTo", pathname);
      prepareFormData.set("forceRegenerate", briefGenerationStatus === "failed" ? "1" : "0");

      const prepareResponse = await fetch(`/api/papers/${paperId}/prepare-and-generate?format=json`, {
        method: "POST",
        body: prepareFormData,
        cache: "no-store"
      });

      const preparePayload = (await prepareResponse.json()) as PrepareResponse;

      if (!prepareResponse.ok || preparePayload.status === "failed" || preparePayload.status === "not_found") {
        throw new Error(preparePayload.reason || "准备速览输入失败");
      }

      setMessage("正文已准备，正在生成结构化速览。");

      const generateFormData = new FormData();
      generateFormData.set("redirectTo", pathname);
      generateFormData.set("forceRegenerate", briefGenerationStatus === "failed" ? "1" : "0");

      const generateResponse = await fetch(`/api/papers/${paperId}/generate-brief?format=json`, {
        method: "POST",
        body: generateFormData,
        cache: "no-store"
      });

      const generatePayload = (await generateResponse.json()) as GenerateResponse;

      if (
        !generateResponse.ok ||
        generatePayload.status === "failed" ||
        generatePayload.status === "missing_config" ||
        generatePayload.status === "not_found"
      ) {
        throw new Error(generatePayload.reason || "结构化速览生成失败");
      }

      setMessage("速览已生成完成，正在刷新页面。");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? `生成中断：${error.message}` : "生成中断，请稍后重试。");
      router.refresh();
    } finally {
      setIsSubmitting(false);
    }
  }, [briefGenerationStatus, isSubmitting, paperId, pathname, router]);

  useEffect(() => {
    if (searchParams.get("autostart") !== "1" || startedRef.current) {
      return;
    }

    startedRef.current = true;
    router.replace(cleanUrl, { scroll: false });
    void startGeneration();
  }, [cleanUrl, router, searchParams, startGeneration]);

  const buttonText = isSubmitting
    ? "正在生成..."
    : briefGenerationStatus === "failed"
      ? "重新生成速览"
      : "生成结构化速览";

  const infoMessage =
    message ??
    (canPoll ? "速览仍在处理中，页面会自动刷新检查最新结果。" : null);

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

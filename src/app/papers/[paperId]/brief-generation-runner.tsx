"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

type BriefGenerationRunnerProps = {
  paperId: string;
  briefGenerationStatus: "pending" | "processing" | "completed" | "degraded" | "failed";
};

function buildCleanUrl(pathname: string, searchParams: URLSearchParams) {
  const nextParams = new URLSearchParams(searchParams);
  nextParams.delete("autostart");
  const query = nextParams.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function BriefGenerationRunner({
  paperId,
  briefGenerationStatus
}: BriefGenerationRunnerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const startedRef = useRef(false);
  const [isRunning, setIsRunning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const autostart = searchParams.get("autostart") === "1";
  const canPoll =
    briefGenerationStatus === "pending" || briefGenerationStatus === "processing";
  const cleanUrl = useMemo(
    () => buildCleanUrl(pathname, new URLSearchParams(searchParams.toString())),
    [pathname, searchParams]
  );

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

  useEffect(() => {
    if (!autostart || startedRef.current) {
      return;
    }

    startedRef.current = true;
    setIsRunning(true);
    setErrorMessage(null);
    router.replace(cleanUrl, { scroll: false });

    const formData = new FormData();
    formData.set("redirectTo", pathname);

    fetch(`/api/papers/${paperId}/generate-brief?format=json`, {
      method: "POST",
      body: formData,
      cache: "no-store"
    })
      .then(async (response) => {
        const payload = (await response.json()) as {
          ok?: boolean;
          status?: string;
          reason?: string;
        };

        if (!response.ok || payload.status === "failed" || payload.status === "missing_config") {
          throw new Error(payload.reason || "Brief generation failed");
        }
      })
      .catch((error) => {
        setErrorMessage(error instanceof Error ? error.message : "速览生成失败，请稍后重试。");
      })
      .finally(() => {
        setIsRunning(false);
        router.refresh();
      });
  }, [autostart, cleanUrl, paperId, pathname, router]);

  if (!isRunning && !errorMessage && !canPoll) {
    return null;
  }

  return (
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
      {errorMessage
        ? `速览生成中断：${errorMessage}`
        : isRunning
          ? "速览正在后台生成，页面会在完成后自动刷新。"
          : "速览仍在处理中，页面会自动刷新检查最新结果。"}
    </div>
  );
}

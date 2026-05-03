"use client";

import { useState } from "react";

import type { PaperQuiz } from "@/server/papers/types";

type QuizPanelProps = {
  paperId: string;
  quiz: PaperQuiz;
};

type QuizResultState =
  | {
      type: "submitted";
      score: number;
      total: number;
    }
  | {
      type: "skipped";
    }
  | null;

type ModalState =
  | {
      score: number;
      total: number;
    }
  | null;

function getResultMessage(score: number, total: number) {
  if (total <= 0) {
    return "这次小测没有可评分的题目。";
  }

  const ratio = score / total;

  if (ratio >= 1) {
    return "你已经抓住这篇论文的核心信息了。";
  }

  if (ratio >= 0.5) {
    return "你已经理解了大部分重点，再回看方法和结果会更稳。";
  }

  return "先别急着继续精读，建议回看速览里的研究问题和方法概述。";
}

export function QuizPanel({ paperId, quiz }: QuizPanelProps) {
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, string>>({});
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<QuizResultState>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function postQuiz(intent: "submit" | "skip") {
    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const formData = new FormData();
      formData.set("intent", intent);
      formData.set("redirectTo", `/papers/${paperId}`);
      formData.set("responseMode", "json");

      if (intent === "submit") {
        for (const question of quiz.questions) {
          const value = selectedAnswers[question.id];

          if (value) {
            formData.set(`answer_${question.id}`, value);
          }
        }
      }

      const response = await fetch(`/api/papers/${paperId}/quiz`, {
        method: "POST",
        body: formData
      });

      if (!response.ok) {
        throw new Error("quiz_request_failed");
      }

      const data = (await response.json()) as
        | {
            quiz: "submitted";
            score: number;
            total: number;
          }
        | {
            quiz: "skipped";
          }
        | {
            quiz: "unavailable";
          };

      if (data.quiz === "submitted") {
        setResult({
          type: "submitted",
          score: data.score,
          total: data.total
        });
        setModal({
          score: data.score,
          total: data.total
        });
        setIsCollapsed(true);
        return;
      }

      if (data.quiz === "skipped") {
        setResult({
          type: "skipped"
        });
        setIsCollapsed(true);
        return;
      }

      setErrorMessage("当前暂时无法提交理解测试，请稍后再试。");
    } catch {
      setErrorMessage("当前暂时无法提交理解测试，请稍后再试。");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isCollapsed) {
    return (
      <>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            padding: "12px 14px",
            borderRadius: 16,
            background: "var(--panel)",
            border: "1px solid var(--border)"
          }}
        >
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <strong style={{ fontSize: 14 }}>本次理解测试</strong>
            <span style={{ color: "var(--muted)", fontSize: 14 }}>
              {result?.type === "submitted"
                ? `已完成，得分 ${result.score}/${result.total}`
                : "已跳过"}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setIsCollapsed(false)}
            style={{
              padding: "8px 12px",
              borderRadius: 999,
              border: "1px solid var(--border)",
              background: "white",
              color: "var(--muted)",
              fontSize: 13,
              cursor: "pointer"
            }}
          >
            重新展开
          </button>
        </div>

        {modal ? (
          <div
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.22)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 20,
              zIndex: 50
            }}
          >
            <div
              style={{
                width: "min(420px, 100%)",
                borderRadius: 24,
                background: "white",
                border: "1px solid var(--border)",
                boxShadow: "0 24px 60px rgba(15, 23, 42, 0.12)",
                padding: 24,
                display: "grid",
                gap: 12
              }}
            >
              <div style={{ display: "grid", gap: 6 }}>
                <strong style={{ fontSize: 20 }}>理解测试结果</strong>
                <span style={{ color: "var(--muted)", lineHeight: 1.7 }}>
                  你本次答对了 {modal.score} / {modal.total} 题。
                </span>
              </div>

              <div
                style={{
                  borderRadius: 16,
                  background: "var(--panel)",
                  border: "1px solid var(--border)",
                  padding: 14,
                  lineHeight: 1.7,
                  color: "var(--text)"
                }}
              >
                {getResultMessage(modal.score, modal.total)}
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  onClick={() => setModal(null)}
                  style={{
                    padding: "10px 14px",
                    borderRadius: 999,
                    border: "none",
                    background: "var(--accent)",
                    color: "white",
                    fontSize: 14,
                    cursor: "pointer"
                  }}
                >
                  知道了
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <p style={{ margin: 0, color: "var(--muted)", lineHeight: 1.7 }}>
        用几道轻量问题快速检查你是否真正理解了这篇论文，也可以先跳过。
      </p>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void postQuiz("submit");
        }}
        style={{ display: "grid", gap: 16 }}
      >
        {quiz.questions.map((question, index) => (
          <fieldset
            key={question.id}
            style={{
              margin: 0,
              border: "1px solid var(--border)",
              borderRadius: 20,
              padding: 18,
              display: "grid",
              gap: 12
            }}
          >
            <legend style={{ padding: "0 8px", fontWeight: 600 }}>{`问题 ${index + 1}`}</legend>
            <div style={{ lineHeight: 1.7 }}>{question.prompt}</div>
            <div style={{ display: "grid", gap: 10 }}>
              {question.options.map((option) => (
                <label
                  key={option.id}
                  style={{
                    display: "flex",
                    gap: 10,
                    alignItems: "flex-start",
                    padding: 12,
                    borderRadius: 16,
                    background:
                      selectedAnswers[question.id] === option.id ? "rgba(90, 109, 95, 0.08)" : "var(--panel)",
                    border: "1px solid var(--border)",
                    cursor: "pointer"
                  }}
                >
                  <input
                    type="radio"
                    name={`answer_${question.id}`}
                    value={option.id}
                    checked={selectedAnswers[question.id] === option.id}
                    onChange={() =>
                      setSelectedAnswers((current) => ({
                        ...current,
                        [question.id]: option.id
                      }))
                    }
                  />
                  <span style={{ lineHeight: 1.7 }}>{option.text}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}

        {errorMessage ? (
          <div
            style={{
              padding: "12px 14px",
              borderRadius: 16,
              border: "1px solid rgba(150, 86, 107, 0.16)",
              background: "rgba(150, 86, 107, 0.06)",
              color: "var(--favorite)",
              lineHeight: 1.7
            }}
          >
            {errorMessage}
          </div>
        ) : null}

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button
            type="submit"
            disabled={isSubmitting}
            style={{
              padding: "10px 14px",
              borderRadius: 999,
              border: "none",
              background: "var(--accent)",
              color: "white",
              fontSize: 14,
              cursor: isSubmitting ? "wait" : "pointer",
              opacity: isSubmitting ? 0.72 : 1
            }}
          >
            {isSubmitting ? "提交中..." : "提交小测"}
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void postQuiz("skip")}
            style={{
              padding: "10px 14px",
              borderRadius: 999,
              border: "1px solid var(--border)",
              background: "white",
              color: "var(--muted)",
              fontSize: 14,
              cursor: isSubmitting ? "wait" : "pointer",
              opacity: isSubmitting ? 0.72 : 1
            }}
          >
            跳过小测
          </button>
        </div>
      </form>
    </div>
  );
}

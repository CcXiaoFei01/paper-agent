import { NextRequest, NextResponse } from "next/server";

import { getPaperDetailSafe } from "@/server/papers/query-service";
import { getAnonymousTokenFromRequest } from "@/server/papers/anonymous-user";
import { recordQuizCompletion, recordQuizSkip } from "@/server/papers/engagement";
import { buildPaperQuiz } from "@/server/papers/quiz";

type RouteContext = {
  params: Promise<{
    paperId: string;
  }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  const { paperId } = await context.params;
  const formData = await request.formData();
  const intent =
    typeof formData.get("intent") === "string" ? String(formData.get("intent")) : "submit";
  const responseMode =
    typeof formData.get("responseMode") === "string" ? String(formData.get("responseMode")) : "redirect";
  const redirectTo =
    typeof formData.get("redirectTo") === "string"
      ? String(formData.get("redirectTo"))
      : `/papers/${paperId}`;
  const redirectUrl = new URL(redirectTo, request.url);
  const anonToken = getAnonymousTokenFromRequest(request);

  const respond = (payload: Record<string, unknown>) => {
    if (responseMode === "json") {
      return NextResponse.json(payload);
    }

    if (payload.quiz === "skipped") {
      redirectUrl.searchParams.set("quiz", "skipped");
      return NextResponse.redirect(redirectUrl, 303);
    }

    if (payload.quiz === "unavailable") {
      redirectUrl.searchParams.set("quiz", "unavailable");
      return NextResponse.redirect(redirectUrl, 303);
    }

    if (payload.quiz === "submitted") {
      redirectUrl.searchParams.set("quiz", "submitted");
      redirectUrl.searchParams.set("score", String(payload.score ?? 0));
      redirectUrl.searchParams.set("total", String(payload.total ?? 0));
      return NextResponse.redirect(redirectUrl, 303);
    }

    redirectUrl.searchParams.set("quiz", "unavailable");
    return NextResponse.redirect(redirectUrl, 303);
  };

  if (intent === "skip") {
    await recordQuizSkip(anonToken, paperId);
    return respond({
      quiz: "skipped"
    });
  }

  const paper = await getPaperDetailSafe(paperId);

  if (!paper) {
    return respond({
      quiz: "unavailable"
    });
  }

  const quiz = buildPaperQuiz(paper);
  const totalQuestions = quiz.questions.length;
  let correctAnswers = 0;

  for (const question of quiz.questions) {
    const answer =
      typeof formData.get(`answer_${question.id}`) === "string"
        ? String(formData.get(`answer_${question.id}`))
        : null;

    if (answer && answer === question.correctOptionId) {
      correctAnswers += 1;
    }
  }

  await recordQuizCompletion({
    anonToken,
    paperId,
    correctAnswers,
    totalQuestions
  });

  return respond({
    quiz: "submitted",
    score: correctAnswers,
    total: totalQuestions
  });
}

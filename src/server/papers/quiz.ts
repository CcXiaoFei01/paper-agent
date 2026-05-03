import type { PaperDetail, PaperQuiz, QuizOption, QuizQuestion } from "./types";

function compactText(value: string | null | undefined, maxLength = 110) {
  const normalized = (value ?? "").replace(/\s+/g, " ").trim();

  if (!normalized) {
    return "";
  }

  return normalized.length > maxLength ? `${normalized.slice(0, maxLength - 1)}…` : normalized;
}

function uniqueTexts(values: Array<string | null | undefined>) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const value of values) {
    const normalized = compactText(value);

    if (!normalized) {
      continue;
    }

    const key = normalized.toLowerCase();

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(normalized);
  }

  return result;
}

function toOptions(
  correctText: string,
  distractorTexts: Array<string | null | undefined>
): QuizOption[] {
  const options = uniqueTexts([correctText, ...distractorTexts]).slice(0, 4);

  return options.map((text, index) => ({
    id: `option_${index + 1}`,
    text
  }));
}

function buildQuestion(input: {
  id: string;
  prompt: string;
  correctText: string | null | undefined;
  distractorTexts: Array<string | null | undefined>;
  explanation: string | null | undefined;
}): QuizQuestion | null {
  const correctText = compactText(input.correctText);

  if (!correctText) {
    return null;
  }

  const options = toOptions(correctText, input.distractorTexts);
  const correctOption = options.find((option) => option.text === correctText);

  if (!correctOption || options.length < 2) {
    return null;
  }

  return {
    id: input.id,
    prompt: input.prompt,
    options,
    correctOptionId: correctOption.id,
    explanation: compactText(input.explanation ?? correctText, 180)
  };
}

export function buildPaperQuiz(paper: PaperDetail): PaperQuiz {
  const brief = paper.latestBrief;

  if (!brief || (brief.generationStatus !== "completed" && brief.generationStatus !== "degraded")) {
    return {
      questions: []
    };
  }

  const fallbackDistractors = [
    "这篇论文主要是在整理研究背景，没有提出明确方法。",
    "论文重点是汇总数据集，不强调模型设计。",
    "它主要讨论实验设置，对核心问题本身着墨不多。"
  ];

  const problemQuestion = buildQuestion({
    id: "main_problem",
    prompt: "这篇论文主要想解决什么问题？",
    correctText: brief.researchProblem ?? brief.oneSentenceTakeaway ?? brief.summary,
    distractorTexts: [
      brief.methodSummary,
      brief.keyResults[0],
      brief.limitations[0],
      ...fallbackDistractors
    ],
    explanation: brief.researchProblem ?? brief.oneSentenceTakeaway ?? brief.summary
  });

  const methodQuestion = buildQuestion({
    id: "method_summary",
    prompt: "下面哪一项最接近论文的方法思路？",
    correctText: brief.methodSummary ?? brief.coreInnovations[0] ?? brief.summary,
    distractorTexts: [
      brief.researchProblem,
      brief.keyResults[0],
      brief.limitations[0],
      brief.worthReadingReason,
      ...fallbackDistractors
    ],
    explanation: brief.methodSummary ?? brief.coreInnovations[0] ?? brief.summary
  });

  return {
    questions: [problemQuestion, methodQuestion].filter((question): question is QuizQuestion =>
      Boolean(question)
    )
  };
}

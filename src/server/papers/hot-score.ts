import type { DirectionTag } from "./types";

const HIGH_SIGNAL_PATTERNS = [/\bbenchmark\b/i, /\bsota\b/i, /\befficient\b/i];

function diffInDays(date: Date, now: Date) {
  const msPerDay = 1000 * 60 * 60 * 24;
  return Math.floor((now.getTime() - date.getTime()) / msPerDay);
}

export function computeHotScore(input: {
  title: string;
  abstract: string;
  publishedAt: Date | null;
  directionTags: DirectionTag[];
  preferredDirection?: string | null;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const daysSincePublish = input.publishedAt ? diffInDays(input.publishedAt, now) : 30;
  const freshnessScore = Math.max(0, 7 - daysSincePublish) * 10;
  const matchesPrimaryDirection =
    input.preferredDirection && input.directionTags.includes(input.preferredDirection as DirectionTag)
      ? 20
      : 0;
  const multiTagBonus = Math.min(input.directionTags.filter((tag) => tag !== "other").length, 2) * 5;
  const keywordBonus = HIGH_SIGNAL_PATTERNS.some((pattern) =>
    pattern.test(`${input.title}\n${input.abstract}`)
  )
    ? 5
    : 0;

  return freshnessScore + matchesPrimaryDirection + multiTagBonus + keywordBonus;
}

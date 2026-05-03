import type { DirectionTag } from "./types";

const keywordRules: Array<{ tag: DirectionTag; patterns: RegExp[] }> = [
  {
    tag: "LLM",
    patterns: [
      /\bllm\b/i,
      /\blarge language model/i,
      /\bgpt\b/i,
      /\binstruction tuning/i,
      /\breasoning\b/i
    ]
  },
  {
    tag: "CV",
    patterns: [/\bvision\b/i, /\bimage\b/i, /\bvideo\b/i, /\bdetection\b/i, /\bsegmentation\b/i]
  },
  {
    tag: "推荐系统",
    patterns: [/\brecommend/i, /\brecommender/i, /ctr/i, /\branking\b/i]
  },
  {
    tag: "安全",
    patterns: [/\bsecurity\b/i, /\battack\b/i, /\bdefense\b/i, /\bprivacy\b/i, /\brobust/i]
  },
  {
    tag: "数据库",
    patterns: [/\bdatabase\b/i, /\bsql\b/i, /\bquery\b/i, /\btransaction\b/i, /\bdata management\b/i]
  },
  {
    tag: "系统",
    patterns: [/\bsystem\b/i, /\bsystems\b/i, /\bdistributed\b/i, /\bscheduling\b/i, /\bcompiler\b/i]
  }
];

const categoryRules: Array<{ tag: DirectionTag; patterns: RegExp[] }> = [
  {
    tag: "LLM",
    patterns: [/^cs\.CL$/i, /^cs\.AI$/i, /^cs\.LG$/i]
  },
  {
    tag: "CV",
    patterns: [/^cs\.CV$/i]
  },
  {
    tag: "推荐系统",
    patterns: [/^cs\.IR$/i]
  },
  {
    tag: "安全",
    patterns: [/^cs\.CR$/i]
  },
  {
    tag: "数据库",
    patterns: [/^cs\.DB$/i]
  },
  {
    tag: "系统",
    patterns: [/^cs\.DC$/i, /^cs\.OS$/i, /^cs\.PF$/i, /^cs\.AR$/i]
  }
];

export function inferDirectionTags(input: {
  title: string;
  abstract: string;
  primaryCategory: string | null;
}): DirectionTag[] {
  const haystack = `${input.title}\n${input.abstract}`;
  const tags = new Set<DirectionTag>();

  for (const rule of categoryRules) {
    if (rule.patterns.some((pattern) => pattern.test(input.primaryCategory ?? ""))) {
      tags.add(rule.tag);
    }
  }

  for (const rule of keywordRules) {
    if (rule.patterns.some((pattern) => pattern.test(haystack))) {
      tags.add(rule.tag);
    }
  }

  if (tags.size === 0) {
    tags.add("other");
  }

  return [...tags];
}

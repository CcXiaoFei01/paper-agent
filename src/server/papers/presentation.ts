import type { DirectionTag } from "./types";

export function formatPublishedDate(date: string | null) {
  if (!date) {
    return "发布时间待同步";
  }

  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date(date));
}

export function isValidDirectionTag(value: string | null | undefined): value is DirectionTag {
  return (
    value === "LLM" ||
    value === "CV" ||
    value === "推荐系统" ||
    value === "安全" ||
    value === "数据库" ||
    value === "系统" ||
    value === "other"
  );
}

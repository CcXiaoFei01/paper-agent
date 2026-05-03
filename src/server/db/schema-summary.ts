export const dbSchemaSummary = [
  {
    name: "papers",
    purpose: "论文主实体，支撑推荐、搜索和详情页。"
  },
  {
    name: "paper_briefs",
    purpose: "结构化速览、降级卡和失败状态统一落库。"
  },
  {
    name: "paper_sources",
    purpose: "追踪 metadata / abstract / pdf_text 抽取来源。"
  },
  {
    name: "anonymous_users",
    purpose: "匿名用户标识，支撑收藏和事件归因。"
  },
  {
    name: "favorites",
    purpose: "收藏关系表。"
  },
  {
    name: "events",
    purpose: "推荐、搜索、详情、收藏等行为埋点。"
  }
] as const;

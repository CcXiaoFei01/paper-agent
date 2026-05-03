# 论文推荐与速览 Agent 数据库 Schema 设计 v1

版本：v1  
日期：2026-04-24  
适用阶段：`Phase 0` 到 `Phase 5`  
输入依据：`paper-agent-dev-plan-v1.md`、`paper-agent-build-todo-v1.md`、`paper-agent-brief-schema-v1.md`

## 1. 设计目标

这份文档用于锁定第一版数据库边界，保证下面几条链路能共享同一套数据模型：

- `arXiv` 抓取与入库
- 推荐列表与搜索
- 结构化速览生成与降级
- 收藏与行为埋点

第一版目标不是做高度范式化的数据平台，而是做一套足够稳定、可追溯、可扩展的 MVP schema。

---

## 2. 设计原则

### 2.1 单体优先

- 第一版默认单库 `PostgreSQL`
- 不拆读写库
- 不引入单独搜索库

### 2.2 保留追溯能力

- 论文元数据必须能追到来源
- 结构化速览必须能追到 evidence
- 生成失败与降级必须可见

### 2.3 适度反范式化

第一版优先开发效率，因此：

- `authors` 用 JSON 数组，不拆作者表
- `direction_tags` 用字符串数组，不拆标签映射表
- `evidence_snippets` 用 JSON，不拆证据子表

这些都不是“最完美设计”，但对 MVP 成本最低，且后续仍可迁移。

### 2.4 版本与状态分离

- 速览内容和速览状态要分开考虑
- “成功生成”“降级生成”“失败记录”必须能明确区分

---

## 3. 命名约定

- 表名：复数小写下划线风格，如 `paper_briefs`
- 主键：统一 `id`
- 外键：`<entity>_id`
- 时间字段：统一 `created_at` / `updated_at`
- 布尔字段：用 `is_` / `can_` 前缀或明确语义名

---

## 4. 核心枚举

建议在应用层和数据库层同时定义这些枚举。

### 4.1 `paper_source_enum`

- `arxiv`
- `openreview`
- `manual`

### 4.2 `brief_mode_enum`

- `full_brief`
- `degraded_brief`

### 4.3 `brief_generation_status_enum`

- `pending`
- `processing`
- `completed`
- `degraded`
- `failed`

### 4.4 `source_content_type_enum`

- `metadata`
- `abstract`
- `pdf_text`

### 4.5 `event_name_enum`

第一版建议至少包含：

- `recommendation_impression`
- `recommendation_click`
- `search_submit`
- `search_result_click`
- `paper_detail_view`
- `brief_helpful_vote`
- `open_source_url`
- `favorite_add`
- `favorite_remove`
- `resolve_link_submit`
- `resolve_link_success`
- `resolve_link_failed`

---

## 5. 表结构总览

第一版建议先建 6 张核心表：

1. `papers`
2. `paper_briefs`
3. `paper_sources`
4. `anonymous_users`
5. `favorites`
6. `events`

---

## 6. `papers`

用途：

- 存论文主实体
- 支撑推荐、搜索、详情页

### 6.1 字段定义

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `uuid` | 主键 |
| `source` | `paper_source_enum` | 论文来源 |
| `source_paper_id` | `text` | 来源侧唯一 id，如 arXiv id |
| `title` | `text` | 论文标题 |
| `abstract` | `text` | 原始 abstract |
| `authors` | `jsonb` | 作者数组，第一版不拆表 |
| `published_at` | `timestamptz` | 发布时间 |
| `source_url` | `text` | 来源页面 |
| `pdf_url` | `text` | PDF 地址 |
| `primary_category` | `text` | 主分类，如 `cs.CL` |
| `direction_tags` | `text[]` | 内部方向标签，如 `LLM`、`CV` |
| `hot_score` | `integer` | 推荐排序分数 |
| `brief_mode` | `brief_mode_enum` nullable | 当前最新速览模式 |
| `brief_generation_status` | `brief_generation_status_enum` | 当前最新速览状态 |
| `latest_brief_id` | `uuid` nullable | 指向当前最新速览 |
| `ingested_at` | `timestamptz` | 首次入库时间 |
| `last_synced_at` | `timestamptz` | 最近一次同步时间 |
| `created_at` | `timestamptz` | 创建时间 |
| `updated_at` | `timestamptz` | 更新时间 |

### 6.2 约束

- 主键：`id`
- 唯一约束：`(source, source_paper_id)`
- `hot_score` 默认 `0`
- `brief_generation_status` 默认 `pending`

### 6.3 索引

- 唯一索引：`(source, source_paper_id)`
- 普通索引：`published_at`
- 普通索引：`hot_score DESC`
- GIN 索引：`direction_tags`
- 视情况加全文检索列后，再补搜索索引

### 6.4 设计取舍

- `authors` 不拆表：因为第一版没有按作者查询的强需求
- `latest_brief_id` 保留：便于详情页直接拿最新速览
- `brief_generation_status` 冗余在 `papers`：便于推荐列表和详情页快速显示状态

---

## 7. `paper_briefs`

用途：

- 存结构化速览内容
- 支持 `full_brief` / `degraded_brief`
- 支持失败记录与重试

### 7.1 字段定义

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `uuid` | 主键 |
| `paper_id` | `uuid` | 关联 `papers.id` |
| `mode` | `brief_mode_enum` nullable | `full_brief` 或 `degraded_brief` |
| `generation_status` | `brief_generation_status_enum` | 生成状态 |
| `language` | `text` | 第一版固定 `zh-CN` |
| `title` | `text` | 生成时使用的标题快照 |
| `research_problem` | `text` nullable | 完整速览字段 |
| `method_gap` | `text` nullable | 完整速览字段 |
| `core_innovations` | `jsonb` | 字符串数组 |
| `method_summary` | `text` nullable | 完整速览字段 |
| `datasets_tasks` | `jsonb` | 对象，包含 `items` 和 `status` |
| `key_results` | `jsonb` | 字符串数组 |
| `limitations` | `jsonb` | 字符串数组 |
| `worth_reading` | `text` nullable | `yes` / `no` |
| `worth_reading_confidence` | `text` nullable | `high` / `medium` / `low` |
| `worth_reading_reason` | `text` nullable | 结论理由 |
| `one_sentence_takeaway` | `text` nullable | 一句话结论 |
| `summary` | `text` nullable | 降级摘要 |
| `summary_source` | `text` nullable | `abstract_translation` / `abstract_rewrite` |
| `why_degraded` | `text` nullable | 降级原因 |
| `known_limits` | `jsonb` | 降级模式限制说明 |
| `missing_capabilities` | `jsonb` | 降级模式缺失能力 |
| `can_judge_worth_reading` | `boolean` nullable | 降级模式固定 `false` |
| `user_message` | `text` nullable | 面向用户的降级提示 |
| `evidence_snippets` | `jsonb` | evidence 数组 |
| `used_pdf_text` | `boolean` | 是否使用正文文本 |
| `used_abstract` | `boolean` | 是否使用 abstract |
| `warning_flags` | `jsonb` | warning 枚举数组 |
| `model_name` | `text` nullable | 生成模型名 |
| `model_provider` | `text` nullable | 模型提供方 |
| `prompt_version` | `text` nullable | prompt 版本号 |
| `source_snapshot_hash` | `text` nullable | 输入内容哈希，用于去重与排查 |
| `retry_count` | `integer` | 已重试次数 |
| `error_type` | `text` nullable | 失败类型 |
| `error_message` | `text` nullable | 失败信息 |
| `started_at` | `timestamptz` nullable | 开始生成时间 |
| `completed_at` | `timestamptz` nullable | 完成时间 |
| `created_at` | `timestamptz` | 创建时间 |
| `updated_at` | `timestamptz` | 更新时间 |

### 7.2 约束

- 主键：`id`
- 外键：`paper_id -> papers.id`
- `generation_status` 默认 `pending`
- `retry_count` 默认 `0`
- `core_innovations`、`datasets_tasks`、`key_results`、`limitations`、`known_limits`、`missing_capabilities`、`evidence_snippets`、`warning_flags` 默认空 JSON

### 7.3 索引

- 普通索引：`paper_id`
- 普通索引：`generation_status`
- 普通索引：`completed_at DESC`
- 组合索引：`(paper_id, created_at DESC)`

### 7.4 设计取舍

- 允许一篇论文对应多条 `paper_briefs`
  - 原因：后续可能重生成、切换 prompt、切换模型
- 第一版不单独拆 `brief_failures` 表
  - 失败记录直接写在 `paper_briefs`
- `mode` 可为空
  - 原因：失败状态下不一定能产出 `full_brief` 或 `degraded_brief`

---

## 8. `paper_sources`

用途：

- 记录论文内容来源和抽取结果
- 支撑追溯、调试、重生成

### 8.1 字段定义

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `uuid` | 主键 |
| `paper_id` | `uuid` | 关联 `papers.id` |
| `source_type` | `source_content_type_enum` | 来源类型 |
| `source_url` | `text` | 内容来源地址 |
| `content_hash` | `text` nullable | 原始内容哈希 |
| `raw_content` | `text` nullable | 原始抓取内容，可选 |
| `normalized_content` | `text` nullable | 清洗后的内容 |
| `metadata_json` | `jsonb` | 附加元数据，如页数、抽取器版本 |
| `extractor_name` | `text` nullable | 提取器名称 |
| `extractor_version` | `text` nullable | 提取器版本 |
| `extraction_status` | `text` | `pending` / `completed` / `failed` |
| `error_message` | `text` nullable | 抽取失败信息 |
| `created_at` | `timestamptz` | 创建时间 |
| `updated_at` | `timestamptz` | 更新时间 |

### 8.2 约束

- 主键：`id`
- 外键：`paper_id -> papers.id`

### 8.3 索引

- 普通索引：`paper_id`
- 组合索引：`(paper_id, source_type)`
- 普通索引：`extraction_status`

### 8.4 设计取舍

- 同一论文允许多条 `paper_sources`
  - 可以同时有 `metadata`、`abstract`、`pdf_text`
- 第一版不拆 chunk 子表
  - 分块可先在应用层处理，必要时后面再引入 `paper_source_chunks`

---

## 9. `anonymous_users`

用途：

- 支撑匿名会话
- 支撑收藏与事件归因

### 9.1 字段定义

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `uuid` | 主键 |
| `anon_token` | `text` | 浏览器匿名 token |
| `first_seen_at` | `timestamptz` | 首次访问 |
| `last_seen_at` | `timestamptz` | 最近访问 |
| `created_at` | `timestamptz` | 创建时间 |
| `updated_at` | `timestamptz` | 更新时间 |

### 9.2 约束

- 主键：`id`
- 唯一约束：`anon_token`

### 9.3 索引

- 唯一索引：`anon_token`
- 普通索引：`last_seen_at DESC`

---

## 10. `favorites`

用途：

- 存用户收藏关系

### 10.1 字段定义

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `uuid` | 主键 |
| `user_id` | `uuid` | 关联 `anonymous_users.id` |
| `paper_id` | `uuid` | 关联 `papers.id` |
| `created_at` | `timestamptz` | 收藏时间 |

### 10.2 约束

- 主键：`id`
- 外键：`user_id -> anonymous_users.id`
- 外键：`paper_id -> papers.id`
- 唯一约束：`(user_id, paper_id)`

### 10.3 索引

- 唯一索引：`(user_id, paper_id)`
- 普通索引：`paper_id`
- 普通索引：`created_at DESC`

---

## 11. `events`

用途：

- 支撑 MVP 指标统计
- 记录推荐、搜索、跳转、收藏、反馈行为

### 11.1 字段定义

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `uuid` | 主键 |
| `user_id` | `uuid` nullable | 关联匿名用户 |
| `paper_id` | `uuid` nullable | 关联论文 |
| `event_name` | `event_name_enum` | 事件名 |
| `page` | `text` nullable | 页面标识 |
| `session_id` | `text` nullable | 会话标识 |
| `payload_json` | `jsonb` | 事件附加信息 |
| `created_at` | `timestamptz` | 事件时间 |

### 11.2 约束

- 主键：`id`
- 外键：`user_id -> anonymous_users.id`
- 外键：`paper_id -> papers.id`
- `payload_json` 默认空 JSON

### 11.3 索引

- 普通索引：`user_id`
- 普通索引：`paper_id`
- 普通索引：`event_name`
- 普通索引：`created_at DESC`
- 组合索引：`(event_name, created_at DESC)`

### 11.4 设计取舍

- 第一版不做强会话系统
- `session_id` 仅作弱归因，不做严格约束

---

## 12. 表间关系

```mermaid
erDiagram
  papers ||--o{ paper_briefs : has
  papers ||--o{ paper_sources : has
  papers ||--o{ favorites : bookmarked
  papers ||--o{ events : referenced_by
  anonymous_users ||--o{ favorites : owns
  anonymous_users ||--o{ events : emits
```

关系解释：

- 一篇论文可对应多条速览记录
- 一篇论文可对应多条来源记录
- 一个匿名用户可收藏多篇论文
- 一个匿名用户可触发多条事件

---

## 13. 推荐的默认值

### 13.1 `papers`

- `hot_score = 0`
- `brief_generation_status = 'pending'`
- `direction_tags = '{}'`

### 13.2 `paper_briefs`

- `generation_status = 'pending'`
- `retry_count = 0`
- `used_pdf_text = false`
- `used_abstract = true`
- 所有 JSON 字段默认空对象或空数组

### 13.3 `events`

- `payload_json = '{}'`

---

## 14. 初始迁移顺序

建议按下面顺序建表：

1. `anonymous_users`
2. `papers`
3. `paper_briefs`
4. `paper_sources`
5. `favorites`
6. `events`

原因：

- 先建基础实体
- 再建依赖实体
- 避免外键顺序反复调整

---

## 15. 与 Brief Schema 的映射

### 15.1 `full_brief`

映射到：

- `research_problem`
- `method_gap`
- `core_innovations`
- `method_summary`
- `datasets_tasks`
- `key_results`
- `limitations`
- `worth_reading`
- `worth_reading_confidence`
- `worth_reading_reason`
- `one_sentence_takeaway`
- `evidence_snippets`
- `warning_flags`

### 15.2 `degraded_brief`

映射到：

- `summary`
- `summary_source`
- `why_degraded`
- `known_limits`
- `missing_capabilities`
- `can_judge_worth_reading`
- `user_message`
- `warning_flags`

### 15.3 `failed`

映射到：

- `generation_status = 'failed'`
- `error_type`
- `error_message`
- `retry_count`

---

## 16. 搜索与查询预留

第一版先不把搜索做到 schema 里过度设计，但建议保留以下演进空间：

- 后续可增加 `search_vector` 列做全文检索
- 后续可增加 `normalized_title` 列提升标题搜索
- 后续可增加 `paper_source_chunks` 表支持 evidence 精定位

第一版不需要现在就建这些表或字段。

---

## 17. 风险与边界

### 17.1 `authors` 用 JSON 的代价

后续如果要做作者页、作者订阅，需要拆表。  
但第一版没有这个需求，先接受。

### 17.2 `evidence_snippets` 用 JSON 的代价

不利于复杂分析和高精度查询。  
但第一版主要是展示和追溯，JSON 足够。

### 17.3 `paper_briefs` 单表承载成功 / 降级 / 失败

会带来一些空字段。  
但比拆成三张表更简单，且更适合 MVP。

---

## 18. 实现前置结论

在真正开始写迁移和 ORM schema 之前，先锁定下面 4 件事：

1. `papers` 的唯一键必须是 `(source, source_paper_id)`
2. `paper_briefs` 必须允许多版本
3. `failed` 记录继续落在 `paper_briefs`，不另开表
4. 第一版 JSON 字段不要过度拆表

如果这 4 点不变，这份 schema 就可以直接进入代码实现。

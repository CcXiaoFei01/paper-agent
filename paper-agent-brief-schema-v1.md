# 论文结构化速览 Schema 设计 v1

版本：v1  
日期：2026-04-24  
适用阶段：`Phase 3`  
输入依据：`paper-agent-prd-v1.md`、`paper-agent-dev-plan-v1.md`、`paper-agent-build-todo-v1.md`

## 1. 设计目标

这份文档用于定死第一版结构化速览的输出契约，避免实现阶段出现以下问题：

- 输出字段反复变化
- 速览退化成 abstract 改写
- “是否值得精读”没有证据支撑
- PDF 抽取失败时没有明确降级路径

第一版目标不是生成长摘要，而是支持用户在 1 到 2 分钟内判断一篇论文是否值得精读。

---

## 2. 第一版范围

第一版只支持：

- `arXiv` 论文为主
- 中文结构化速览
- 简单 PDF 文本抽取结果
- 基于 LLM 的结构化字段生成

第一版明确不做：

- 双栏重排恢复
- 复杂表格结构恢复
- 公式语义重建
- 图像理解
- 长报告或综述式生成

---

## 3. 输入材料

结构化速览生成时，允许使用的输入材料只有三类：

### 3.1 论文元数据

- 标题
- 作者
- 发布时间
- arXiv category
- source url
- pdf url

### 3.2 abstract

用途：

- 仅用于补全研究背景和问题定义
- 不能单独支撑“关键结果”与“是否值得精读”

### 3.3 PDF 抽取得到的正文文本

优先级最高。

优先使用的正文区域：

- Introduction
- Method / Approach
- Experiment / Evaluation
- Conclusion

如果能识别节标题，优先按节切块。  
如果不能识别，只做固定长度文本块切分。

---

## 4. 输出模式

第一版只允许两种输出模式：

1. `full_brief`
2. `degraded_brief`

不能输出第三种自由格式。

补充说明：

- `failed` 不作为 LLM 的第三种输出模式
- `failed` 由应用层在生成失败时记录，用于重试、日志和状态追踪

### 4.1 `full_brief`

适用条件：

- 有可用正文文本
- 至少能提取 3 条可验证 evidence
- “关键结果”与“是否值得精读”不完全依赖 abstract

### 4.2 `degraded_brief`

适用条件：

- PDF 抽取失败
- 正文文本质量过差
- evidence 不足
- 模型无法对关键结果给出可追溯判断

约束：

- 只能作为低置信度摘要卡
- 必须显式标记“不可用于是否值得精读判断”
- 不能伪装成完整结构化速览

---

## 5. Full Brief JSON Schema

```json
{
  "mode": "full_brief",
  "language": "zh-CN",
  "paper_id": "string",
  "title": "string",
  "research_problem": "string",
  "method_gap": "string",
  "core_innovations": ["string"],
  "method_summary": "string",
  "datasets_tasks": {
    "items": ["string"],
    "status": "found | not_applicable | extraction_failed"
  },
  "key_results": ["string"],
  "limitations": ["string"],
  "worth_reading": "yes | no",
  "worth_reading_confidence": "high | medium | low",
  "worth_reading_reason": "string",
  "one_sentence_takeaway": "string",
  "evidence_snippets": [
    {
      "field": "research_problem | method_gap | core_innovations | method_summary | datasets_tasks | key_results | limitations | worth_reading_reason",
      "section": "string",
      "quote": "string",
      "source_type": "pdf_text | abstract",
      "page_hint": 0,
      "confidence": "high | medium | low"
    }
  ],
  "generation_notes": {
    "used_pdf_text": true,
    "used_abstract": true,
    "warning_flags": ["warning_flag_enum"]
  }
}
```

---

## 6. Degraded Brief JSON Schema

```json
{
  "mode": "degraded_brief",
  "language": "zh-CN",
  "paper_id": "string",
  "title": "string",
  "summary": "string",
  "summary_source": "abstract_translation | abstract_rewrite",
  "why_degraded": "string",
  "known_limits": ["string"],
  "missing_capabilities": ["pdf_evidence", "experiment_evidence", "full_reading_judgement"],
  "can_judge_worth_reading": false,
  "user_message": "正文证据不足，当前仅提供低置信度摘要，不能用于判断是否值得精读。",
  "generation_notes": {
    "used_pdf_text": false,
    "used_abstract": true,
    "warning_flags": ["warning_flag_enum"]
  }
}
```

---

## 6.1 Failure Record Schema

这不是模型输出，而是应用层在生成失败时写入数据库或任务日志的失败记录。

```json
{
  "mode": "failed",
  "paper_id": "string",
  "title": "string",
  "error_type": "llm_format_error | llm_refused | api_timeout | no_content | validation_failed",
  "error_message": "string",
  "retry_count": 0,
  "can_retry": true
}
```

适用场景：

- LLM 返回非 JSON
- LLM 拒绝生成
- API 超时、限流或网络失败
- 连 abstract 都无法获取
- 应用层 schema 校验连续失败

### 6.2 Warning Flag 枚举

第一版允许的 `warning_flags`：

- `pdf_extraction_failed`
- `insufficient_evidence`
- `no_experiment_section`
- `no_method_section`
- `abstract_only`
- `low_text_quality`
- `missing_key_results`
- `no_datasets_found`
- `datasets_extraction_failed`

---

## 7. 字段定义与生成规则

### 7.1 `research_problem`

定义：

- 这篇论文要解决什么具体问题

要求：

- 用 1 到 3 句中文表述
- 不能只复述标题
- 优先引用 introduction 中的问题定义

### 7.2 `method_gap`

定义：

- 现有方法为什么不够好，这篇论文试图补什么缺口

要求：

- 必须体现“为什么要做这篇论文”
- 如果正文无明确表述，可以结合 abstract，但要标记证据来源

### 7.3 `core_innovations`

定义：

- 论文最关键的 2 到 4 个创新点

要求：

- 用短句数组输出
- 不能写成空泛评价，如“效果很好”“方法先进”
- 应尽量落到机制、模块、训练策略或理论贡献

### 7.4 `method_summary`

定义：

- 方法整体怎么工作

要求：

- 用 3 到 5 句中文
- 重点解释输入、关键步骤、输出
- 不展开过多实现细节

### 7.5 `datasets_tasks`

定义：

- 论文评估涉及的数据集、任务或 benchmark

要求：

- 输出对象而不是单纯数组
- `status = found` 表示明确找到数据集、任务或 benchmark
- `status = not_applicable` 表示论文本身不以数据集评测为核心
- `status = extraction_failed` 表示疑似存在相关信息，但提取失败

### 7.6 `key_results`

定义：

- 支撑论文价值判断的核心实验结果

要求：

- 输出 2 到 4 条
- 必须尽量引用正文或实验部分可验证结果
- 不能全部来自 abstract
- 优先包含基线对比、指标变化、任务结果

### 7.7 `limitations`

定义：

- 论文自述局限，或从适用边界上可明确看出的限制

要求：

- 优先使用作者自述限制
- 不允许模型凭空添加高风险批评
- 如果正文无明确限制，可保守输出空数组

### 7.8 `worth_reading`

定义：

- 是否值得用户进一步精读

允许值：

- `yes`
- `no`

规则：

- `yes`：问题重要、方法清晰、结果有证据支撑
- `no`：证据显示贡献有限，或当前证据不足以支持继续精读

### 7.8.1 `worth_reading_confidence`

定义：

- 对 `worth_reading` 判断的置信度

允许值：

- `high`
- `medium`
- `low`

规则：

- `high`：问题、方法、结果三者都有较明确正文证据
- `medium`：证据基本够用，但存在缺失或适用边界较强
- `low`：结论主要来自有限证据，仅适合作为弱提示

### 7.9 `worth_reading_reason`

定义：

- 为什么给出上述判断

要求：

- 必须显式提到“问题价值 / 方法贡献 / 实验证据 / 适用人群”中的至少 2 项
- 不能只写“值得一读”
- 必须绑定 evidence

### 7.10 `one_sentence_takeaway`

定义：

- 给忙碌用户的一句话结论

要求：

- 15 到 40 个中文字符为宜
- 不是标题改写
- 应体现“值不值得继续看”

---

## 8. Evidence Snippet 规则

这是第一版最重要的质量约束。

### 8.1 最低数量要求

- `full_brief` 至少 3 条 `evidence_snippets`
- 其中至少 2 条来自 `pdf_text`
- 不能全部来自 `abstract`
- 至少覆盖 3 个不同字段

### 8.2 字段绑定要求

以下字段必须绑定 evidence：

- `core_innovations`
- `key_results`
- `worth_reading_reason`

建议绑定 evidence：

- `method_gap`
- `limitations`

### 8.3 可接受来源

优先级从高到低：

1. PDF 正文实验段落
2. PDF 方法段落
3. PDF 引言段落
4. abstract

### 8.4 Snippet 长度

- 单条 `quote` 建议 80 到 240 字符
- 过短会失去上下文
- 过长会降低可读性和存储效率

### 8.5 Evidence 定位字段

- 第一版不要求 `char_start` / `char_end`
- `page_hint` 仅作为可选定位提示，不要求绝对准确
- `section` + `quote` 是主要追溯依据
- `confidence` 用于标记这条 evidence 的可靠程度

### 8.6 禁止行为

- 不允许伪造引用
- 不允许把模型总结句伪装成原文证据
- 不允许所有 evidence 都只来自 abstract

---

## 9. 生成流程

建议分 3 步生成，不要一次性让模型自由发挥。

### Step 1：抽取候选证据

输入：

- abstract
- PDF 文本块

输出：

- 候选问题定义片段
- 候选方法片段
- 候选实验结果片段
- 候选限制片段

目的：

- 先把“证据池”收窄
- 降低最终结构化输出胡编的概率

### Step 2：结构化生成

输入：

- 论文元数据
- 候选 evidence 池

输出：

- `full_brief` 或 `degraded_brief`

约束：

- 必须遵守 JSON Schema
- 不允许输出 schema 外字段

### Step 3：Schema 校验与降级判断

检查：

- JSON 是否合法
- 必填字段是否齐全
- evidence 条数是否满足要求
- evidence 是否覆盖至少 3 个字段
- `key_results` 与 `worth_reading_reason` 是否有正文证据

若不满足：

- 优先重试 1 次
- 仍不满足则转为 `degraded_brief`

---

## 10. Prompt 设计

第一版建议固定为两层 prompt：

1. `system prompt`
2. `task prompt`

### 10.1 System Prompt 模板

```text
你是一个科研论文初读助手。你的目标不是改写摘要，而是帮助用户判断一篇论文是否值得继续精读。

你必须遵守以下规则：
1. 只输出合法 JSON，不输出额外解释。
2. 优先依据正文证据，不能把 abstract 改写成结构化速览。
3. 对关键结果和是否值得精读的判断，必须绑定可追溯 evidence。
4. 如果正文证据不足，输出 degraded_brief，而不是伪造 full_brief。
5. 不允许编造实验结果、数据集、创新点或局限性。
6. 如果你只能根据 abstract 输出内容，必须降级为 degraded_brief。
```

### 10.2 Task Prompt 模板

```text
请根据给定论文元数据、abstract 和正文证据，输出中文结构化速览。

输出要求：
- 严格遵守给定 JSON Schema
- mode 只能是 full_brief 或 degraded_brief
- 如果 key_results 或 worth_reading_reason 缺乏正文证据，必须输出 degraded_brief
- full_brief 至少包含 3 条 evidence_snippets，且至少 2 条来自 pdf_text

字段要求：
- research_problem: 说明论文试图解决什么问题
- method_gap: 说明现有方法的不足
- core_innovations: 提炼 2 到 4 个关键创新点
- method_summary: 用简明中文概括方法流程
- datasets_tasks: 列出数据集、任务或 benchmark
- key_results: 列出最关键的实验结果
- limitations: 列出作者承认或正文明确体现的限制
- worth_reading: 只能输出 yes/no
- worth_reading_confidence: 只能输出 high/medium/low
- worth_reading_reason: 必须解释原因，且要有 evidence 支撑
- one_sentence_takeaway: 输出一句话结论
```

---

## 11. 字段级 Prompt 补充约束

这些不是独立 prompt，而是拼进 `task prompt` 的字段规则。

### 11.1 `core_innovations`

```text
不要写空泛评价。创新点必须落到具体方法、机制、训练策略、理论贡献或实验设计。
```

### 11.2 `key_results`

```text
只保留最能支持价值判断的结果。优先写“在哪个任务上，相比什么基线，指标如何变化”。如果正文没有清晰结果，不要猜测。
```

### 11.3 `limitations`

```text
优先提取作者自述限制。不要凭空补充高风险批评。如果证据不足，输出空数组。
```

### 11.4 `worth_reading_reason`

```text
必须明确指出这篇论文为什么值得或不值得继续读。理由至少覆盖“问题价值、方法贡献、实验证据、适用人群”中的两项，且不能脱离 evidence。
```

### 11.5 反例与正例约束

```text
错误示例：
- research_problem: "本文研究了大语言模型"
- core_innovations: ["效果很好", "方法先进"]
- key_results: ["实验结果表明方法有效"]

正确示例：
- research_problem: "现有 LLM 在长文本推理时容易丢失上下文，本文研究如何通过分层注意力机制保持长距离依赖。"
- core_innovations: ["提出分层注意力机制，将长文本切分为固定块处理", "引入跨块记忆模块保留关键历史信息"]
- key_results: ["在 LongBench 上，F1 从 68.3% 提升到 79.1%", "在保持效果提升的同时，推理速度提升 2.3 倍"]
```

---

## 12. 降级策略

### 12.1 触发条件

满足任一条件即降级：

- PDF 抽取失败
- 正文文本长度过短，无法支撑判断
- 只有 abstract，没有正文 evidence
- `full_brief` 缺少至少 3 条 evidence
- `full_brief` 的 evidence 未覆盖至少 3 个字段
- `key_results` 缺少正文 evidence
- `worth_reading_reason` 缺少正文 evidence

### 12.2 降级后的行为

- 只输出 `degraded_brief`
- `can_judge_worth_reading` 固定为 `false`
- `user_message` 固定提示证据不足
- 前端详情页需以弱化样式展示，不显示“是否值得精读”结论卡

### 12.3 不允许的假降级

不允许出现这种情况：

- 表面输出 `full_brief`
- 实际内容只来自 abstract
- 再用一句很笼统的话冒充精读建议

这种情况应直接视为失败而不是成功生成。

---

## 13. 存储映射建议

数据库里的 `paper_briefs` 建议按下列方式落库：

- 标量字段直接映射列
- `core_innovations`、`datasets_tasks`、`key_results`、`limitations` 用 JSON 列
- `evidence_snippets` 用 JSON 列
- `generation_notes.warning_flags` 用 JSON 数组列
- `mode` 与 `generation_status` 分开存

建议状态值：

- `pending`
- `processing`
- `completed`
- `degraded`
- `failed`

---

## 14. 验收标准

### 14.1 Schema 级验收

- 输出 JSON 可被严格校验
- 不允许缺少必填字段
- 不允许出现 schema 外字段

### 14.2 内容级验收

- `full_brief` 至少 3 条 evidence
- 至少 2 条 evidence 来自正文
- 至少覆盖 3 个不同字段
- `key_results` 不能全部来自 abstract
- `worth_reading_reason` 不能脱离 evidence
- `worth_reading_confidence` 与证据充分度基本一致

### 14.3 降级级验收

- 正文证据不足时输出 `degraded_brief`
- 降级卡必须显式写明不能用于精读判断
- 降级不会阻塞整篇论文详情页加载

### 14.4 失败级验收

- 模型非 JSON 返回不会污染有效数据
- `failed` 记录包含明确 `error_type`
- 失败任务可按 `can_retry` 与 `retry_count` 控制重试

---

## 15. 实现前置结论

在真正开发 `Phase 3` 之前，先按这份文档锁定三件事：

1. 先实现 schema 校验器，再接 LLM
2. 先实现 evidence 抽取，再做 worth-reading 判断
3. 先支持 `degraded_brief`，不要假设所有论文都能产出 `full_brief`

这三点不先定，后面的实现基本会失控。

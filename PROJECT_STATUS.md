# PROJECT STATUS

最后更新：2026-04-26

## 项目定位

这是一个面向科研小白的论文推荐与速览 MVP。

当前明确方向：
- 先把“速览”做好，不先做聊天式 Agent 主界面。
- 速览目标是让用户在 30-60 秒内判断一篇论文值不值得继续读。
- 不和 `papers.cool` 拼“大而全”的论文发现能力。
- 后续可以演进出“精读模式”，但现在优先做高密度、低负担的中文速览。

## 当前技术栈

- 前端：Next.js 15 + React 19 + TypeScript
- 数据库：PostgreSQL
- ORM：Drizzle ORM
- PDF 提取：`pdf-parse`
- LLM 接入：OpenAI-compatible provider abstraction
- 当前模型接入策略：不要写死，支持切换智谱 / 千问 / OpenAI 兼容中转 / Ollama

## 当前已完成

- 工程脚手架已完成，项目可本地启动。
- PostgreSQL + Drizzle schema 已接通。
- 论文推荐列表基础链路已打通。
- 支持通过 arXiv 链接解析并导入论文。
- 已接入 PDF 文本提取。
- 已接入 LLM 生成论文速览。
- 已有论文详情页，可展示速览内容。
- 已加本地一键启动脚本：
  - `launch-paper-agent.vbs`
  - `launch-paper-agent.cmd`
- 已补兼容逻辑，避免部分旧版 `paper_briefs` JSON 直接导致详情页 500。
- 已新增 `title_translation` 字段，用于“论文题目中文翻译”。
- 首页已支持“一键生成速览”入口：
  - 导入论文
  - 准备 PDF 文本
  - 直接触发新版速览生成
- 旧版速览已支持按当前 prompt 版本重新生成，不会再被 `already_generated` 卡住。

## 当前速览输出方向

现在的速览不是卡片堆叠，而是一篇连续文章。

当前默认速览主块：
- 论文题目中文翻译
- 研究问题
- 现有方法不足
- 核心创新点
- 关键指标与实验结果
- 局限性或适用边界
- 一句话结论
- 是否适合继续精读

当前已下沉为补充信息：
- 方法概述
- 数据集 / 任务
- 正文证据片段
- 降级说明 / 缺失能力提示

## LLM 生成现状

- 速览生成已经不是单纯一段 prompt 直接出最终页。
- “速览生成”和“是否适合继续精读”建议已经拆分成不同阶段处理。
- 为了提高建议覆盖率，已经放宽了“是否适合继续精读”的判定，不再把它做成过于严格的硬门槛。
- 当 PDF 抽取或结构化校验不理想时，已经有降级策略，不会强制伪装成高质量 full brief。
- 当前 prompt 版本为 `v6`，强调“少字段但每段稍微写透一点”的速览风格。

当前已知现实：
- 模型强弱会明显影响输出质量。
- PDF 抽取质量会直接影响证据引用和实验结果总结质量。
- 老数据可能仍然带有旧 prompt 版本内容，需要重新生成才能看到新版效果。

## 运行方式

项目目录：

`D:\VibeCoding\论文推荐与速览 Agent`

常用方式：
- 双击 `launch-paper-agent.vbs`
- 或双击 `launch-paper-agent.cmd`

默认地址：

`http://localhost:3000`

常用命令：

```powershell
npm.cmd run dev
npm.cmd run build
npm.cmd run lint
npx.cmd tsc --noEmit
npm.cmd run db:push
```

## 环境变量

参考文件：

`D:\VibeCoding\论文推荐与速览 Agent\.env.example`

关键变量：
- `DATABASE_URL`
- `LLM_PROVIDER`
- `LLM_PROTOCOL`
- `LLM_BASE_URL`
- `LLM_MODEL`
- `LLM_API_KEY`
- `LLM_TIMEOUT_MS`
- `LLM_TEMPERATURE`
- `LLM_MAX_OUTPUT_TOKENS`

注意：
- 不要把真实 API Key 写进文档或提交产物。
- 当前 LLM 接入必须保持可替换，不要把某家模型写死在代码逻辑里。

## 当前已验证状态

以下检查此前已经通过：
- `eslint .`
- `npx tsc --noEmit`
- `npm run build`

说明：
- 如果客户端更新或本地环境变化，恢复工作前最好再跑一遍。

## 下一步优先级

1. 打磨“速览模式”的字段层级
- 收紧默认展示字段
- 提升每个字段的描述质量
- 让首屏更适合科研小白快速判断

2. 优化 LLM prompt 与输出风格
- 让内容更像“老师讲重点”
- 减少空话、套话、泛泛总结
- 提升“关键结果”和“是否适合继续精读”的可用性

3. 提升旧数据与新版展示的兼容性
- 对旧版 brief 做更稳的兜底渲染
- 必要时提示用户重新生成

4. 补更顺手的交互
- 可考虑后续加入“重新生成”按钮
- 可考虑加入更直接的“粘贴 arXiv 链接立即准备并生成”入口

## 已知问题 / 风险

- PDF 解析仍然是整个系统最大的技术风险。
- 某些论文 PDF 文本质量差时，结构化速览会退化。
- 不同模型的稳定性差异很大，弱模型更容易输出空泛内容。
- 终端里仍可能出现少量中文乱码文件，这不一定影响实际运行。
- 工作区不是 git 仓库，不能依赖 git 历史做回溯。

## 之后如果要继续这个项目

新线程里直接发这句即可：

```text
继续这个项目。先看 D:\VibeCoding\论文推荐与速览 Agent\PROJECT_STATUS.md 和当前代码，再继续完成“下一步优先级”的第一项。
```

如果要更精确一点，可以这样发：

```text
继续这个项目。先看 PROJECT_STATUS.md。当前目标是继续打磨论文速览模式：减少默认字段，但把保留字段写得更透一点，然后直接开始实现。
```

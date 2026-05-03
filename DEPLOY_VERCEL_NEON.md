# 上线部署说明

这份说明对应当前项目的最省事上线方案：

- 前端与 API：Vercel
- 数据库：Neon Postgres
- 首次初始化：本地手动执行 `db:push` 和 `hydrate:paper-pool`
- 自动更新：先不开，等老师同学开始试用后再启用

## 1. 现在仓库里已经准备好的内容

- 本地初始化论文池脚本：`npm.cmd run hydrate:paper-pool`
- 安全的 cron 更新入口：`/api/cron/paper-pool`
- GitHub Actions 自动更新模板：`.github/workflows/paper-pool-refresh.yml`
- Vercel Cron 示例文件：`vercel.json.example`

说明：

- 我没有直接加激活态的 `vercel.json`。
- 原因是你当前更适合先手动上线、手动灌数据，避免一部署就同时启用两套自动更新。
- 等老师同学开始稳定试用后，再从下面两种自动化方式里二选一开启：
  - Vercel Cron
  - GitHub Actions 定时触发

## 2. 上线前准备

你需要准备：

- 一个 GitHub 仓库
- 一个 Vercel 账号
- 一个 Neon 数据库
- 一个可用的 LLM API Key

## 3. 第一步：把项目推到 GitHub

当前工作区不是 git 仓库，所以需要你本地先执行：

```powershell
git init
git add .
git commit -m "prepare deployment"
git branch -M main
git remote add origin <你的 GitHub 仓库地址>
git push -u origin main
```

## 4. 第二步：创建 Neon 数据库

在 Neon 创建一个新数据库后，拿到一条连接串，格式类似：

```text
postgres://<user>:<password>@<host>/<database>?sslmode=require
```

这条连接串会作为 `DATABASE_URL` 使用。

## 5. 第三步：在 Vercel 导入项目

在 Vercel 里：

1. New Project
2. 选择你的 GitHub 仓库
3. Framework 保持 `Next.js`
4. Build Command 保持默认
5. Output 保持默认

## 6. 第四步：配置 Vercel 环境变量

把这些环境变量填到 Vercel 项目里：

```text
DATABASE_URL=
LLM_PROVIDER=
LLM_PROTOCOL=openai-compatible
LLM_BASE_URL=
LLM_MODEL=
LLM_API_KEY=
LLM_TIMEOUT_MS=120000
LLM_TEMPERATURE=0.2
LLM_MAX_OUTPUT_TOKENS=2400
CRON_SECRET=
```

建议：

- `CRON_SECRET` 用一段随机长字符串。
- 后续如果启用 `/api/cron/paper-pool`，Vercel Cron 和 GitHub Actions 都会用到它。

## 7. 第五步：第一次部署

先在 Vercel 直接触发一次部署，确保项目能先跑起来。

这一步完成后，网站通常已经能打开，但数据库还是空的。

## 8. 第六步：本地把数据库表结构推到线上

把你本地 `.env.local` 里的 `DATABASE_URL` 暂时改成 Neon 线上库连接串，然后执行：

```powershell
npm.cmd run db:push
```

这一步会把 Drizzle schema 推到线上库。

## 9. 第七步：首次灌入论文池

仍然在本地、仍然连到 Neon 线上库，执行：

```powershell
npm.cmd run hydrate:paper-pool -- --max-results 50 --prepare-limit 50 --batch-size 5 --max-rounds 20
```

这一步会做三件事：

1. 拉取最新论文
2. 准备 PDF 文本
3. 批量生成结构化速览

如果你只想先少量试跑，可以这样：

```powershell
npm.cmd run hydrate:paper-pool -- --max-results 15 --prepare-limit 15 --batch-size 3 --max-rounds 6
```

## 10. 第八步：上线后手工验收

建议你上线后先自己测一遍：

1. 首页是否有推荐论文
2. 搜索是否能出结果
3. 论文详情页是否正常打开
4. “生成结构化速览”是否可用
5. 粘贴 arXiv 链接是否能解析
6. 收藏、小测是否正常

## 11. 后续自动更新怎么开

当前建议：

- 先不要立刻启用自动更新
- 先让老师同学试用
- 真有人开始持续使用后，再启用下面二选一

### 方案 A：Vercel Cron

优点：

- 跟部署平台一体化
- 配置最少

做法：

1. 把 `vercel.json.example` 重命名为 `vercel.json`
2. 重新部署
3. 保证 Vercel 环境变量里已经配置好 `CRON_SECRET`

当前示例会每天调用一次默认刷新任务：

```text
/api/cron/paper-pool
```

### 方案 B：GitHub Actions

优点：

- 不依赖 Vercel Cron
- 更容易手动触发和调试

做法：

1. 在 GitHub 仓库 Secrets 里配置：
   - `APP_BASE_URL`
   - `CRON_SECRET`
2. 打开 `.github/workflows/paper-pool-refresh.yml`
3. 如果要启用定时，把里面注释掉的 `schedule` 打开

说明：

- `APP_BASE_URL` 例如：`https://your-project.vercel.app`
- GitHub Actions 会通过 `Authorization: Bearer <CRON_SECRET>` 调用你的 cron API

## 12. 手动触发 cron 接口

如果以后你想手动试一下线上更新接口，可以本地执行：

```powershell
curl.exe -H "Authorization: Bearer <你的 CRON_SECRET>" "https://<你的域名>/api/cron/paper-pool?maxResults=20&prepareLimit=20&batchSize=5&maxRounds=8"
```

## 13. 当前推荐的真实上线顺序

最适合你现在阶段的是：

1. GitHub + Vercel + Neon 先上线
2. 本地手动 `db:push`
3. 本地手动 `hydrate:paper-pool`
4. 让老师同学先试
5. 等真实有人开始持续用，再开启自动更新

# 📖 词根背单词工具

基于词根记忆法的多用户英语学习工具，包含词根/单词/例句管理、SRS 复习、学习计时、AI 辅助和超级管理员后台。前端构建产物由 Express 统一托管，API 与页面共用同一个服务入口。

## 功能概览

- 用户注册、登录与多用户数据隔离
- 词根、单词、例句的增删改查，自动维护“未分类”默认词根
- 单词记忆图片：每个单词最多 5 张，详情页可批量追加、逐张替换/下载/删除。各背词模式先加载当前词的全部图片，再逐张预加载紧邻的下一词。复习时随机显示一张，可用图片下方圆点或左右方向键切图
- 首页搜索，支持按词根/单词名称和含义模糊匹配，单词结果可自动朗读；搜索页输入时同样即时列出本地词库匹配项，可直接进入单词详情。搜索结果、词根单词表、点词弹窗和单词详情会显示学习阶段（未学 / 学习中 / 复习中 / 已掌握）
- 背单词系统：今日到期、超期、学习中、已掌握、继续学习等视图与学习报表。看板默认滚动浏览单词，可用熟练度、搜索和词根标签筛选。默认「待复习」队列见下方选词规则
- 短文阅读：手动粘贴或 AI 生成英文短文，点词查义，逐句听读，读完后按固定间隔安排重读。详见下方短文重读规则
- 学习计时：服务端权威状态、WebSocket 实时同步、15/30/45/60/90/120 分钟休息提醒、统计与导出
- AI 辅助：词根建议、单词建议、例句建议、单词分析、句子分析、例句点词查义、模型自动发现、思考模型自动禁用思考。重新生成某一条例句时，会保持该单词在原句中的词性
- 例句点词查义：详情、闪卡、自动朗读、搜索结果和短文中的英文句子可点击单词，先查个人词库，未收录时给出短释义并缓存，可加入「未分类」词库或打开完整分析。从短文加入时，所在句子会同时保存为该单词的例句
- AI 密钥安全：各厂商 API Key 以加密形式保存到服务端，浏览器仅保留非敏感偏好配置
- 用户 API Token：可创建/列出/撤销不透明 Token（`ewt_` 前缀），供脚本或 Agent 访问普通业务 API
- 全量数据导出/导入：导入时若目标账号尚未拥有“未分类”默认词根，会自动创建后再恢复关联。导出文件版本为 `2.0`，包含短文正文、逐句译文和归档标记，不含短文重读进度；`1.0` 的旧文件仍可导入
- 超级管理员后台：前端路由为 `/super-admin`，可查看用户、重置密码、启停账号、删除用户
- 手机端：窄屏使用底部主导航（学单词、背单词、短文、搜索、更多）和学习会话全屏，列表改为卡片或横向滚动，支持添加到主屏

## 待复习选词规则

看板的「待复习」只统计已经到点的单词，包括今天到期和以前逾期的词。`GET /api/review/due` 默认使用 `scope=due`，队列长度等于 `/api/review/stats` 的 `due = todayDue + overdue`。有精确时间的词按 `dueAt` 判断，旧记录按用户时区的日期判断。未到点的词会在之后到期时再次出现。

- **自选加练**。到期词练完后可以点「再练几个」。`scope=practice` 优先返回已到期的词，再从未掌握词中按最久未复习补到未掌握总数的三分之一（向上取整）。最后给超过 21 天未复习或从未练过的词追加名额（上述下限的 15% 向上取整，1 至 10 个）。合并去重后分页。
- **已掌握抽查**。只剩已掌握词时，「再练几个」使用 `scope=known-review`，按最久未复习抽取 10%（向上取整，1 至 30 个）。
- **晋级**。单词进入「复习中」后，连续三次在正式到期时独立答对可升为「已掌握」。闪卡自评「认识／很熟悉」、无字母提示的正确拼写和听写均可累计。选择题和用了提示的正确答案照常记成绩，保留晋级进度；「有点难」或答错会清零。提前练对保留原到期时间，提前发现遗忘仍会安排重学。普通复习的间隔上限为 60 天，已掌握为 365 天。
- **评分接口**。`POST /api/review/:wordId/result` 接受 `quality`（1 至 4）、`tz` 和可选布尔值 `assisted`（默认 false）。`masteryStreak` 记录到期独立答对次数；旧字段 `perfectStreakCount` 继续记录连续 4 分。升级保留已有阶段、到期日和历史成绩，新晋级计数从零开始。
- **断点续学**。同一浏览器按账号保存最近一轮的顺序、错题回插、评分统计和下一题位置。看板的「继续上次」直接恢复；从普通入口进入时，可选恢复或重新开始。旧浏览器存档会在核实全部词条归属后迁入当前账号。恢复通过 `POST /api/review/cards` 按 `wordIds` 分批读取当前账号的最新卡片（每批最多 250 个），跳过已删除的词。

## 短文重读规则

短文不使用单词那套 SRS。读完后自评「吃力 / 一般 / 轻松」，按固定间隔安排下次重读。间隔表为 1、3、7、15、30、60 天。

- 第一次读完：吃力 1 天后，一般 3 天后，轻松 7 天后。
- 之后再读：吃力降一档，并固定在 1 天后重读；一般升一档；轻松升两档。档位最低 0、最高 5（60 天）。
- 没有阅读记录的是「未读」；下次重读日期不晚于今天的是「待重读」；到达最高档且未到期的是「熟练」；其余是「学习中」。用户可手动「归档」，表示不再继续学习；待重读计数不含归档，重读进度仍保留，取消归档后按上述规则恢复。
- 默认列表从上到下为：未读 > 待重读 > 熟练 > 学习中 > 归档。待重读按到期日从早到晚，其余按最近更新。阅读页可点「下一篇」，按同一顺序跳到当前篇之后的下一篇（跳过归档）；读完自评后仍保留读完前的下一篇，便于接着读。
- 正文最多 8000 个字符、200 句。保存时按句切分，空行分段。整篇译文的句数与原文一致时逐句对应，否则整段放在第一句。
- 页面在 `/reading`。相关接口为 `/api/passages`，以及 `POST /api/ai/generate-passage`、`POST /api/ai/translate-passage`。

## 技术栈

- 后端：Node.js 20.17+、Express、Sequelize、SQLite、ws
- 前端：Vue 3、Vite、Element Plus、ECharts
- 测试：Vitest、Supertest
- 部署：Docker、Docker Compose

## 运行架构

- HTTP 页面与 API 由同一个 Express 服务提供
- 用户接口统一挂在 `/api/*`
- 用户 API Token 管理接口挂在 `/api/api-tokens`
- 超级管理员接口挂在 `/api/admin/*`
- 公开健康检查接口 `/api/health`，供本地启动脚本和容器探活使用
- 学习计时实时通道为 `/ws/study-timer`
- 生产环境前端静态资源来自 `client/dist`

## 部署前必读

- `PORT`、`DB_PATH`、`JWT_SECRET`、`AI_SETTINGS_SECRET`、`API_TOKEN_PEPPER`、`ADMIN_JWT_SECRET`、`ADMIN_PASSWORD_HASH` 全部必填
- 项目已移除运行时和 Docker 部署层的默认值；任一变量缺失或为空，部署会直接失败
- 管理员登录密码只以 bcrypt 哈希形式配置，不再支持明文环境变量
- Docker 部署时，`DB_PATH` 应填写容器内持久化目录，例如 `/app/data/words.db`
- 本地开发时，`DB_PATH` 应填写宿主机路径，例如 `./data/words.db`。相对路径相对于项目根目录，不随 `./start.sh` 或 `cd server` 改变
- `PORT` 同时用于服务监听端口和 Docker 对外映射端口

## Docker 部署

### 1. 准备环境变量

```bash
git clone <仓库地址>
cd english_word
cp .env.example .env
```

按 Docker 部署方式编辑 `.env`，例如：

```env
PORT=3010
DB_PATH=/app/data/words.db
JWT_SECRET=replace-with-a-long-random-secret
AI_SETTINGS_SECRET=replace-with-another-long-random-secret
API_TOKEN_PEPPER=replace-with-another-long-random-secret
ADMIN_JWT_SECRET=replace-with-another-long-random-secret
ADMIN_PASSWORD_HASH=replace-with-bcrypt-hash
```

如果任一变量为空，`docker compose build` 或 `docker compose up` 会直接失败，而不会再使用默认值继续启动。

可使用项目后端依赖生成管理员密码哈希：

```bash
npm --prefix server install
cd server && node -e "import bcrypt from 'bcryptjs'; console.log(await bcrypt.hash('your-admin-password', 12));"
```

**重要提示**：bcrypt 哈希中包含 `$` 字符。在 Docker Compose `.env` 文件中，每个 `$` 必须转义为 `$$`，否则 Docker Compose 会误将其解释为变量插值，导致哈希损坏、登录失败。

示例：生成的哈希为 `$2a$12$AbCd...`，在 `.env` 中需写为：

```env
ADMIN_PASSWORD_HASH=$$2a$$12$$AbCd...
```

### 2. 构建并启动

```bash
docker compose build
docker compose up -d
```

### 3. 访问地址

- 用户端：首页 `http://localhost:3010/`
- 超级管理员页面 `http://localhost:3010/super-admin`

如果你把 `PORT` 改成了其他值，请将上面的 `3010` 替换为你的实际端口。

### 4. 停止服务

```bash
docker compose down
```

### 5. 数据持久化

- Docker 默认把 `/app/data` 挂到命名卷 `english-word-db`
- 数据库实际文件位置由 `DB_PATH` 决定，建议保持在 `/app/data/` 目录内

## 本地开发

请使用 Node.js 20.17 或更高版本；后端 SQLite 依赖需要该运行时版本。

### 1. 准备 `.env`

```bash
cp .env.example .env
```

按本地开发方式填写，例如：

```env
PORT=3010
DB_PATH=./data/words.db
JWT_SECRET=replace-with-a-long-random-secret
AI_SETTINGS_SECRET=replace-with-another-long-random-secret
API_TOKEN_PEPPER=replace-with-another-long-random-secret
ADMIN_JWT_SECRET=replace-with-another-long-random-secret
ADMIN_PASSWORD_HASH=replace-with-bcrypt-hash
```

### 2. 安装依赖

在仓库根目录执行一次即可。它会安装根目录工具、前端和后端依赖，并写入 `pre-push` 钩子：之后 `git push` 会先跑与 CI 相同的 `npm run lint:check` 和 `npm test`，失败则拒绝推送。

```bash
npm install
```

紧急跳过这次检查可以用 `git push --no-verify`，或 `SKIP_PRE_PUSH=1 git push`。钩子丢失时执行 `npm run install-git-hooks`。

### 3. 启动开发环境

```bash
npm --prefix server run dev
npm --prefix client run dev
```

- 后端默认按 `.env` 中的 `PORT` 监听
- 前端 Vite 开发服务器默认地址为 `http://localhost:5173`
- 本地开发时，`client/vite.config.js` 会把 `/api` 和 `/ws` 代理到 `http://localhost:3010`
- 如果你修改了本地后端端口，需要同步更新 `client/vite.config.js` 中的代理目标

## 常用命令

```bash
# 统一运行前后端测试
npm test

# 统一检查代码风格（pre-push 与 CI 都会执行）
npm run lint

# 生成覆盖率报告
npm run test:coverage
```

### 代码规范约束

- ESLint 限制单文件体量（有效行数，跳过空行与注释）：超过 **800 行** 报 warning，超过 **1000 行** 报 error（会阻断 CI）
- 超过 1000 行的文件需要拆分后再提交

## 环境变量说明

| 变量名                | 是否必填 | 说明                                                                                                    |
| --------------------- | -------- | ------------------------------------------------------------------------------------------------------- |
| `PORT`                | 是       | 服务监听端口；Docker 对外映射也使用同一个端口                                                           |
| `DB_PATH`             | 是       | SQLite 文件路径；Docker 建议 `/app/data/words.db`，本地建议 `./data/words.db`。相对路径相对于项目根目录 |
| `JWT_SECRET`          | 是       | 普通用户登录 JWT 的签名密钥                                                                             |
| `AI_SETTINGS_SECRET`  | 是       | 服务端加密保存 AI Key 的独立密钥，建议与 `JWT_SECRET` 不同                                              |
| `API_TOKEN_PEPPER`    | 是       | 用户 API Token 的 HMAC pepper，必须与 `JWT_SECRET` 不同；改密或轮换 JWT 密钥不会撤销已有 API Token      |
| `ADMIN_JWT_SECRET`    | 是       | 超级管理员 token 的签名密钥，必须与 `JWT_SECRET` 不同                                                   |
| `ADMIN_PASSWORD_HASH` | 是       | 超级管理员登录密码的 bcrypt 哈希，对应页面为 `/super-admin`                                             |
| `ALLOWED_ORIGINS`     | 否       | 允许跨域的来源白名单（逗号分隔）；留空表示仅允许同源请求                                                |
| `TRUST_PROXY`         | 否       | 反向代理层数，决定 Express 如何解析客户端真实 IP；未设置时生产环境默认 `1`，其他环境 `false`            |
| `UPLOAD_DIR`          | 否       | 单词记忆图片目录；未设置时使用 `DB_PATH` 所在目录下的 `uploads/`                                        |

### 反向代理与限流（`TRUST_PROXY`）

登录、管理员登录、AI 接口按客户端 IP 限流。若服务部署在 Nginx 等反向代理之后，必须让 Express 信任代理，否则所有请求的 `req.ip` 都会是代理地址，导致全站共用一个限流桶：

- 未设置 `TRUST_PROXY` 时：`NODE_ENV=production`（Docker 镜像已默认设置）按「信任一层代理」处理，本地开发/测试环境不信任任何代理头
- 服务**直接暴露公网**（无反向代理）时必须显式设置 `TRUST_PROXY=false`，否则客户端可伪造 `X-Forwarded-For` 绕过限流
- 多级代理（如 CDN + Nginx）按实际跳数设置，如 `TRUST_PROXY=2`；`TRUST_PROXY=true` 会按一层代理处理，避免完全信任客户端伪造的转发头

Docker 部署时该变量由 `docker-compose.yml` 透传，默认值为 `1`。

除 IP 维度外，登录接口还有一层**账号维度**的失败限流：同一用户名 10 分钟内失败超过 10 次即返回 429（登录成功不计入），用于防止攻击者用大量代理 IP 对单个账号撞库。

### 错误响应格式

所有未捕获异常统一返回 JSON，不再返回 HTML 错误页：

- 4xx：仅回传显式标记可暴露的提示（如 CORS 拒绝、请求体解析失败），其余返回「请求失败」
- 5xx：返回 `{"code":500,"msg":"服务器内部错误"}`，完整堆栈只写入服务端日志

各路由的 `catch` 分支统一走 `handleRouteError`：带 4xx 状态码的业务错误（如参数校验失败）会回传原始提示，其余异常（数据库报错、运行时错误等）折叠为通用文案并写入日志，避免通过接口泄漏内部细节。

## 运维审计命令

```bash
# 只读检查历史数据是否存在跨用户单词/词根关联或孤立关联记录
npm --prefix server run audit:data-isolation
```

该命令会输出 JSON；若发现 `ownerlessWords`、`crossUserWordRoots` 或 `orphanWordRoots` 非空，会以非 0 状态退出，需先人工拆分或清理历史数据。

## AI 配置说明

AI 配置页（`/ai/settings`）支持多厂商切换、模型选择与温度调节。配置分为服务端存储与浏览器本地存储两部分：

- **服务端加密存储**：各厂商 API Key 使用 `AI_SETTINGS_SECRET` 加密后保存到数据库，浏览器仅持有掩码摘要，密钥明文不落 localStorage。
- **浏览器本地存储**：厂商选择、Base URL、模型、温度、自动拉取的模型列表与手动添加的自定义模型等非敏感偏好，按厂商独立保存于 localStorage。
- **Base URL 限制**：出于 SSRF 防护，服务端拒绝 localhost 与局域网地址；自定义厂商需填写公网可访问的 OpenAI 兼容 API 地址。

## 用户 API Token

登录后可在 `/settings/api-tokens`（顶栏「Token」或 AI 配置页入口）创建个人 API Token：

- 明文格式为 `ewt_` + 64 位十六进制，只在创建时显示一次
- 列表只展示前缀与元数据（名称、创建时间、最后使用、过期时间）
- 请求普通业务 API 时使用 `Authorization: Bearer ewt_…`，权限与该用户登录 JWT 相同
- 不能访问 `/api/admin/*`，也不能用 API Token 再创建/列出/撤销 Token（管理接口只接受登录 JWT）
- 管理员修改用户密码或轮换 `JWT_SECRET` 不会撤销 API Token；轮换 `API_TOKEN_PEPPER` 会使已有 Token 全部失效
- 学习计时 WebSocket 仍只接受登录 JWT，v1 不支持用 API Token 建立实时连接

示例：

```bash
curl -H "Authorization: Bearer ewt_your_token" http://localhost:3010/api/roots
```

### Agent 词库巡检（轻量接口）

日常核对例句数量、仅挂「未分类」的单词、孤儿词根时，不要拉 `GET /api/review/data/export`。下列接口均为用户 JWT / `ewt_` Token 可访问的普通业务 API（不是 `/api/admin`），且不改动复习队列。

```bash
# 例句偏少、仅未分类、有无记忆图、复习状态
curl -H "Authorization: Bearer ewt_your_token" \
  "http://localhost:3010/api/words?maxExamples=1&onlyDefaultRoot=1&hasImage=0&scope=learning&limit=50"

# 单词详情按需带少量例句正文（默认不返回 examples）
curl -H "Authorization: Bearer ewt_your_token" \
  "http://localhost:3010/api/words/123?includeExamples=1&exampleLimit=5"

# 列出没有单词的词根（默认「未分类」可用 excludeDefault=1 排除）
curl -H "Authorization: Bearer ewt_your_token" \
  "http://localhost:3010/api/roots?orphan=1&excludeDefault=1"

# 一次拿到计数 + 每类最多 20 条 id/name 样本，不含例句正文
curl -H "Authorization: Bearer ewt_your_token" \
  "http://localhost:3010/api/vocabulary/audit?minExamples=2&sampleLimit=20"

# 批量补例句：重复句跳过，词条未出现在句中只会出现在审计报告里，不会 400
curl -H "Authorization: Bearer ewt_your_token" \
  -H "Content-Type: application/json" \
  -d '{"items":[{"wordId":123,"sentence":"The cat sat.","translation":"猫坐下了。"}]}' \
  http://localhost:3010/api/examples/bulk
```

`GET /api/words` 额外支持 `minExamples`、`maxExamples`、`onlyDefaultRoot`、`hasImage`、`maxImages`（图片张数上限，含等于）、`status`（`new|learning|review|known`）、`scope=learning`（非已掌握）、`sort=name|created`（名称字母序或最近添加；不传时有 `rootId` 按名称，否则按创建时间）。`limit` 大于 0 时最多 100 条，`limit=0` 或不传仍表示不分页。列表项带 `exampleCount`、`status`、`review`（阶段、到期时间、复习次数等摘要）、`imageCount` 和 `hasImage`。没有复习记录的单词按 `new` 展示和筛选，也计入 `scope=learning`。`GET /api/words/:id/review-history?limit=10` 返回该词最近复习记录（最多 20 条）。`POST /api/ai/lookup-word` 命中词库时附带 `status` 与 `review`；`POST /api/ai/analyze-word` 的 `existingWord` 同样附带。`GET /api/roots` 额外支持 `orphan` / `maxWordCount`、`excludeDefault`。`GET /api/vocabulary/audit` 的 `lemmaCheck=0` 可跳过「例句是否包含词条」软检查。`POST /api/examples/bulk` 一次最多 100 条，响应为 `{ created, skipped, errors }`。

### Agent 补图

图片接口接受登录 JWT 或 `ewt_` API Token。将 Token 放到 `WORD_API_TOKEN` 环境变量，下面以本地服务为例。

```bash
api="http://localhost:3010/api"

# 1. 找出还没有两张图的单词；返回列表含 id、imageCount
curl -fsS -H "Authorization: Bearer $WORD_API_TOKEN" \
  "$api/words?maxImages=1&limit=50"

# 2. 给单词 123 追加图片；超时后用原样文件和同一个请求标识重试
curl -fsS -H "Authorization: Bearer $WORD_API_TOKEN" \
  -H "Idempotency-Key: gallery-123-20261129-a" \
  -F "images=@./apple-fruit.jpg" \
  -F "images=@./apple-tree.png" \
  "$api/words/123/images"

# 3. 查看该词当前图片列表和张数
curl -fsS -H "Authorization: Bearer $WORD_API_TOKEN" \
  "$api/words/123/images"
```

- `GET /words/:id/images` 返回 `{ images, imageCount, hasImage, maxImages }`。图片包含稳定的 `id`、当前版本 `revision` 和宽、高、字节数，旧图的尺寸与字节数可能为 `null`。
- `POST /words/:id/images` 使用同名 multipart 字段 `images` 追加，每次最多传 5 张。响应额外包含按上传顺序排列的 `results`，每项带从 0 开始的 `index` 和 `filename`。成功项为 `status: "created"`，包含 `image.id`。图片格式、尺寸或容量校验失败时，该项为 `status: "failed"`，包含 `error.code` 和 `error.message`。multipart 格式错误、文件数超限或单个原始文件超过 5 MB 时，请求返回 HTTP 400。
- 每次逻辑上传使用独立的 `Idempotency-Key`。同一个词在 24 小时内用相同的文件名、顺序和文件内容重试，会返回原结果。同一标识配不同内容返回 HTTP 409。只重试失败项时用新的标识。以 `GET` 返回的图片列表核验当前状态。
- `GET /words/:id/images/:imageId` 读取图片，附 `?download=1` 可下载。使用列表中的 `?rev=<revision>` 可在浏览器私有缓存中保留 7 天，缓存按授权凭证区分。不带版本的请求每次验证缓存。`PUT` 用 multipart 字段 `image` 替换指定图片，保留 ID 和位置并更新版本。`DELETE` 删除该图片。
- 旧版 `/words/:id/image` 继续支持 `GET`、`POST` 和 `DELETE`，目标是当前第一张。没有图片时，`POST` 建立首图。旧图升级后自动显示在图库第一张。

每词最多存 5 张，单张入库后不超过 300 KB。继续支持 JPEG、PNG 和 WebP，最短边至少 640 px，最长边规范到 1600 px，宽高比 1:2～2:1。备份时一起保留 SQLite 数据库和 `UPLOAD_DIR`。

### 模型自动获取

内置厂商不再写死模型列表（模型会过期，写死无法跟上厂商更新）。改为：

1. 选择厂商并填写 Base URL 与 API Key 后，组件挂载、厂商切换、Base URL / API Key 输入框失焦（500ms 防抖）时会**静默**调用厂商 `/models` 端点拉取可用模型，写入"自动获取的模型"分组；若当前尚未选择模型，会自动选中列表中的第一个。
2. 也可点击"自动获取模型"按钮**显式**拉取，在对话框中勾选需要导入的模型（写入"自定义模型"分组，可单独删除）。
3. 手动"+ 新增模型"时，若输入的模型不在自动获取列表中，会弹确认警告（模型可能已过期或拼写有误），用户确认后才保存。
4. 已选模型若不在任何列表中（如厂商下架后旧配置仍保留），下拉框会以"未匹配"选项单独显示，避免看不到当前值。

### 思考模型自动禁用思考

翻译与单词分析属于简单任务，不需要推理链。部分模型（DeepSeek-Reasoner/R1/V4 系列（含 V4-Flash/V4-Pro）、deepseek-flash 新命名、Qwen3/QwQ、OpenAI o1/o3/o4/gpt-5、Claude 3.7+/4 系列、GLM-Z1/4.5/4.6/4.7/5、Kimi-K1/K2/K3、Doubao-Seed、Groq gpt-oss 等）会产生隐藏的 reasoning tokens，导致响应慢、token 浪费。

后端识别到思考模型后会**按候选参数链依次尝试**注入，无需用户配置：

1. **首选「关闭思考」**：如 `thinking: { type: "disabled" }`、`enable_thinking: false`、OpenAI `reasoning_effort: "none"`；
2. **次选「最低思考强度」**：如 DeepSeek `reasoning_effort: "low"`、Claude 4.6+ `thinking: { type: "adaptive" } + output_config: { effort: "low" }`、OpenAI o 系列 `reasoning_effort: "low"`、GPT-5 pro `reasoning_effort: "medium"`、GLM `reasoning_effort: "minimal"`；
3. **兜底「不注入」**：对少数无法关闭思考的模型（如 GLM-5.3、GLM-4.7、Kimi-K2.7-Code、QwQ / 纯思考 Qwen3、Claude-Mythos）直接不注入。

若首选参数被上游以 4xx 拒绝（厂商字段改名 / 模型不支持该参数），后端会**自动降级**到下一个候选参数重试；鉴权（401/403）、限流（429）、网络与服务端错误不做重试，避免用兜底文案掩盖真实原因。各厂商当前规则：

- **DeepSeek**：首选 `thinking: { type: "disabled" }`，次选 `reasoning_effort: "low"`。
- **智谱 GLM（4.6/5.2 及以下）**：首选 `thinking: { type: "disabled" }`，次选 `reasoning_effort: "minimal"`。
- **智谱 GLM-5.3**：不支持 `disabled`（会报错），次选 `reasoning_effort: "low"`。
- **智谱 GLM-4.7**：强制思考且不支持 `reasoning_effort`，不注入。
- **Moonshot Kimi-K2.5/K2.6**：首选 `thinking: { type: "disabled" }`，无次选。
- **Moonshot Kimi-K3**：已无 `thinking` 字段，只用顶层 `reasoning_effort: "low"`。
- **Moonshot Kimi-K2.7-Code**：恒思考，无法降级，不注入。
- **DashScope Qwen3（混合）**：首选 `enable_thinking: false`，无次选。
- **DashScope QwQ / 纯思考 Qwen3**：不可关闭，不注入。
- **OpenAI o1/o3/o4**：不接受 `none`（会 400），次选 `reasoning_effort: "low"`。
- **OpenAI gpt-5 非 pro**：首选 `reasoning_effort: "none"`，次选 `"minimal"`。
- **OpenAI gpt-5.x-pro**：仅接受 medium/high/xhigh，次选 `reasoning_effort: "medium"`。
- **Claude 3.7+/4 系列（含 4.6+）**：首选 `thinking: { type: "disabled" }`（仍有效），次选 `thinking: { type: "adaptive" } + output_config: { effort: "low" }`。
- **Claude-Mythos**：不支持 `disabled`，默认即不思考，不注入。
- **Doubao-Seed**：首选 `thinking: { type: "disabled" }`，无次选。
- **Groq gpt-oss**：首选 `reasoning_effort: "low" + reasoning_format: "hidden"`，无次选。

自定义 / 未知厂商若模型名可归属到上述厂商族（如自建代理转发 `deepseek-reasoner`），会复用对应规则。非思考模型不做任何注入。此外思考模型的 reasoning tokens 计入 `max_tokens` 输出额度，后端对思考模型自动放宽输出上限（1800 → 8192），兜底应对个别不支持关闭思考的模型。

## 项目结构

```text
english_word/
├── client/
│   ├── src/
│   │   ├── api/                # 前端 API 封装
│   │   ├── components/         # 组件（含 admin、study、AI 配置等）
│   │   ├── composables/        # 组合式逻辑（自动拉取模型、学习会话等）
│   │   ├── router/             # 前端路由
│   │   ├── views/              # 页面视图
│   │   └── utils/              # 前端工具与本地状态同步
│   └── vite.config.js          # 本地开发代理配置
├── server/
│   ├── app.js                  # Express 应用装配
│   ├── index.js                # 服务启动入口
│   ├── config/                 # 数据库配置
│   ├── middleware/             # 认证与管理员鉴权
│   ├── models/                 # Sequelize 模型
│   ├── realtime/               # WebSocket 实时能力
│   ├── routes/                 # API 路由
│   ├── services/               # 服务端业务服务
│   └── utils/                  # 工具函数与环境变量读取
├── data/                       # 本地 SQLite 文件目录
├── Dockerfile
├── docker-compose.yml
├── start.sh
└── README.md
```

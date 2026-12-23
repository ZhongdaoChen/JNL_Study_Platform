# JNL学习小助手

帮助家长陪孩子学习中英文：每日录入新内容 → 按语言分隔为学习条目 → 基于「儿童版 SM-2」间隔重复算法安排读、拼、写复习，并支持人工评分、多设备云端同步、AI 例句提示、配置同步与数据共享。

## 功能模块
1. **录入新内容**：英文按英文/中文逗号拆分，中文仅按中文句号「。」拆分（保留句内逗号）；先预览并可删除不需要保留的条目，再写入记忆库；可选学习日期，默认今天。
2. **今日复习**：按记忆曲线列出到期内容，分为英文读、英文拼、中文读、中文写四个队列；每日最大个数可配置，超出上限时按配额选词（英文：从未复习的新词保底 10%、逾期超 3 天 40%、不稳定 30%、普通 20%；中文读的字词：一半老词、一半新词——新词严格最多占一半名额、单数上限时多出的 1 个给新词，新词多时按等待最久优先、排不下的留到明天，以确保所有字尽快都出现过，一侧不足时剩余名额让给另一侧），评分即写库，重进可继续。中文读、中文写的配置数量只限制字词，每天各额外安排 5 句（超过 3 个汉字算句子，标点、空格不计）；句子独立计数，不占字词名额也不适用一半新老拆分，设置为不限时也仍为 5 句。仅取到期且符合复习资格的句子，不足时按实际数量；句子额度内从未复习过的句子优先（等待最久排前），剩余名额按逾期最久给已复习句子；当天重进只补剩余额度，「彻底陌生」的补做继续保留。
3. **复习反馈**：四档评分（秒读 / 熟练 / 略陌生 / 彻底陌生）自动更新复习计划；彻底陌生会当天补做两遍（第一遍约在 10 个词之后，其余在队列末尾）。每次进入启用倒计时的复习模块时，需首次手动点击“继续倒计时”或按空格，后续单词才会自动倒计时；超时会自动判为彻底陌生，三个单词及以上的词组倒计时翻倍。
4. **中文读人工评分**：与英文读共用「秒读 / 熟练 / 略陌生 / 彻底陌生」四个按钮和 A/S/D/F 快捷键，评分后进入下一个字，熟练度、复习间隔、当天补做及保存逻辑一致。不再显示麦克风、语音评估、标准读音和辅助词，也不会请求麦克风权限或调用语音接口；已有学习进度保留。中文读继续关闭倒计时，其他复习模式保持原有规则。
5. **AI 例句提示**：复习时可「看例句提示」调用 AI 生成儿童例句和临时配图，例句生成后落库复用，也可「换一句」重新生成。
6. **总览 / 统计**：查看已录入词 / 字、读熟练度、拼写熟练度、熟练度波动率、连续学习天数、今日到期和近 7 天趋势。
7. **配置与数据共享**：配置复习倒计时、四类复习每日上限，并可云端保存；也可把当前账户学习数据推送共享给另一个已注册邮箱。
8. **版本更新与建议**：录入页底部展示版本日志，并可提交使用建议（写入独立 feedback 表）。
9. **管理员页面**：仅管理员邮箱可见，汇总各用户登录时间、录入明细与建议。

## 技术栈
- 前端：React + TypeScript + Vite（纯静态，PWA 方向）
- 后端：Supabase（Postgres + Auth + RLS 行级安全多用户隔离）
- AI：Vercel Serverless 代理调用通义千问（qwen-turbo）和 Qwen-Image-2.0。历史语音实现和接口保留，但当前复习界面不使用。
- 存储模式：配置了 Supabase env 时走云端同步，否则自动回退到浏览器本地存储，可立即试用。

## 本地运行
```bash
npm install
npm run dev
# 需要调试 /api 下的 AI / 发音接口时，请改用 vercel dev
```

中文录入示例：`山。小猫。小猫，在床上睡觉。` → `山`、`小猫`、`小猫，在床上睡觉`。连续句号产生的空条目会忽略，首尾空白会去除，相同条目会去重。此规则只影响新录入，不重新拆分或合并历史数据。

## 核心目录
- `src/lib/tokenizer.ts` — 条目拆分引擎（英文按逗号 / 中文按中文句号）
- `src/lib/sm2.ts` — 儿童版 SM-2 间隔重复算法（读 / 拼写双轨参数集中在 `SM2_CONFIG`）
- `src/lib/wordService.ts` — 业务服务层（录入 / 到期队列 / 复习反馈 / 当天补做）
- `src/lib/reviewQueue.ts` — 复习会话队列的当天补做排队规则（首遍补做延后约 10 词，其余在队尾）
- `src/lib/statsService.ts` — 学习统计（打卡 / 熟悉读 / 到期预测 / 7 天趋势 / 波动率）
- `src/lib/ai.ts` — AI 例句和临时配图生成（调用 `/api/generate-sentence`、`/api/generate-image`）
- `src/lib/pronunciationApi.ts` / `pronunciationRules.ts` / `speechRecorder.ts` — 历史语音实现，当前复习界面不调用
- `src/components/PronunciationPractice.tsx` / `src/components/pronunciationSession.ts` — 历史语音组件（不再挂载）及会话辅助函数；例句队列合并仍使用辅助函数
- `src/lib/repo.ts` / `localRepo.ts` / `supabaseRepo.ts` / `db.ts` — 仓储接口与本地 / 云端可切换实现
- `src/lib/userSettings.ts` / `dataShare.ts` — 用户配置云端同步与账户间数据共享
- `src/lib/admin.ts` / `changelog.ts` — 管理员 RPC 与版本日志
- `src/components/` — 各功能模块界面（AuthGate / Workspace / 录入 / 复习 / 总览 / 统计 / 配置 / 管理员）
- `api/generate-sentence.ts` / `api/generate-image.ts` / `api/assess-pronunciation.ts` / `api/generate-pronunciation-examples.ts` / `api/synthesize-pronunciation.ts` — Vercel Serverless：服务端代理通义千问文本、图片、发音评估、辅助词和标准读音生成（共读 `QWEN_API_KEY`；发音评估单阶段调用固定的 `qwen3.5-omni-flash`，通过 OpenAI 兼容 Chat Completions 流式协议直接读取原始录音，一次返回转写文本 + JSON 判定，再由服务端严格校验状态与置信度；TTS 固定为 `qwen3-tts-instruct-flash` 并携带标准普通话指令，音色默认 `Cherry`）
- `api/pronunciationSecurity.ts` — 校验 Supabase Session Bearer Token，并通过 Supabase RPC 实施跨 Vercel 实例的用户/IP 频率与并发限制
- `supabase/schema.sql` — 数据库结构 + RLS 多用户策略 + 管理员 / 数据共享 / 语音限流 RPC（幂等，可重复执行）

## 接入 Supabase（多设备同步）
以下语音模型、service-role 和限流配置仅供维护保留的历史语音接口，当前人工评分不依赖这些语音配置。

1. 在 supabase.com 新建项目。
2. 在 SQL Editor 执行 `supabase/schema.sql`（升级后需重跑，幂等不丢数据），创建 `children / sentences / words / review_logs / feedback / user_settings`、语音请求限流表，以及管理员、数据共享、语音限流 RPC。已上线旧库必须先重跑 schema，再部署新版 Serverless 函数；否则发音接口会按设计关闭并返回 503。语音限流 RPC 只授予 `service_role`，`public / anon / authenticated` 均无执行权限。
3. 复制 `.env.example` 为 `.env.local`，填入 `VITE_SUPABASE_URL`、`VITE_SUPABASE_ANON_KEY`，并只在服务端环境配置 `SUPABASE_SERVICE_ROLE_KEY` 和 `QWEN_API_KEY`（两者都绝不能加 `VITE_` 前缀）。浏览器 bearer token 只用于向 Supabase Auth 验证身份；验证成功后，Serverless 才会用 service-role key 和已验证的用户 ID 调用限流 RPC。缺少 service-role key 时发音接口会失败关闭并返回 503。
4. 如需覆盖 TTS 音色，可选填 `QWEN_TTS_VOICE`。发音评估模型固定为 `qwen3.5-omni-flash`，TTS 模型固定为 `qwen3-tts-instruct-flash`，避免部署配置与安全策略漂移。`PRONUNCIATION_RATE_LIMIT_SECRET` 可单独设置 IP 指纹密钥；`PRONUNCIATION_SECURITY_TIMEOUT_MS` 和 `PRONUNCIATION_UPSTREAM_TIMEOUT_MS` 可调整服务端超时。每类操作的用户/IP频率、并发、租约（评估 60 秒、其余 30 秒）以及 synthesis 的账户级 `dashscope-tts` 滚动限制（3 次/秒、180 次/分钟）均硬编码在 SQL，调用方不能覆盖。上游 deadline 按 RPC 返回的实际剩余租约计算并预留安全余量；预算梯度为租约 60 秒 > 上游默认 35 秒 > 前端总超时 45 秒。DashScope 上游调用使用独立 undici dispatcher，把跨境建连超时从默认 10 秒压到 5 秒；评估遇限流或网络失败自动退避 1.5 秒重试（`PRONUNCIATION_RETRY_BACKOFF_MS` 可调，最多 5 次尝试，最坏总耗时仍在上游 deadline 内），502 消息附带脱敏诊断码（如 `[429:Throttling.RateQuota]`、`[net:UND_ERR_CONNECT_TIMEOUT]`）便于定位。评估录音在前端统一降采样为 16 kHz 单声道 WAV，函数区域固定 `sin1`（新加坡），缩短浏览器→函数→DashScope 两段上传耗时。
5. 配好 env 后 `db.ts` 自动切换为云端同步。

## 部署
- 当前使用 Vercel（framework=vite，output=dist，SPA rewrite，见 `vercel.json`），免费免备案、立即可用。
- 在 Vercel 设置上述环境变量后 Deploy，并把部署网址填入 Supabase Authentication → Site URL。
- 阿里云 OSS + 自有域名（jnlstudy.com）方案见 `DEPLOY.md`。

## 儿童版 SM-2 说明
评分四档：秒读、熟练、略陌生、彻底陌生。新词次日首复习；秒读让读熟练度 +1，熟练 +0.5，略陌生 -1（最低 0），彻底陌生清零并当天追加到队尾补做。读熟练度达到 `repetitions >= 4` 后自动进入英文拼 / 中文写队列；拼写 / 会写使用独立的 `spelling_*` 进度，`spellingRepetitions >= 5` 视为已熟悉拼写 / 会写。中英文共用同一套算法，仅按 `lang` 过滤；间隔封顶约 21 天，参数集中在 `src/lib/sm2.ts`。

# Local project guidance
Preserve the existing UI and prompt logic. This app runs locally with Node.js 22+.
Use npm install, npm run dev, npm run build, npm start.
Run npm test, npm run lint, and npm run typecheck before delivery.
Keep AI credentials only in server environment variables or .env.local. Never bundle secrets or local-data.
The base44Client frontend name is a compatibility facade, not a Base44 SDK connection.
Backend functions live in server/functions; AI and persistence adapters live in server.

## 仓库协作规则（全部仓库统一，2026-12-09）

- main 只通过 PR 合并。分支名用 `feat/`、`fix/`、`docs/`、`chore/` 加简短英文描述，合并后删除分支。
- 提交说明写成 `类型: 中文描述`，例如 `docs: 补充三视图规则`。
- 发版：更新 CHANGELOG.md（或版本号）→ 打 tag → 安装包放 GitHub Releases，不提交进仓库。
- 不提交依赖缓存、构建产物和大文件（单个超过 10 MB 的视频、PDF、大图）；需要时放 Releases 或网盘，在 README 留链接。
- 新建、停用或改变仓库职责时，同步更新 personal-hub 的 `项目总览.md`。

## Skill 持续进化与通用提示词（2026-12-12）
- 只保留用于分析与提示词撰写的语言模型选择；生图/视频目标平台不需要选择。保留图像、视频、视角、修复等任务类型及原有业务字段。
- 通用提示词使用自然语言，不强制平台专用版本、参数或模型绑定。新生成模型的能力变化只用于改进经过验证的通用方法，不重建目标模型选择器。
- server/skill-pack.json 是软件可自动读取的通用专业规则发布件，不替代已有内置 Skill 或正式专业仓库。每次有实质且可公开的改进时递增 revision，经 PR 与测试合入 main；软件在实际使用时定期检查，失败保留最后可用版本。禁止把私有仓库全文、个人偏好、商业素材、客户项目、凭据或聊天原文写入公开软件仓库。无法确认公开许可的内容不发布。
- 回归检查现有输出字段、模型选择、台词、局部修复、色卡与PS联动；真实模型效果与本地安装版单独验收，不将提交等同安装。

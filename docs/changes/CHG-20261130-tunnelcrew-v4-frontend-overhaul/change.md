# Change 合同：TunnelCrew v4.0 现代冷白三页式工程工作台大改版

- **Change ID**：`CHG-20261130-tunnelcrew-v4-frontend-overhaul`
- **风险等级**：`L2`（前端架构与交互大改版 + 2 行后端报告缩进修正，25 个 `/api/*` 契约与算法零破坏）
- **状态**：`completed`
- **批准状态**：已批准（Owner 批准改版计划、大白话交互蓝图及方案 a 现代冷白配色 · 2026-11-30）
- **回滚基线**：Git commit `bd2283e`（`chore(baseline): snapshot TunnelCrew v3.1 before v4.0 frontend overhaul`）

## 1. 变更目标与范围

1. **信息架构与视觉重塑**：以「单轴居中三页式骨架（`工作台` ｜ `评估报告` ｜ `归档与工具`）」+「现代冷白工程画板（`#F5F7FA` / `#FFFFFF` / `#2563EB`）」彻底消除旧版小字过多、按钮密集、视觉压迫问题，永久移除「3 分钟答辩引导模式」。
2. **完整保留原版 3D 能力并适配配色**：保留 `TunnelCanvas3D.tsx` 原版激光点云、错缝管片剖切、双轨与 OpenCV 病害标框，背景与雾效适配深石板蓝 `#131B29`，提供一键放大全屏与二维展开无缝切换。
3. **大白话呈现多智能体协作与查错重算**：4 个智能体（规划 → 编程 → 审查与验算 → 报告）以纯大白话清晰展示分工、查出误差并打回重写过程，点击直接打开红绿源码对比弹窗（彻底禁用「自愈」「E-401」「归因路由」「门禁沙箱」等工程黑话）。
4. **修复 5 处用户流程断链**：
   - 照片管理支持单张移除与一键清空；
   - 切换算例自动清空上一算例挂载的照片，防跨算例串台；
   - 未运行时显式提供「一键载入已有评估归档」；
   - 明确区分「历史归档预览」与「本次实时评估」；
   - 多张待确认照片支持连续流转。
5. **后端极小配套修正**：修复 `backend/agents.py` 中 `textwrap.dedent` 8 空格缩进问题，并清理历史 `data/runs/*/report.md` 术语残留。

## 2. 实际改动文件

- **设计宪法**：`DESIGN.md`（v4.0）、`MOTION.md`（v4.0）、`brief.md`（归档旧版至 `docs/brief-v2-archive.md`）
- **前端工程**：
  - `web/tailwind.config.js`、`web/index.html`、`web/src/index.css`、`web/src/constants.ts`
  - `web/src/hooks/useTunnelCrew.ts`、`web/src/App.tsx`
  - `web/src/components/TunnelCanvas3D.tsx`、`web/src/components/UnfoldCanvas2D.tsx`、`web/src/components/ui/Primitives.tsx`
  - `web/src/components/v4/{TopNavBar,MultiAgentCard,VisionReviewBox,CodeDiffDialog,WorkbenchPage,ReportPage,ToolsPage}.tsx`
- **后端与文档**：`backend/agents.py`、`AGENTS.md`、`docs/PRD.md`、`docs/project-status.md`、`docs/changes/index.md`

## 3. 验收与证据

- **后端全量回归**：`.venv/bin/pytest -q tests/` → **16 passed**（7.46s）。
- **前端构建**：`npx tsc --noEmit && npm run build` → 0 错误，产出 `dist/assets/index-CsidrhLE.js`（150.82 kB）与 `dist/assets/index-BssFUusj.css`（44.00 kB）。
- **可见文案审查与 `ego lite` 真机多态验证（`http://127.0.0.1:8000/?v=4.0.3`）**：
  - 覆盖 `1440×900` 与 `1280×800` 双视口；
  - 覆盖默认 2 轮协作工作台、全屏 3D 弹窗、二维展开图、照片挂载→宽画幅大图复核→单张移除、582 环空态→一键载入预置归档、报告页与四级证据溯源展开、归档与工具页全部 3 个标签；
  - 全程 0 横向溢出、0 `<12px` 小字、0 黑名单词、0 控制台报错。

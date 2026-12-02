# TunnelCrew · 盾构隧道多智能体健康诊断与三维数字孪生工作台

**TunnelCrew** 是一套面向盾构隧道运维与结构检测的工程级多智能体健康诊断系统。系统以《城市轨道交通盾构隧道结构病害检测技术规程》（**T/CECS 788-2020**）为主评定标准，并行计算 **TSI**（Tunnel Serviceability Index）与 **云-Copula 证据理论**三体系交叉印证，并提供三维激光点云与管片剖切数字孪生、二维展布图、多模态视觉理解与 OpenCV 几何测宽双引擎（`LVLMOpenCVDetector`：配置视觉模型时由视觉理解辅助初判 + OpenCV 几何测宽；未配置视觉模型时自动降级为纯本地 OpenCV 确定性引擎）、AST 安全沙箱隔离执行、独立确定性对拍验算及脱机复算验证包。

---

## 核心特性

- **4 个协作智能体 + 视觉理解与几何测宽双引擎的确定性 Harness**
  - **视觉识别双引擎（`LVLMOpenCVDetector` / `OpenCVOnlyDetector`）**：支持多模态视觉模型辅助初判 + 经典 OpenCV（多尺度黑帽、2D Frangi Hessian 管状滤波、光场校正、MAD 亮区分割）确定性几何测宽双引擎；未配置视觉模型时自动降级为纯本地 OpenCV 确定性模式；低置信度（`< 0.75`）、缺比例尺或命中第 `5.0.12` 条红线时自动挂起人机协同确认（HITL）。
  - **Planner Agent**：数据入检与三体系评估方案拆解。
  - **Coder Agent**：基于 `tunnel_sdk` 独立生成带 `# @rule[条款ID]` 锚点的 `calc_agent.py`，经 AST 静态安全门禁 + `sys.addaudithook` + 20s 超时 + 512MB RSS 看门狗的独立子进程沙箱执行。
  - **Reviewer / Verifier**：不调用大模型的独立确定性 `calc_oracle.py` 逐环逐项对拍；检出偏差自动归因并退回 Coder 重写（最多 3 轮硬停，绝不伪造通过结论）。
  - **Reporter Agent**：基于锁死校验结果生成 9 段国标评估报告，并打包零依赖 `offline_bundle.zip`（解压后 `python3 calc_agent.py` 即可脱机 100% 复现全部数值）。
- **纯净实拍评估与权威基准解耦**
  - 默认进入 **「现场实拍影像独立评估（20 环零旧病害）」**，支持单图、多图、直接拖入整个文件夹、选择文件夹与 CSV/Excel 台账；
  - 内置 **国标 81 环官方表 2 基准**（精确复现第 110~160 环 5 级大修、数学四舍五入 `4.5 → 5`）与 **上海地铁 582 环实测三方法算例**（`TSI = 3.97`、云-Copula `Ⅳ 级`）。
- **高可用模型网关**
  - 支持 DeepSeek、阿里云百炼、智谱 GLM、自定义 OpenAI 兼容端点与本地 Ollama；内置主备故障转移链、60 秒熔断冷却、瞬断自动重建连接池重试、单次运行令牌预算护栏与全链路 SQLite WAL 审计（`runs / events / llm_calls / code_revisions / artifacts`）。
- **交互式 3D 数字孪生与产品落地页**
  - 主工作台（`/`）：Three.js 激光点云 + 错缝管片剖切 + OpenCV 三维病害标框 + 二维展开图 + 零延迟触控板手势。
  - 独立产品落地页（`/landing/`）：含交互式 81 环点云与国标真值证据展示。

---

## 快速启动

### 1. 配置环境变量

复制模板并填入你的模型 API Key（`.env` 已被 `.gitignore` 严格忽略，切勿提交明文密钥）：

```bash
cp .env.example .env
# 编辑 .env，填入 DEEPSEEK_API_KEY / DEEPSEEK_BASE_URL / DEEPSEEK_MODEL
```

### 2. 安装依赖并构建前端

```bash
# Python 3.10+ 后端环境
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt

# 前端构建（Node.js 18+）
cd web
npm install
npm run build
cd ..
```

### 3. 启动本地服务

```bash
.venv/bin/uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

启动后在浏览器访问：
- 诊断工作台：`http://127.0.0.1:8000/`
- 产品落地页：`http://127.0.0.1:8000/landing/`

### 4. 运行自动化回归测试

```bash
.venv/bin/pytest -q tests/
```

---

## 目录结构

```text
tunnelcrew/
├── backend/          # FastAPI 服务、确定性状态机、多供应商网关、AST 沙箱、OpenCV 视觉、calc_oracle 与 tunnel_sdk
├── web/              # React 18 + TypeScript + Vite + Tailwind + Three.js 三页式工作台
├── landing/          # 独立工程化产品落地页（挂载于 /landing/）
├── data/             # 内置黄金算例与精选演示照片（运行期 SQLite 与密钥已忽略）
├── docs/             # PRD、项目状态与变更合同
├── tests/            # 单元、端到端、5 类故障注入、3 轮一致性与视觉真值离线评测
├── AGENTS.md         # 工程治理与领域数学红线规范
├── DESIGN.md         # 界面设计宪法
└── MOTION.md         # 动效契约规范
```

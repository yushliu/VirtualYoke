# GestureFlight — Technical Specification Package

**Revision:** 1.0 · 2026-12-03  
**Status:** executable simulation workbench. Phase evidence is recorded in [docs/verification](docs/verification/).

**Target:** desktop browser, original Three.js implementation, local webcam inference.

## 本地运行

目前可以在参考网格场景中开始、暂停、继续与重置 60 Hz 仿真。步数、仿真时间与丢弃时间来自当前会话。世界、跑道和键盘飞行从下一阶段开始。验收结果与 Phase 2 入口见 [Phase 1 交接记录](docs/verification/2026-12-03-phase-1.md)。

在此目录使用 Node.js 24 和 npm。安装依赖后启动开发服务，打开终端显示的本地网址。

```sh
npm ci
npm run dev
```

这台 Mac 可在当前终端运行 `export PATH="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH"` 选择已验证的 Node 24。也可使用常规 Node 24 安装。构建和预览分别运行 `npm run build` 与 `npm run preview`。自动验证使用 `npm run typecheck`、`npm run lint`、`npm test`、`npm run test:sim` 和 `npm run test:e2e`。首次浏览器测试前运行 `npx playwright install chromium`，或在已有 Chrome 的 macOS 终端运行 `PW_CHANNEL=chrome npm run test:e2e`。生产资源均随本地构建提供。

## 專案定位與閱讀方式

GestureFlight 是一個獨立重建的瀏覽器飛行模擬器。以 Jonny Leigh 的 JavaScript Flight Simulator 的公開功能說明作為功能參考，保留其世界、機場、飛行物理、第一與第三人稱視角、類比儀表、地圖、音效、存檔、鍵盤與設定功能；不複製原作程式、文件文字、模型或介面素材。新增以電腦攝影機辨識雙手的 AI Gesture Recognition 和 AI Virtual Yoke。

**最終展示：** 使用者在直線跑道上以按鍵啟動引擎、設定油門，使用雙手虛擬操縱桿控制地面轉向、起飛、繞一圈、對準同一跑道、降落，再以按鍵煞車停止。AI 模式是預設偏好，但須經使用者授權與校準才能接管。AI 關閉時，完整鍵盤控制仍然可用。油門、引擎與煞車始終由傳統控制處理；AI 不發出這些命令。

**自由飛行**是正常產品模式；繞場是驗收情境，不是強制任務、檢查點、排行榜或自動駕駛。即時地圖會隨飛機更新，開啟地圖不會自動暫停。

![Cockpit UI concept](diagrams/01-cockpit.png)

### 文件索引 / Reading order

| File | Purpose |
|---|---|
| [SPEC.md](SPEC.md) | Canonical product requirements, feature parity and definition of done |
| [ARCHITECTURE.md](ARCHITECTURE.md) | System boundaries, interfaces, clocks, module layout and failure handling |
| [docs/FLIGHT_MODEL.md](docs/FLIGHT_MODEL.md) | Flight dynamics, runway, takeoff, stall, landing and numeric contracts |
| [docs/GESTURE_SPEC.md](docs/GESTURE_SPEC.md) | Two-hand Yoke, calibration, tracking, channel ownership and safety transitions |
| [docs/WORLD_MAP.md](docs/WORLD_MAP.md) | Procedural world, airport, LOD, live map and boundary behavior |
| [docs/UI_AUDIO_SAVE.md](docs/UI_AUDIO_SAVE.md) | Screens, controls, instruments, audio, storage and restore |
| [docs/TESTING.md](docs/TESTING.md) | Traceable tests, performance protocol and final human demo |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Ordered delivery gates and evidence requirements |
| [AGENTS.md](AGENTS.md) | Codex development rules, architecture guardrails and verification workflow |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Confirmed decisions, engineering defaults and risks to verify |
| [docs/REFERENCES.md](docs/REFERENCES.md) | Public references, provenance and third-party licensing checklist |
| [diagrams/README.md](diagrams/README.md) | Diagram index, editable SVG originals and PNG previews |

### 給 Codex 的起始指令 / Kickoff

Copy this documentation tree to a new repository. Ask Codex to read `AGENTS.md`, then `SPEC.md`, `ARCHITECTURE.md`, all linked specifications and `IMPLEMENTATION_PLAN.md`. Start only with Phase 0. Before implementation, produce a short dependency and test plan; record any unresolved decision in `docs/DECISIONS.md`. Do not claim that later phases are complete until their exit evidence exists. Work through the phase gates in order. Use the original reference only for functional comparison, not as a code or asset source.

The normative technical documents are written in English to make implementation and test contracts unambiguous. The diagrams are original illustrations, not screenshots of a working simulator. Engineering parameters marked **baseline** or **target** are starting values to validate, not measured results or real-aircraft training specifications.

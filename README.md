# GestureFlight — Technical Specification Package

**Revision:** 1.0 · 2026-12-03  
**Status:** playable keyboard trainer at GF01, through Phase 3. Phase evidence is recorded in [docs/verification](docs/verification/).

**Target:** desktop browser, original Three.js implementation, local webcam inference.

## 本地运行

点击「开始仿真」后，按 **G** 点火，按住 **R** 加油门。空速约 **55 kt** 时按 **S** 抬头，离地后用短按修正俯仰。初始位置是 GF01 跑道 09，航向 090°，冷机，默认中等地形精细度。每次重置使用相同的种子和起点。

| 操作 | 按键 |
| --- | --- |
| 压头 / 抬头 | W / S |
| 左右滚转，地面转向 | A / D |
| 左右方向舵，地面优先转向 | Q / E |
| 增减油门 / 点火或关车 | R / F，G |
| 地面刹车 | 按住 B |
| 驾驶舱 / 追尾，环视 | 1 / 2，鼠标拖动 |
| 暂停 / 继续 | P 或 Esc |

在应用工程根目录执行下列命令。本次工作区已备好项目内的 Node、依赖和浏览器。重新下载的检出需先准备 Node 24、运行 `npm ci --cache .npm-cache`，再用 `npx playwright install chromium --no-shell` 安装测试浏览器。先设置下列缓存路径，使生成文件留在项目内。

```sh
export PATH="$PWD/.npm-cache/toolchain/node-v24.12.0-darwin-arm64/bin:$PATH"
export TMPDIR="$PWD/.npm-cache/tmp" PLAYWRIGHT_BROWSERS_PATH="$PWD/.npm-cache/browsers"
export npm_config_cache="$PWD/.npm-cache" npm_config_userconfig="$PWD/.npm-cache/empty-npmrc" npm_config_globalconfig="$PWD/.npm-cache/global-npmrc"
export XDG_CACHE_HOME="$PWD/.npm-cache/xdg" XDG_CONFIG_HOME="$PWD/.npm-cache/xdg/config" XDG_DATA_HOME="$PWD/.npm-cache/xdg/data"
mkdir -p "$TMPDIR"
npm run dev -- --host 127.0.0.1
```

实测起飞距离、绕场接地数据、自动化与人工项目状态见 [Phase 2–3 交接](docs/verification/2026-12-03-phase-2-3.md)。六大仪表、实时地图、音效、存档和真人键盘绕场由 Phase 4 接手。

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

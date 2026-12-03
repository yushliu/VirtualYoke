# GestureFlight — Technical Specification Package

**Revision:** 1.0 · 2026-12-03  
**Status:** the Phase 4 keyboard simulator is playable. Automated checks pass. The human keyboard circuit and listening checks await an operator. [Phase 4 verification](docs/verification/2026-12-03-phase-4.md)

**Target:** desktop browser, original Three.js implementation, local webcam inference.

## 本地运行

点击「开始仿真」后，按 **G** 点火，按住 **R** 加油门。空速约 **55 kt** 时按 **S** 抬头，离地后用短按修正俯仰。初始位置是 GF01 跑道 09，航向 090°，冷机，默认中等地形精细度。「重置」回到当前世界的起点。「设置 → 更换世界」经确认后使用新种子。

| 操作 | 按键 |
| --- | --- |
| 压头 / 抬头 | W / S |
| 左右滚转，地面转向 | A / D |
| 左右方向舵，地面优先转向 | Q / E |
| 增减油门 / 点火或关车 | R / F，G |
| 地面刹车 | 按住 B |
| 驾驶舱 / 追尾，环视 | 1 / 2，鼠标拖动 |
| 暂停 / 继续 | P 或 Esc |
| 展开 / 返回实时地图 | M。拖动平移、滚轮缩放，点「跟随」重新居中 |
| 保存 / 读取 | 每 10 秒仿真时间自动存档。暂停后可手动保存。重新打开同一地址，点「读取存档」，松开方向键再继续 |

在应用工程根目录执行下列命令。本次工作区已备好项目内的 Node、依赖和浏览器。重新下载的检出需先准备 Node 24、运行 `npm ci --cache .npm-cache`，再用 `npx playwright install chromium --no-shell` 安装测试浏览器。先设置下列缓存路径，使生成文件留在项目内。

```sh
export PATH="$PWD/.npm-cache/toolchain/node-v24.12.0-darwin-arm64/bin:$PATH"
export TMPDIR="$PWD/.npm-cache/tmp" PLAYWRIGHT_BROWSERS_PATH="$PWD/.npm-cache/browsers"
export npm_config_cache="$PWD/.npm-cache" npm_config_userconfig="$PWD/.npm-cache/empty-npmrc" npm_config_globalconfig="$PWD/.npm-cache/global-npmrc"
export XDG_CACHE_HOME="$PWD/.npm-cache/xdg" XDG_CONFIG_HOME="$PWD/.npm-cache/xdg/config" XDG_DATA_HOME="$PWD/.npm-cache/xdg/data"
mkdir -p "$TMPDIR"
npm run dev -- --host 127.0.0.1
```

驾驶舱提供六大模拟仪表、3D 操纵盘和实际舵面百分比。追尾视角保留空速、高度、航向和物理控制。发动机、风、失速与地面滚动音随飞行状态变化，可在设置中调节音量。当前版本的键盘飞行可直接离线使用本机静态构建。

真人绕场前，展开「试飞记录」并点击「开始记录本次飞行」。记录可在页面内选中复制，包含航迹采样、着陆接触点、姿态、速度与停稳时间。重载页面前请复制所需记录。真人复测步骤与验收条件见 [Phase 4 交接](docs/verification/2026-12-03-phase-4.md)。飞行模型的调校及无头绕场数据见 [Phase 2–3 交接](docs/verification/2026-12-03-phase-2-3.md)。

## 双手操纵盘实验（对话 4 · Phase 5）

本工作区已备好手部模型。在上面的项目环境中运行 `npm run prepare:gesture` 核对模型，再运行 `npm run dev -- --host 127.0.0.1 --port 4185 --strictPort --bypass-lock`。在桌面 Chrome 中打开[本机手势诊断页](http://127.0.0.1:4185/gesture-lab/)。全新检出先执行 `npm ci`，首次准备模型需要联网。页面运行时使用本机文件。生产构建使用键盘飞行入口。

启用摄像头后，按提示只举左手，再双手握持完成五步校准。按口令分别转动和推拉，每种条件做 10 轮。可随时关闭摄像头并复制数值报告。项目所有者已确认 Phase 5 验收通过。实机数值报告待补，下一阶段为飞行控制接入。[验证记录与操作步骤](docs/verification/2026-12-03-phase-5.md)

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

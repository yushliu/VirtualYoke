# GestureFlight · GF01 飞行模拟器

**[打开飞行模拟器 · Launch GestureFlight](https://yushliu.github.io/VirtualYoke/)**

**Revision:** 1.0 · 2026-12-03  
**当前版本 0.1.0** 支持左手 Virtual Yoke 与完整键盘飞行。左手版的真人复测待补。Phase 6 接入正式飞行页，Phase 7–8 真人验收仍开放。28 项需求、42 项测试及各自证据见[交付验收记录](docs/verification/2026-12-03-phase-6-8.md)。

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
| 左手 / 键盘 | V 或页面按钮。切换会暂停。左手模式下由操纵盘负责全部方向 |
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

右上角的「中文 / English」可随时切换界面语言。飞行和手势采集会继续进行，下次打开时会记住选择。

驾驶舱提供六大模拟仪表、3D 操纵盘和实际舵面百分比。追尾视角保留空速、高度、航向和物理控制。发动机、风、失速与地面滚动音随飞行状态变化，可在设置中调节音量。键盘模式进入飞行时无需摄像头或模型。

真人绕场前，展开「试飞记录」并点击「开始记录本次飞行」。记录可在页面内选中复制，包含航迹采样、着陆接触点、姿态、速度与停稳时间。重载页面前请复制所需记录。真人复测步骤与验收条件见 [Phase 4 交接](docs/verification/2026-12-03-phase-4.md)。飞行模型的调校及无头绕场数据见 [Phase 2–3 交接](docs/verification/2026-12-03-phase-2-3.md)。

## 左手试飞与本机离线运行

在应用根目录设置上方的工程内环境变量。全新检出先执行 `npm ci`。首次执行 `npm run build:local` 时，准备程序从固定地址取得手部与姿态模型并分别核验 SHA-256。已有模型缓存时，这一步可断网完成。

```sh
npm run build:local
npm run preview -- --host 127.0.0.1 --port 4194 --strictPort --bypass-lock --base /gestureflight/
```

打开[本机试飞页](http://127.0.0.1:4194/gestureflight/)。构建目录是 `dist/`，可通过本机 HTTP 在断开外网后运行。首次访问首选左手。点「左手设定 · 启用摄像头」进入整页校准并请求摄像头。直接点「开始仿真」即可选择键盘，应用会记住这个选择。

1. 镜头正对上半身，让左肩和左手掌根同时入镜。中立时把掌根放在与左肩近似同高的位置。跟随右侧人物示范依次完成左手识别、自然中立、抬高、放低、左转和右转。左侧镜像画出实际入镜的两只手。绿色左手用于采集，黄色右手仅显示手形。右侧动画在每一步都显示双手。每步自动采集并推进。动作做慢了可以接着做，超过 10 秒也会继续识别，点「重采这一步」可重新开始当前动作。六步完成后自动返回开始页。右手可以一直放在键盘上。中立位停约 0.8 秒，上下移动和转动到位后停约 0.3 秒。默认上下采集目标为掌根和左肩的高度差相对中立改变画面高度的 2%，左右转动目标为 7°，页面会按本次中立抖动显示实际目标。采集时自然握持即可。镜头读数来回波动时，页面会提示「正在平滑抖动」，并多采几帧来估计手的位置。飞行时会先过滤短暂波动，再将持续的上下移动和转动换成舵面指令。返回主画面即可点击「开始仿真」或按 P，左手暂时离镜也能开始。预览用白圈标出左肩、绿圈标出左手掌根。两条虚线随左肩移动。需要重新校准时点「重新设定左手」。
2. 左手手腕向左或向右倾控制地面转向，离地后控制滚转和协调偏航。掌根在左肩上、下各 6% 画面高度以内时，升降舵回中。掌根高过上虚线就持续抬机头，低过下虚线就持续压机头。与肩高相差 20% 画面高度时达到满舵。肩和手一起上下移动时，俯仰指令保持稳定。暂时看不到肩时，俯仰平滑回中，左手仍能转向。驾驶舱中的两只虚拟手跟随操纵盘一起转动和推拉。点火或关车用 G，调油用 R/F 或滑杆，轮刹用 B 或按钮。右手进出镜头或持续按键时，左手可继续操纵。左手出画后飞行继续，方向在 350 ms 内回中。转动手腕时也可以同时抬手或放低手。页面会显示左上、左下、右上或右下。保持转向时，仍可单独调整抬头或压头的幅度。左手离镜再回来时，轻握即可按当前倾角和掌根相对左肩的高度接回操纵。按 P 可手动暂停或继续。
3. 验收前选中等画质、种子 47922、GF01 跑道 09。展开「试飞记录」，每趟单独开始和结束记录，在刷新或下一趟前复制文本。展开「性能测量」可采集 30 秒预热后的 15 分钟数值。报告保存在当前页面，包含帧率、采集到首个物理步的延迟、有效覆盖与资源数量。
4. 真人键盘飞行 1 趟，再连续完成 3 趟左手飞行。每趟从 09 起飞、自由绕场、同向落回 09，跑道内 ≤1 kt 持续至少 2 个仿真秒，再关车。保留中止、重试和暂停记录。详细门槛与记录方法见[试飞规程](docs/TESTING.md#3-final-acceptance-flight-manual-no-in-game-mission)。

`npm run build` 在有本机模型缓存时生成完整构建，缺少缓存时可构建键盘版。`npm run build:local` 明确要求可校验的模型。构建自带第三方声明，项目分发许可证由所有者决定。[依赖、权重和许可清单](docs/DEPENDENCIES.md)

## 左手操纵盘诊断页（Phase 5）

本工作区已备好手部模型。在上面的项目环境中运行 `npm run prepare:gesture` 核对模型，再运行 `npm run dev -- --host 127.0.0.1 --port 4185 --strictPort --bypass-lock`。在桌面 Chrome 中打开[本机手势诊断页](http://127.0.0.1:4185/gesture-lab/)。全新检出先执行 `npm ci`，首次准备模型需要联网。页面运行时使用本机文件。该测量页由开发服务提供。正式飞行页使用同一套识别和校准算法。

启用摄像头后，按提示举起左手，再用左手轻握完成五步校准。按口令分别左右倾斜和上下移动，每种条件做 10 轮。可随时关闭摄像头并复制数值报告。先前 Phase 5 验收记录对应双手原型。左手版的实机数值报告待补。[验证记录与操作步骤](docs/verification/2026-12-03-phase-5.md)

## 專案定位與閱讀方式

GestureFlight 是一個獨立重建的瀏覽器飛行模擬器。以 Jonny Leigh 的 JavaScript Flight Simulator 的公開功能說明作為功能參考，保留其世界、機場、飛行物理、第一與第三人稱視角、類比儀表、地圖、音效、存檔、鍵盤與設定功能；不複製原作程式、文件文字、模型或介面素材。新增以電腦攝影機辨識左手的 AI Gesture Recognition 和 AI Virtual Yoke。

**最終展示：** 使用者在直線跑道上以按鍵啟動引擎、設定油門，使用左手虛擬操縱桿控制地面轉向、起飛、繞一圈、對準同一跑道、降落，再以按鍵煞車停止。AI 模式是預設偏好，但須經使用者授權與校準才能接管。AI 關閉時，完整鍵盤控制仍然可用。油門、引擎與煞車始終由傳統控制處理；AI 不發出這些命令。

**自由飛行**是正常產品模式；繞場是驗收情境，不是強制任務、檢查點、排行榜或自動駕駛。即時地圖會隨飛機更新，開啟地圖不會自動暫停。

![Cockpit UI concept](diagrams/01-cockpit.png)

### 文件索引 / Reading order

| File | Purpose |
|---|---|
| [SPEC.md](SPEC.md) | Canonical product requirements, feature parity and definition of done |
| [ARCHITECTURE.md](ARCHITECTURE.md) | System boundaries, interfaces, clocks, module layout and failure handling |
| [docs/FLIGHT_MODEL.md](docs/FLIGHT_MODEL.md) | Flight dynamics, runway, takeoff, stall, landing and numeric contracts |
| [docs/GESTURE_SPEC.md](docs/GESTURE_SPEC.md) | Left-hand Yoke, calibration, tracking, channel ownership and safety transitions |
| [docs/WORLD_MAP.md](docs/WORLD_MAP.md) | Procedural world, airport, LOD, live map and boundary behavior |
| [docs/UI_AUDIO_SAVE.md](docs/UI_AUDIO_SAVE.md) | Screens, controls, instruments, audio, storage and restore |
| [docs/TESTING.md](docs/TESTING.md) | Traceable tests, performance protocol and final human demo |
| [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md) | Ordered delivery gates and evidence requirements |
| [AGENTS.md](AGENTS.md) | Codex development rules, architecture guardrails and verification workflow |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Confirmed decisions, engineering defaults and risks to verify |
| [docs/REFERENCES.md](docs/REFERENCES.md) | Public references, provenance and third-party licensing checklist |
| [diagrams/README.md](diagrams/README.md) | Diagram index, editable SVG originals and PNG previews |

The normative technical documents are written in English to make implementation and test contracts unambiguous. The diagrams are original illustrations, not screenshots of a working simulator. Engineering parameters marked **baseline** or **target** are starting values to validate, not measured results or real-aircraft training specifications.

# Design Decision Register and Open Engineering Questions

Revision 1.0. Confirmed product decisions reflect the discussion; engineering defaults are proposals to verify, not assertions of validated behavior. Update with date, decision, reason, alternatives, affected requirements and test evidence.

## Confirmed product decisions

| ID | Decision | Reason |
|---|---|---|
| D01 | Independent rebuild; reference only for feature behavior | No explicit reference license observed; avoid code/asset reuse |
| D02 | Preserve full baseline capability, including 256 × 256 km world, LOD, both views, analog instruments, live map, procedural audio, save/restore | User corrected earlier reduction to small arena; baseline must be standalone useful |
| D03 | Free flight; same-runway circuit is final demo/acceptance, not compulsory mission | User's demo target is a way to demonstrate capability, not restrict all flights |
| D04 | Desktop webcam, local browser, left-hand Virtual Yoke | Owner requested a free right hand for physical controls |
| D05 | AI mode preferred ON, user can turn OFF; AI direction in ground and air automatically | User confirmed full direction recognition after AI enabled; keyboard fallback |
| D06 | Traditional physical controls for throttle, ignition and brake; AI not required for these | The right hand is free for keyboard and clickable controls |
| D07 | AI yoke rotation handles ground steering, airborne roll; raise/lower the left wrist for pitch; coordinated yaw assistance in AI | Continuous consistent direction control without pedals |
| D08 | Actual live world map, not a static route sketch or mandatory paused map | User explicitly wants real-time map; original paused map behavior adjusted |

## Engineering defaults adopted for the specification (subject to validation)

| ID | Default | Validation / possible revision |
|---|---|---|
| E01 | TypeScript/Vite/Three.js, pure physics, immutable snapshots, browser adapters, pinned dependencies | Bootstrap and architecture tests; no backend |
| E02 | Fictional GF01, runway 09/27, 1,200×35 m, field elevation 50 m, one original Cessna-like high-wing trainer | Tune runway/aircraft together after simulated takeoff/landing tests |
| E03 | Actual 256 km world with seed regeneration, bounded LOD, Low/Medium/High | Profile chunk budgets and draw distance; do not reduce world size without approval |
| E04 | Reference keys W/S, A/D, Q/E, R/F, B, G, M, P, 1/2; V AI switch, Esc pause | Reference README explicitly states W down/S up; use this despite less-specific/contrary build-plan wording. Check browser focus and accessibility |
| E05 | MediaPipe Hand Landmarker tracks up to two hands. The physical left hand supplies tilt and its palm-base height relative to the Pose Landmarker’s left shoulder supplies pitch | Highest-risk feasibility gate; no absolute metric depth claim. Ask user before any alternate gesture mapping |
| E06 | 120 ms hold, neutral by 350 ms, simulation continues throughout left-hand loss, automatic regrip at current left-hand tilt | Human tests; tune with evidence and approval if behavioral boundary changes |
| E07 | Default AI *preference* only; actual mode waits for permission/neutral/calibration; respect saved OFF | Browser camera privacy; no auto-engage or silent fallback in air |
| E08 | Live compact/expanded map, pan/zoom/follow; manual pause only | Test full-screen map input focus and tracking loss; not real geographic map |
| E09 | Simplified force and rate/torque model, forgiving stall and coordinated yaw, no altitude/heading hold | Tune aerodynamics and contact with headless and keyboard tests; log actual config |
| E10 | localStorage schema, seed regeneration, restore paused, autosave 10 simulated seconds | Test corruption/quota/compatibility; do not store raw images or hand histories |
| E11 | Medium LOD performance targets and three consecutive AI human circuits | Actual hardware/browser currently unverified; measure, do not invent values |
| E12 | Suggested MIT for new project, pending explicit owner approval; third-party terms independently recorded | Before public distribution, verify model artifact and SDK licenses; don't assume SDK license covers weights |

## Phase 2–3 calibration · 2026-12-03

E02, E03 and E09 use seed 47922, GF01-v1, the proposed three LOD budgets and a 1,000 kg trainer with CLmax 1.27. The resulting nominal stall speed is 54.2 kt. The 60 Hz implementation uses airspeed-dependent rate response and a swept wheel contact with pre-impact telemetry. The [verification report](verification/2026-12-03-phase-2-3.md) records measured distances, trajectories, resource counts and the remaining human flight evaluation.

## Phase 5 owner acceptance · 2026-12-03

The project owner accepted the two-hand yoke feasibility stage and requested the implementation and verification records be pushed to GitHub. The 77 automated checks passed. The owner supplied no device-level measurements with the acceptance decision. The [Phase 5 report](verification/2026-12-03-phase-5.md) retains the recorded status of each physical-camera test.

## Phase 6–8 local handoff · 2026-12-03

The owner requested the integrated simulator and chose to receive the local build and verification report before supplying human flight records. D05–D07 now run through the production flight entry point. T40, T41 and the physical-camera portion of T42 retain their original criteria. The [acceptance report](verification/2026-12-03-phase-6-8.md) records the automated cases, build provenance, measured workloads and remaining operator sessions.

## 后拉校准容差 · 2026-12-03

操作者反馈原有后拉采集反复失败，要求放宽判定。A02、A03 和 A06 采用以个人中立抖动为基准的推拉门槛，基线从 15% 降到 4%。向胸前收仍产生抬头命令。松握、短暂漏帧和迟到的正确动作均有回归覆盖。[校准算法与规格](GESTURE_SPEC.md#3-feature-extraction-grip-and-neutral-calibration)

## 六步采集容差 · 2026-12-03

操作者反馈整页设定仍频繁采集失败，要求进一步降低动作门槛。A02、A03、A06 的正式设定与诊断页均采用基于中立抖动的 2% 推拉和 7° 旋转起始门槛。静止时测得的倾斜与掌幅抖动同时用于飞行回中死区。采集超过 10 秒会继续等待有效手势，操作者也可以选择重采当前一步。设备中断、正常追踪丢失与显式恢复依照既有飞行规则。[设定规格](GESTURE_SPEC.md#3-feature-extraction-grip-and-neutral-calibration)

## 摄像头抖动与实际舵量 · 2026-12-03

操作者指出手部身份识别正常，但手和镜头之间的采样可有约 5%–10% 抖动，且模拟器输出过于敏感。本次把稳定性的判定移到采样窗口的中心，并在方向量归一化前估计持续运动。推拉与转动的基础目标仍为 2% 和 7°。飞行和诊断页共享同一状态估计，飞行跟踪中断沿用原失效期限。[校准与输出回归](../tests/unit/yoke-jitter.test.ts)

## 左手操纵、右手按键 · 2026-12-03

按操作者要求，单手与双手入镜共用同一套左手方向输入。全屏设定识别并锁定举起的左手，之后从左手腕到指根的角度提取转向，从左掌相对中立位置的投影大小提取推拉。右手可以一直操作油门、点火或刹车。原型的双掌连线、双掌深度一致性和单手按键三秒宽限由此替换。实际左手追踪丢失后仍按 120 / 350 / 500 ms 保持、回中和暂停。原双手真人结果仅代表原型。[现行手势规格](GESTURE_SPEC.md)

## 双手显示与左手输入 · 2026-12-03

操作者要求设定页同时呈现实际看到的左右手和双手动作示范。摄像头预览绘出每只可见手的指节和掌形。动画及驾驶舱都保留虚拟右手。操纵输入从确认身份起只读取左手候选，右手高度、握姿和是否入镜均不参与任何采集或方向计算。视觉模型采用 Tasks 的未镜像输入约定，镜像开关只作用于预览。[MediaPipe Tasks 手部身份约定](https://github.com/google-ai-edge/mediapipe/blob/master/mediapipe/tasks/python/vision/hand_landmarker.py)

## 左手上下移动控制俯仰 · 2026-12-03

根据操作者反馈，将前后推拉替换为上下移动。以中立时左手腕的画面高度为基准，抬高手腕抬头，放低手腕压头。校准分别采集上下端点，抗抖处理使用画面高度的比例。左手腕同时可以倾斜以控制转向，右手继续仅显示。驾驶舱机械操纵盘继续反映飞机实际舵量。[手势映射](GESTURE_SPEC.md#4-continuous-mapping)

## 转向与接管时的手部位置 · 2026-12-03

左转、右转校准和接管就绪均按左手倾角判断。开始或从暂停恢复时，操作者可以把左手放在镜头内任意舒服的位置。有效轻握并摆回中立倾角约 0.3 秒后，手动开始会把此刻的滤波手腕高度定为俯仰中立位。原先校准的上下行程仍然有效。连续飞行时保持该高度参考，短暂遮挡后重获相同姿势也沿用该参考。[手势规格](GESTURE_SPEC.md)

## 飞行中左手出画 · 2026-12-03

操作者将出画视为正常动作。飞行中丢失左手时，保留上次方向最多 120 ms，在距最后有效样本 350 ms 时回中，仿真时间和物理按键继续工作。离镜较久后，左手在任意可见位置轻握并保持中立倾角约 300 ms 即自动接回方向。主动暂停仍需手动继续，摄像头断开或识别进程故障仍会暂停并提示处理。[飞行页回归](../tests/ai-flight/production.spec.ts)

## 设定完成即可开始 · 2026-12-03

最后一个设定动作是右转，原先的开始按钮还会等待中立倾角连续保持 0.3 秒。现以本次摄像头和模型就绪、六步设定完成作为手势模式的启动条件。点击开始或按 P 后，仿真立即运行。只使用启动后采到的第一个有效左手姿势建立俯仰中立高度，两个方向从零接入。手动继续也使用同一流程。飞行途中出画后的接管沿用已有规则。[正式飞行页测试](../tests/ai-flight/production.spec.ts)

## 画面三区控制俯仰 · 2026-12-03

操作者提出将镜头中央约三分之一到一半作为俯仰中立区。现取中央 40%，上、下各留 30%。左手腕越过横线后逐渐增加同方向的升降舵量，在距顶部 16% 或 84% 的位置达到满量。设定与飞行预览显示同一组分界线，按实际视频帧定位。开始、手动继续和离镜接回都使用固定分区。原来的个人上下校准动作保留，供确认方向及估计抖动。腕与掌根在镜头内时允许多根指尖轻微越界，以便在上区维持输入。[手势规格](GESTURE_SPEC.md)

## 回正后连续换向 · 2026-12-03

右转后在回正时漏掉一个观测，随后即使持续收到左手姿势，旧版也可能停在等待接回状态。飞行控制改为逐个接收有效左手姿势，使用当前已输出的舵量平滑过渡到新方向。左手回正、反向和跨俯仰区都沿用同一套计算。缺少有效观测时方向保持最多 120 ms，至 350 ms 回中。再次收到有效观测即可接续操纵。镜头旁显示左转、转向回正或右转。[连续动作回归](../tests/ai-flight/production.spec.ts)

## 左肩相对高度控制俯仰 · 2026-12-03

操作者选择以左肩作为上下动作的参照。每帧在本机识别左肩和左手，以掌根相对肩点的高度驱动升降舵。白色肩圈和两条虚线跟随身体上下移动。中立带宽在肩高上下各取画面高度的 6%，到 20% 达到满量。左肩失踪时升降舵回中、左手倾角继续控制转向。实机舒适行程和长期表现待真人验证。

## 同时操纵两轴，横向六档、纵向四档 · 2026-12-03

操作者反馈左肩参照的上下动作已大致通过试用，并要求在转向的同时抬头或压头。横向继续测左腕相对校准中立位的倾角，纵向沿用掌根相对左肩的高度。每帧独立选取横向左、右各三档和纵向上、下各两档。24 种双轴组合之外，两轴均可单独回中。档位边界设置双向切换余量，舵面平滑移向选定的目标。驾驶舱同时显示两项连续读数与目标档位。[双轴回归](../tests/ai-flight/production.spec.ts)

## 恢复连续操纵，简化为四个斜向提示 · 2026-12-03

操作者要求回到以左肩为参照的上一版手感。恢复 `db32b87` 的连续双轴映射、平滑和中立区。左腕转向和掌根高度同时生效。驾驶舱按当前操纵量显示左上、左下、右上或右下，也保留单独转向、抬头、压头和回中。[四个斜向回归](../tests/ai-flight/production.spec.ts)

## 中英文界面切换 · 2026-12-03

操作者要求在右上角切换中文与英文。首次访问沿用中文，明确选择的语言单独保存在本机浏览器中。驾驶舱、设置、全屏手势向导和测量页共用选择。切换时在当前页面更新显示，继续使用当前飞行、摄像头和采集进度。测量条件等操作者输入保留原文。[界面规格](UI_AUDIO_SAVE.md)

## Release blockers / open questions

- Validate wrist-height travel, neutral stability and simultaneous tilt on the operator’s camera.
- Exact flight coefficients, crash/landing envelope, LOD budgets, left-hand reacquisition and real-world performance need empirical tuning. Proposed values are not test results.
- The reference's public files were reviewed, not fully trial-flown; feature inventory covers documented capabilities. If additional actually observable baseline behavior is discovered, document requirement delta rather than copy code.
- Final distribution license and permission to bundle selected model files remain to be verified. No original reference files included. Static deployment is intended, not performed by this package.

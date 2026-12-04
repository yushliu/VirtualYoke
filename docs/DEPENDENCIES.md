# Phase 0 依赖与素材来源

所有版本均精确锁定。每个归档的官方 npm 下载地址和 SHA-512 完整性摘要见 [package-lock.json](../package-lock.json) 的 `resolved` 和 `integrity` 字段。安装使用原包，未修改上游源代码。Phase 0–4 的键盘构建使用 Three.js，Vite 随构建生成 `dist/.vite/license.md`，分发时应保留其中的版权与许可全文。

| 包 | 锁定版本 | 包内许可与署名 | 用途 |
| --- | --- | --- | --- |
| [three](https://github.com/mrdoob/three.js) | 0.187.0 | MIT，three.js authors | 浏览器 WebGL 场景 |
| [vite](https://github.com/vitejs/vite) | 8.4.1 | MIT，VoidZero 与 Vite 贡献者 | 本地服务与静态构建 |
| [typescript](https://github.com/microsoft/TypeScript) | 5.9.3 | Apache-2.0，Microsoft，附 ThirdPartyNoticeText | 严格类型检查 |
| [@types/three、@types/node](https://github.com/DefinitelyTyped/DefinitelyTyped) | 0.187.0、24.19.4 | MIT，Microsoft | 编译期声明 |
| [eslint、@eslint/js](https://github.com/eslint/eslint) | 10.16.0、10.0.1 | MIT，OpenJS Foundation 与贡献者 | 静态检查 |
| [typescript-eslint](https://github.com/typescript-eslint/typescript-eslint) | 8.74.0 | MIT，typescript-eslint 与贡献者 | TypeScript lint |
| [vitest](https://github.com/vitest-dev/vitest) | 5.1.2 | MIT，VoidZero 与 Vitest 贡献者 | 单元与无头仿真测试 |
| [@playwright/test](https://github.com/microsoft/playwright) | 1.65.2 | Apache-2.0，Microsoft，附 NOTICE | 自动化浏览器测试 |

Phase 0 的本机全新安装展开 142 个直接及传递包。核对包内 manifest 得到 MIT 105、Apache-2.0 19、BSD-2-Clause 6、BSD-3-Clause 2、ISC 6、BlueOak-1.0.0 2、MPL-2.0 2。锁中另含 26 个其他平台或可选的原生包，本机未安装。完整开发工具链如需再分发，应连同各包原始 LICENSE、适用的 NOTICE 和第三方声明逐包复核。浏览器由测试环境单独提供。

## 待确认的项目

- Phase 5 开发页和 Phase 6 正式飞行页共用下列 SDK 与模型。键盘运行时无需加载识别资源。
- 场景使用原创代码、系统字体与程序化网格。项目本身的公开分发许可待所有者决定。

## 手部与左肩识别依赖

| 项目 | 本地来源、版本和完整性 | 使用范围与条款 |
| --- | --- | --- |
| Google MediaPipe Tasks Vision JS 与 WASM | `@mediapipe/tasks-vision@0.10.32`，锁文件含官方 npm 包的 SHA-512。SIMD WASM SHA-256 为 `cb3ec20026a9aecc2a81a93c25630ceb5389297ddb7a5f0bd61dd09cde606b9b`，非 SIMD 为 `924274fcd5ac8985f6570a8573e7971b7bd2d580ba1b8f3beb0ba8f95db6347c`。 | 原包未改动，包内 manifest 标记 Apache-2.0。开发服务和本机 AI 构建按需提供 JS、加载器和对应的 WASM。[固定版归档](https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-0.10.32.tgz) · [上游许可](https://github.com/google-ai-edge/mediapipe/blob/master/LICENSE) |
| Google Hand Landmarker Full，FP16 v1 | `hand_landmarker.task`，7,819,105 字节。SHA-256 为 `fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1`。包含手掌检测和 21 点手部回归两个模型。 | Google 的任务文档链接的模型卡将此摘要对应的权重列为 Apache-2.0。下载到工程缓存后可生成含权重的本机 AI 构建。Git 源码不包含权重。[固定版下载](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) · [Google 任务文档](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) · [模型卡、摘要及许可](https://huggingface.co/litert-community/MediaPipe-HandLandmarker-Full) |
| Google Pose Landmarker Lite，FP16 v1 | `pose_landmarker_lite.task`，5,777,746 字节，SHA-256 `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`。 | 本机读取左肩位置，模型卡列为 Apache-2.0。[固定版下载](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) · [Google 模型卡](https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite) |

`npm run prepare:gesture` 将权重放在工程的 `.npm-cache/`，缓存命中时可断网校验。开发服务在发送模型前再次检查 SHA-256。该准备命令独立于安装和键盘运行。将来如随产品分发第三方文件，须随附适用的许可证和版权声明，保留上游 NOTICE（如有）并标明所作修改。[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)

## Phase 8 本机交付核对

0.1.0 锁文件含 0.10.32 版本的 MediaPipe。使用工程缓存离线新安装 143 个包，实际 manifest 计数为 MIT 105、Apache-2.0 20、BSD-2-Clause 6、BSD-3-Clause 2、ISC 6、BlueOak-1.0.0 2、MPL-2.0 2。`npm run build:local` 从已核验的权重和锁定的 SDK 输出本机文件，完整构建保留 `dist/.vite/license.md` 与 `dist/gesture-assets/{THIRD-PARTY.txt,LICENSE-Apache-2.0.txt}`。飞机、机场、仪表和程序化音效由项目源码生成。应用维持 `private: true` 与 `UNLICENSED`。公开分发与原始代码许可证仍由所有者确认。[视觉依赖声明](VISION-NOTICES.txt)

# Phase 0 依赖与素材来源

所有版本均精确锁定。每个归档的官方 npm 下载地址和 SHA-512 完整性摘要见 [package-lock.json](../package-lock.json) 的 `resolved` 和 `integrity` 字段。安装使用原包，未修改上游源代码。实际浏览器构建只包含 Three.js，Vite 随构建生成 `dist/.vite/license.md`，分发时应保留其中的版权与许可全文。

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

本机全新安装实际展开 142 个直接及传递包。核对包内 manifest 得到 MIT 105、Apache-2.0 19、BSD-2-Clause 6、BSD-3-Clause 2、ISC 6、BlueOak-1.0.0 2、MPL-2.0 2。锁中另含 26 个其他平台或可选的原生包，本机未安装。完整开发工具链如需再分发，应连同各包原始 LICENSE、适用的 NOTICE 和第三方声明逐包复核。浏览器由测试环境单独提供。

## 待确认的项目

- MediaPipe SDK、WASM 与 Hand Landmarker 权重均未引入。Phase 5 选定版本时分别记录发行方、版本、下载地址、摘要与许可文本，并核对本地打包和再分发权。详见 [来源核对清单](REFERENCES.md)。
- 场景使用原创代码、系统字体与程序化网格。项目本身的公开分发许可待所有者决定。

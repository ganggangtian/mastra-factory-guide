# Mastra Factory 学习中心

- [手机与桌面网页版](https://ganggangtian.github.io/mastra-factory-guide/)
- [从零开始的操作手册](使用手册.md) · [功能与场景指南](功能与场景指南.md)
- [Factory 中文工作台](https://github.com/ganggangtian/mastra-factory) · [星河书店](https://github.com/ganggangtian/mastra-factory-bookstore-demo)

## 编辑和发布手册

在本仓库执行 `npm ci` 和 `npm run docs:build`，两份 Markdown 会生成 `dist/index.html` 和 `dist/manual.html`。推送到 main 后，GitHub Actions 从 Markdown 构建并发布 GitHub Pages。

## 本机演练

1. 在同一父目录分别克隆工作台、教学仓库和示例仓库。安装 Node.js 22.19 或以上版本。先按工作台 README 初始化自己的本机学习实例。
2. 要体验独立手动看板，在工作台的 PowerShell 中先设置 `$env:VITE_FACTORY_LOCAL_BOARD='bookstore-demo'` 和 `$env:VITE_FACTORY_SIMULATED_PROVIDER='factory-local-demo'`，再运行 `npm run build`，启动服务。这是本地学习实例的可选配置。
3. 在教学仓库执行 `npm ci`，首次执行 `Copy-Item .env.example .env`。单独一个终端运行 `npm run demo:model`，它提供只监听 127.0.0.1:4112 的模拟端点。如果已有旧版模拟端点在使用该端口，沿用已有服务即可。
4. 在教学仓库另一个终端运行 `npm run demo:seed`，使用本仓库 `.runtime/demo-account.json` 中的本机凭据登录。再运行 `npm run demo:run` 验证卡片和本地 Git 演练。`BOOKSTORE_PATH` 可指定星河书店检出目录。
5. `npm run ui:check` 检查本地演练界面，`npm run docs:check-live` 检查线上书店和教学网站。浏览器检查需要 Playwright Chromium，或配置 `FACTORY_BROWSER_PATH` 指向已安装的 Chromium。

若沿用拆分前的本地演示账户，将旧工作目录的 `.runtime/demo-account.json` 安全复制到本教学仓库的同名忽略目录，以继续使用原密码。真实交付示例可运行 `npm run demo:github`，它使用相邻工作台仓库的通用追踪命令。

真实仓库、模型和 GitHub App 的配置写在工作台环境中，教学环境只存练习账户和测试产物。

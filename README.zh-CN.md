<p align="center">
  <img src="public/passport.svg" width="60" height="66" alt="">
</p>
<h1 align="center">PR Passport</h1>
<p align="center">
  <strong>你写下了 3 行代码。<br>看看它们走了多远。</strong>
</p>

[**在线体验 PR Passport**](https://nanami7seas.github.io/PR-Passport/) · [观看演示](docs/media/demo.webm) · [复核证据](docs/evidence.md) · [English](README.md)

输入 GitHub 用户名、个人主页或 PR 链接，查看你的改动进入了哪个 **npm 发布包**，再沿着锁文件找到引用这个版本的项目。无需注册。

2024 年 10 月 16 日，[一处颜色检测改动](https://github.com/alexeyraspopov/picocolors/pull/87)合入了 picocolors。不到 19 分钟，[npm 发布了 1.1.1](https://registry.npmjs.org/picocolors/1.1.1)。今天打开 [Vite 锁文件的第 5768 至 5769 行](https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L5768-L5769)，依然可以核对当时的版本和压缩包摘要。 在随仓库提供的索引里，**107 个不同的下游仓库**锁定了版本和 SHA-512 摘要均相同的发布包。

[![从 picocolors 的 PR 经 npm 追踪到 Vite，核对摘要、查看 Vue 快照并生成分享卡片](docs/media/demo.gif)](docs/media/demo.webm)

## 快速开始

GitHub Pages 版直接在浏览器里运行。打开网站后可切换到「简体中文」，点击真实案例即可体验，不消耗 GitHub API 额度。本地运行请使用已安装安全更新的 Node.js 24（至少 24.12）和 pnpm 11.25.0，在仓库根目录执行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm build:pages
pnpm preview:pages
```

打开[本地 PR Passport](http://127.0.0.1:4318/PR-Passport/)。如需安装 pnpm，可运行 `npm install --global --ignore-scripts pnpm@11.25.0`。

- **先看一条真实路线。** 打开 [picocolors #87](http://127.0.0.1:4318/PR-Passport/#/pr/alexeyraspopov/picocolors/87)，选择 Vite，再展开「核对摘要」。打开「时间线」，按年份或项目筛选 143 份匹配的快照。
- **查自己的贡献。** 输入用户名或个人主页，例如 `https://github.com/calvintwr`。系统从 GitHub 最近更新的最多 30 条合并记录中抽查最多 5 条，优先覆盖不同仓库、与索引包同名的项目以及可能涉及源码的改动。其余近期 PR 可单独选择。
- **直接查特定改动。** 粘贴 `https://github.com/debug-js/debug/pull/876` 或其他公开 PR 链接，即可跳过个人抽样。这条 PR 不在四个内置案例中。

查询新记录时，浏览器直接访问 GitHub 和 npm，并按需加载锁文件索引分片。请勿在搜索框里输入凭据。[GitHub 的匿名 REST 接口](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)通常每个 IP 每小时允许 60 次请求，搜索另有限额。一次分析可能消耗多次请求。遇到限流时，请查看可重试时间，或继续浏览已保存的真实案例。

## 在 GitHub 主页上展示一条路线

选中发布版本和下游项目，点击「分享护照 → GitHub README」。下载 `pr-passport.svg`，将其与 README 放在同一目录，再把生成的 Markdown 粘贴到 README。800 × 270 的 SVG 保留索引日期，点击卡片即可回到所选的版本和锁文件快照。也可在个人公开仓库中利用内置令牌[启用每周自动更新](docs/profile-card.md)。

[![alexeyraspopov 的贡献护照 SVG，点击查看社交分享图](docs/media/card.svg)](docs/media/image.png)

「社交图片」可在浏览器本地生成 1200 × 630 的个性化 PNG。请在公开部署的站点上复制分享链接。本地链接只有自己能访问。分享链接会标明账号或 PR，重新打开时结果可能随证据变化。社交平台抓取网页时会显示统一封面，发帖时可附上个人 PNG。

## 四条可以亲自查证的路线

下表每行列出一个已匹配的版本和 Vite v6.0.0 固定提交中的原始行号。最后一列将**该 PR 所有已验证版本**匹配到的仓库合并去重。

| 贡献者         | 已合并的 PR                                                            | npm 发布版本                                                    | 锁文件行号              | 下游项目数 |
| -------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------- | ---------: |
| alexeyraspopov | [picocolors #87](https://github.com/alexeyraspopov/picocolors/pull/87) | [picocolors@1.1.1](https://registry.npmjs.org/picocolors/1.1.1) | [5768–5769][vite-pico]  |        107 |
| gtm-nayan      | [strip-ansi #49](https://github.com/chalk/strip-ansi/pull/49)          | [strip-ansi@7.1.0](https://registry.npmjs.org/strip-ansi/7.1.0) | [6691–6692][vite-strip] |         47 |
| llimllib       | [ansi-regex #58](https://github.com/chalk/ansi-regex/pull/58)          | [ansi-regex@6.1.0](https://registry.npmjs.org/ansi-regex/6.1.0) | [3714–3715][vite-ansi]  |         22 |
| calvintwr      | [debug #926](https://github.com/debug-js/debug/pull/926)               | [debug@4.3.7](https://registry.npmjs.org/debug/4.3.7)           | [4242–4243][vite-debug] |        105 |

[vite-pico]: https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L5768-L5769
[vite-strip]: https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L6691-L6692
[vite-ansi]: https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L3714-L3715
[vite-debug]: https://github.com/vitejs/vite/blob/814120f2ad387ca3d1e16c7dd403b04ca4b97f75/pnpm-lock.yaml#L4242-L4243

[![中文贡献护照和 picocolors 发布版本的核验依据](docs/media/passport-zh.png)](docs/evidence.md)

### 一枚印章能证明什么

1. **GitHub 合并记录。** 公开 PR 标明作者和合并时间。系统核对合并提交中的源码补丁和 Git 文件对象，同样适用于压缩合并。
2. **npm 实际发布内容。** 核对包边界、仓库、发布时间和 Git 祖先关系。至少一个改动文件中的贡献必须保留到发布源码中。系统验证压缩包的 SHA-512 摘要后，逐字节比对其中的对应文件与发布源码。
3. **下游仓库快照。** 另一仓库的锁文件中必须存在从依赖入口可达、包名一致、版本精确且压缩包摘要相同的记录。点击「证据 JSON」可导出所选路线的哈希值、文件路径和原始链接。

安装 Git 2.49 或更新版本并连接网络后，运行以下命令可重新下载上游记录及固定提交的锁文件，独立复核[浏览器导出的证据](docs/media/pr-passport-87-evidence.json)。此过程不读取内置案例或本地索引。

```sh
pnpm verify:proof docs/media/pr-passport-87-evidence.json
```

「可能关联」的版本缺少部分证据，不计入已验证统计。数据缺失、证据冲突、源码转换、代码回退或抽样上限都可能让核验中止。即使版本已核实，也可能在当前索引中找不到匹配的下游记录。[查看逐步核验示例与反例](docs/evidence.md)。

**截至 2026 年 12 月 12 日**，索引覆盖 112 个精选仓库、174 份固定提交的锁文件、14,353 个 npm 包名和 231,490 条精确记录。支持 npm lockfile v2/v3 和 pnpm v9，包含开发、可选及传递依赖。可在「索引范围」内查询所有快照，也可[自行更新和扩展索引](docs/index.md)。

锁文件说明项目在特定快照中解析到了哪个版本。它无法证明安装、运行、首次采用时间或完整的生态影响范围。地球上的位置仅为示意，不代表贡献者或项目的地理位置。

## 免费托管

静态构建生成 `dist-pages/`。使用 GitHub Free 的公开仓库即可通过 [Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) 和[标准 Actions 运行器](https://docs.github.com/en/billing/concepts/product-billing/github-actions)免费托管，无需应用服务器、数据库或个人令牌。具体发布步骤、索引每周更新机制和平台限制见[部署指南](docs/deployment.md)。

本地开发可运行 `pnpm dev` 并打开 [localhost:4173](http://localhost:4173)。可选的 Node.js 服务支持服务端只读 GitHub 令牌、共享缓存和动态图片链接。生产运行可依次执行 `pnpm build` 和 `pnpm start`，也可参考 [Docker 部署说明](docs/deployment.md)。

## 了解项目与参与贡献

- [首版发布说明](docs/release.md) · [桌面端](docs/media/home-zh.png) · [移动端](docs/media/mobile.png) · [深色界面](docs/media/passport.png)
- [本地开发与参与贡献](CONTRIBUTING.md) · [架构与 HTTP 接口](docs/architecture.md) · [验证记录](docs/verification.md)
- [产品调研和取舍](docs/research.md) · [品牌和宣传素材](docs/launch.md) · [安全说明](SECURITY.md)
- [MIT 许可证](LICENSE) · [第三方资产与许可说明](THIRD_PARTY_NOTICES.md)

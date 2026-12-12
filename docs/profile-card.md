# Put a verified route on your GitHub profile

## A snapshot in two files

1. On a public PR Passport site, pick an npm release and a downstream lockfile. Open **Share passport → GitHub README**.
2. Download **pr-passport.svg**. Commit it alongside your profile's `README.md`, keeping the filename in lowercase.
3. Choose **Copy Markdown** and paste the result into the README. The image uses a relative path. Clicking it opens the selected release and downstream snapshot in PR Passport.

The standalone SVG contains no scripts or remote images. It includes the index date and a short identifier derived from the selected merge commit. The totals cover all verified releases in that scan. **Evidence JSON** captures the selected route and its original links for [independent verification](evidence.md). A shared URL can show different results after a refresh.

## Optional weekly updates

Use this option if you own a **public** profile repository with GitHub Actions enabled and an indexed downstream match. The workflow writes `pr-passport.svg` at the repository root. Keep custom artwork under a different name.

1. In the same dialog, expand **Update weekly with GitHub Actions**. Choose **Copy workflow** or **Download workflow** on a trusted GitHub Pages deployment. Inspect the source repository, pinned revision, permissions, and selected URL before installing it.
2. Save it in your public profile repository at `.github/workflows/pr-passport.yml` on the default branch. The generated file uses the public URL you shared and pins the generator to the site's full Git commit.
3. Open **Actions → Refresh my PR Passport → Run workflow**. Choose the default branch. Check the job result and confirm the card in your README. Future runs are scheduled for Tuesdays at 08:37 UTC. Disable or remove the workflow to stop them.

For a manual setup, choose **Copy template** in the local preview or copy [the workflow template](profile-card.yml) and replace these three literal values. Keep the surrounding quotes.

| Value                 | Replacement                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------ |
| `PASSPORT_REPOSITORY` | The public generator repository in `owner/repo` form                                                   |
| `PASSPORT_REVISION`   | A reviewed, full 40-character commit SHA in that repository                                            |
| `PASSPORT_URL`        | The full HTTPS link from **Copy link** on the trusted `*.github.io` site, including the hash and query |

The generator downloads the site's current index directory and required shards. It verifies the selected PR, archive and downstream record again using public sources. It commits only if SVG content changes. A change to the index date can change the SVG. An interrupted scan, unavailable index, lost route or missing lock leaves the last card in place. If a profile's recent sample has moved on, open the individual PR and regenerate the Markdown and workflow. To upgrade the generator, review and pin a new commit.

The job uses the repository's built-in [GitHub token](https://docs.github.com/en/actions/tutorials/authenticate-with-github_token) with `contents: write` for the push. The generator runs in a separate read-only job. Only the verified SVG passes to the write job. No personal token is required. GitHub bills [standard hosted runners in public repositories](https://docs.github.com/en/billing/concepts/product-billing/github-actions) at no charge. Branch rules can block pushes. In that case, use the downloaded SVG. GitHub can delay scheduled runs or [pause them after 60 days of inactivity](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

## Test the generator locally

After the [quick start](../README.md#quick-start), run these commands from the project root. The first command needs network access to GitHub and npm. The second runs offline tests of route validation and safe writes.

```sh
node scripts/profile-card.ts '/pr/alexeyraspopov/picocolors/87' pr-passport.svg
node --test tests/profile-card.test.ts
```

A plain path uses the index bundled with the checked-out revision. You can also pass a copied Pages link in single quotes to use that deployment's index. A route without a selection uses the highest-ranked verified route and its first snapshot. Choose a dedicated output file. A successful scan can replace it.

## 中文操作指南

1. 在公开站点选择发布版本和下游快照，打开「分享护照 → GitHub README」。下载 `pr-passport.svg`，和个人主页仓库根目录的 `README.md` 一起提交。将「复制 Markdown」得到的内容粘贴到 README 中。卡片保留当时的索引日期，点击图片可重新查看这条路线。
2. 若希望自动更新，展开「通过 GitHub Actions 每周更新」。下载工作流并核对代码仓库、固定提交、写入权限及分享网址。将文件保存到个人公开仓库默认分支的 `.github/workflows/pr-passport.yml`。自定义图片请另外命名。
3. 在 Actions 中手动运行一次 **Refresh my PR Passport**，检查运行结果与主页卡片。之后计划在每周二 08:37 UTC 运行。停用或删除工作流即可停止。

也可手工复制[工作流模板](profile-card.yml)。将 `PASSPORT_REPOSITORY` 替换为生成器的公开仓库名 `owner/repo`，`PASSPORT_REVISION` 替换为已审阅的 40 位提交 SHA，`PASSPORT_URL` 替换为可信的 `*.github.io` 站点生成的完整分享链接，保留引号。上方的本地命令可使用仓库自带的索引试运行。

工作流只需内置令牌的仓库内容写入权限。它会读取站点的最新索引，重新核验原始记录，只有图片内容改变才提交。若限流、路线缺失或核验中断，原卡片保持不变。个人近期抽样可能变化，可以改用单个 PR 的分享链接。若分支保护阻止提交，请使用手动下载。GitHub 可能延迟定时任务，公开仓库连续 60 天没有活动后也可能暂停任务。

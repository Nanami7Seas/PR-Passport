import { ArrowUpRight, Database, Globe, Menu, Moon, Search, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Snapshot } from '../server/locks.ts'
import { Home } from './Home.tsx'
import { asset, current, link, pages } from './paths.ts'
import { Result } from './Result.tsx'
import { explore, loadInfo } from './scan.ts'
import { date, type Explorer, External, Language, Mark, Modal, revision, useText } from './ui.tsx'

type Panel = 'how' | 'coverage' | 'menu' | null
function How() {
  const t = useText()
  const steps = [
    [
      t('A public pull request', '公开 PR'),
      t(
        'We check the author, merge time and resulting commit on GitHub. A profile scan samples up to five PRs from 30 recent updates, favoring indexed names, varied repositories and likely source changes.',
        '核对 GitHub 作者、合并时间和合并后的提交。个人查询从最近更新的 30 条合并记录中，综合包名、仓库多样性和标题线索，优先核验最多 5 条可能涉及源码的 PR。',
      ),
    ],
    [
      t('A change that shipped', '改动随包发布'),
      t(
        'We match a changed file to its nearest package, check the release commit history, and compare source with the actual npm archive. A verified route can represent part of a PR.',
        '根据改动文件定位最近的包，核对发布提交历史，并将源码与 npm 压缩包比对。验证通过的路线可以只覆盖 PR 的部分文件。',
      ),
    ],
    [
      t('An exact lockfile record', '精确的锁文件记录'),
      t(
        'We require the same package, exact version and SHA-512 hash in a downstream lockfile. Development and transitive dependencies count. We cannot infer installation, execution or first adoption.',
        '下游项目的锁文件必须匹配包名、精确版本和 SHA-512 摘要。包含开发依赖和传递依赖，无法据此推断是否安装或运行，也无法确定首次采用时间。',
      ),
    ],
  ]
  return (
    <>
      <ol className="how">
        {steps.map(([title, body], i) => (
          <li key={title}>
            <span className="mono">0{i + 1}</span>
            <div>
              <h3>{title}</h3>
              <p>{body}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="muted">
        {t(
          'Map positions are illustrative. Only verified matches appear in route totals. Missing evidence may reflect coverage gaps or transformed source.',
          '地图位置仅为示意。仅核实的记录会计入路线统计。索引覆盖有限或代码转换可能导致证据缺失。',
        )}
      </p>
      {pages && (
        <p className="muted">
          {t(
            'Your browser contacts GitHub and npm directly. Scans stay in this tab. GitHub’s anonymous quota is shared by everyone on your IP address.',
            '浏览器直接访问 GitHub 和 npm，分析结果仅保留在当前标签页。使用同一 IP 地址的用户共享 GitHub 匿名额度。',
          )}
        </p>
      )}
      <div className="row links">
        <External href="https://docs.github.com/en/rest/pulls/pulls">GitHub REST</External>
        <External href="https://github.com/npm/registry/blob/main/docs/responses/package-metadata.md">
          npm Registry
        </External>
        <External href={asset('/notices.txt')}>{t('Credits', '来源与许可')}</External>
      </div>
    </>
  )
}
function CoveragePanel({ info }: { info: Explorer }) {
  const t = useText()
  const [list, set] = useState<Snapshot[]>()
  const [error, setError] = useState(false)
  const [term, search] = useState('')
  useEffect(() => {
    loadInfo('coverage')
      .then((data) => {
        if (pages && data.version !== info.version) throw new Error('Index changed')
        set(data.snapshots)
      })
      .catch(() => setError(true))
  }, [info.version])
  const c = info.coverage
  const filtered = list?.filter((l) => l.repo.toLowerCase().includes(term.toLowerCase().trim()))
  return (
    <>
      <p className="muted">
        {t('Updated', '更新于')} {date(c.updatedAt, t)} · {c.snapshots} {t('pinned snapshots', '个固定快照')}{' '}
        · {c.packages.toLocaleString()} {t('package names', '个包名')}
      </p>
      <p>
        {c.records.toLocaleString()} {t('exact lockfile records from', '条精确锁定记录，覆盖')} {c.projects}{' '}
        {t(
          'projects. This is a curated sample of GitHub, including development dependencies.',
          '个项目。索引为选定的 GitHub 样本，包含开发依赖。',
        )}
      </p>
      <label className="filter row">
        <Search size={17} />
        <input
          aria-label={t('Filter projects', '筛选项目')}
          placeholder={t('Filter projects', '筛选项目')}
          value={term}
          onChange={(e) => search(e.target.value)}
        />
      </label>
      <div className="snapshots">
        {filtered?.map((l) => (
          <External key={l.url} href={l.url}>
            <b>{l.repo}</b> <span className="mono">{revision(l)}</span>{' '}
            <small>{l.records.toLocaleString()}</small>
          </External>
        ))}
        {filtered?.length === 0 && <p>{t('No matching snapshots.', '没有匹配的快照。')}</p>}
        {!list && (
          <p>{error ? t('Could not load the index.', '索引加载失败。') : t('Loading…', '加载中…')}</p>
        )}
      </div>
    </>
  )
}

function Body({
  theme,
  changeTheme,
  changeLanguage,
}: {
  theme: string
  changeTheme: () => void
  changeLanguage: () => void
}) {
  const t = useText()
  const [info, setInfo] = useState<Explorer>()
  const [error, setError] = useState(false)
  const [panel, open] = useState<Panel>(null)
  const [route, navigate] = useState(() => current().href)
  const home = current().pathname === '/'
  useEffect(() => {
    if (!pages) return
    const change = () => {
      open(null)
      navigate(current().href)
      document.title = 'PR Passport · Trace your open source contributions'
      window.scrollTo(0, 0)
      document.getElementById('main')?.focus({ preventScroll: true })
    }
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    explore()
      .then(setInfo)
      .catch(() => setError(true))
  }, [])
  const navigation = (
    <>
      <a href={link('/')} className={home ? 'active' : ''} aria-current={home ? 'page' : undefined}>
        {t('Explore', '探索')}
      </a>
      <button type="button" onClick={() => open('how')}>
        {t('How it works', '分析原理')}
      </button>
      <button type="button" onClick={() => open('coverage')}>
        {t('Coverage', '索引范围')}
      </button>
    </>
  )
  const action = t(
    theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode',
    theme === 'dark' ? '切换至浅色模式' : '切换至深色模式',
  )
  return (
    <>
      <button type="button" className="skip" onClick={() => document.getElementById('main')?.focus()}>
        {t('Skip to content', '跳至正文')}
      </button>
      <header className="bar">
        <div className="wrap row spread">
          <a className="brand" href={link('/')}>
            <img src={asset('/passport.svg')} alt="" width="31" height="34" />
            PR Passport
          </a>
          <nav className="row desktop-nav">{navigation}</nav>
          <div className="row controls">
            <button type="button" className="language row" onClick={changeLanguage} lang={t('zh-CN', 'en')}>
              <Globe size={17} />
              {t('简体中文', 'English')}
            </button>
            <button type="button" className="icon" onClick={changeTheme} aria-label={action} title={action}>
              {theme === 'dark' ? <Sun /> : <Moon />}
            </button>
            {info?.repository && (
              <a className="icon" href={info.repository} aria-label="GitHub">
                <Mark name="github" />
              </a>
            )}
            <button
              type="button"
              className="icon mobile-menu"
              onClick={() => open('menu')}
              aria-label={t('Menu', '菜单')}
            >
              <Menu />
            </button>
          </div>
        </div>
      </header>
      <div id="main" tabIndex={-1}>
        {home ? (
          <Home examples={info?.examples ?? []} />
        ) : (
          <Result key={route} openCoverage={() => open('coverage')} onCatalog={setInfo} />
        )}
      </div>
      {error && !info && (
        <p role="alert" className="wrap">
          {t('Unable to load examples.', '案例加载失败。')}{' '}
          <button className="link" type="button" onClick={() => location.reload()}>
            {t('Retry', '重试')}
          </button>
        </p>
      )}
      <footer className="wrap row spread">
        <button
          className="row index-summary"
          type="button"
          aria-haspopup="dialog"
          onClick={() => open('coverage')}
        >
          <Database size={15} />
          {info && (
            <>
              {info.coverage.projects} {t('projects indexed', '个索引项目')}
              <span>·</span>
              {t('Updated', '更新于')} {date(info.coverage.updatedAt, t)}
            </>
          )}
          {!info && t('Coverage', '索引范围')}
          <ArrowUpRight size={14} />
        </button>
        <span>
          {t('Public GitHub & npm data', '公开 GitHub 与 npm 数据')} <i /> {t('No sign-in', '无需登录')}
        </span>
      </footer>
      {panel === 'menu' && (
        <Modal title="PR Passport" close={() => open(null)}>
          <nav className="menu">
            {navigation}
            {info?.repository && (
              <External href={info.repository}>{t('Source on GitHub', 'GitHub 源码')}</External>
            )}
          </nav>
        </Modal>
      )}
      {panel === 'how' && (
        <Modal title={t('How it works', '分析原理')} close={() => open(null)}>
          <How />
        </Modal>
      )}
      {panel === 'coverage' && (
        <Modal title={t('Index coverage', '索引范围')} close={() => open(null)}>
          {info ? (
            <CoveragePanel key={info.version} info={info} />
          ) : (
            <p>{error ? t('Cannot load index.', '无法加载索引。') : t('Loading…', '加载中…')}</p>
          )}
        </Modal>
      )}
    </>
  )
}
export function App() {
  const html = document.documentElement
  const [zh, setZh] = useState(html.lang === 'zh-CN')
  const [theme, setTheme] = useState(html.dataset.theme ?? 'dark')
  useEffect(() => {
    html.lang = zh ? 'zh-CN' : 'en'
    html.dataset.theme = theme
    try {
      localStorage.setItem('pr-lang', zh ? 'zh' : 'en')
      localStorage.setItem('pr-theme', theme)
    } catch {
      /* Preferences still work for this page in private mode. */
    }
  }, [zh, theme])
  return (
    <Language.Provider value={zh}>
      <Body
        theme={theme}
        changeTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        changeLanguage={() => setZh(!zh)}
      />
    </Language.Provider>
  )
}

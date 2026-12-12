import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  GitMerge,
  GitPullRequest,
  Plane,
  ShieldCheck,
} from 'lucide-react'
import { useState } from 'react'
import { type Preview, parseTarget, pathFor, previewLink } from '../server/passport.ts'
import { asset, link } from './paths.ts'
import { Avatar, Mark, revision, useText } from './ui.tsx'

export function SearchForm() {
  const t = useText()
  const [invalid, set] = useState(false)
  return (
    <form
      className="query"
      onSubmit={(e) => {
        e.preventDefault()
        const value = String(new FormData(e.currentTarget).get('query'))
        const target = parseTarget(value)
        if (target) location.assign(link(pathFor(target)))
        else set(true)
      }}
    >
      <div className={`search${invalid ? ' invalid' : ''}`}>
        <Mark name="github" />
        <input
          name="query"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={invalid}
          aria-label={t('GitHub username, profile or pull request URL', 'GitHub 用户名、个人主页或 PR 链接')}
          maxLength={512}
          onChange={() => set(false)}
          placeholder={t('GitHub username or PR URL', 'GitHub 用户名或 PR 链接')}
        />
        <button type="submit" className="primary">
          {t('Trace code', '追踪代码')} <ArrowRight />
        </button>
      </div>
      {invalid && (
        <p className="form-error" role="alert">
          {t(
            'Enter a GitHub username, profile URL or full pull request URL.',
            '请输入 GitHub 用户名、个人主页或完整的 PR 链接。',
          )}
        </p>
      )}
    </form>
  )
}

function Globe({ example }: { example?: Preview }) {
  const t = useText()
  const vite = example?.stops['vitejs/vite']
  const vue = example?.stops['vuejs/core']
  const next = example?.stops['vercel/next.js']
  return (
    <nav
      className="atlas"
      aria-label={t('Illustrative route, locations are symbolic', '示意路线，位置仅为视觉表达')}
    >
      <div className="world">
        <img src={asset('/globe.png')} width="600" height="600" alt="" fetchPriority="high" />
      </div>
      <svg className="paths" aria-hidden="true" viewBox="0 0 700 580" fill="none">
        <defs>
          <linearGradient id="flight" x2="1" y2=".3">
            <stop stopColor="#ff9357" />
            <stop offset=".63" stopColor="#ffc089" />
            <stop offset="1" stopColor="#ff813e" />
          </linearGradient>
          <linearGradient id="orbit" x2=".1" y2="1">
            <stop stopColor="#89bdff" stopOpacity=".06" />
            <stop offset=".55" stopColor="#92c3ff" stopOpacity=".5" />
            <stop offset="1" stopColor="#89b5ff" stopOpacity=".05" />
          </linearGradient>
        </defs>
        <g stroke="url(#orbit)" strokeWidth="1">
          <path d="M146 198Q22 318 51 384C110 508 677 257 670 156Q664 103 539 115" />
          <path strokeDasharray="3 6" d="M131 373C-10 287 15 207 160 221S600 350 656 447Q694 529 536 483" />
          <path d="M173 126C135 24 238 0 363 91M455 513Q590 564 589 435" />
        </g>
        <g className="trails" stroke="url(#flight)" strokeWidth="2.3" strokeLinecap="round">
          <path d="M157 264Q195 118 298 300" />
          {vite && <path d="M298 300Q372 42 514 179" />}
          {vue && <path d="M298 300Q492 204 554 393" />}
          {next && <path d="M298 300Q400 394 255 449" />}
        </g>
        <g fill="#ff9b5a">
          <circle cx="157" cy="264" r="5" />
          <circle cx="298" cy="300" r="5" />
          <circle cx="514" cy="179" r="5" />
          {vue && <circle cx="554" cy="393" r="5" />}
          <circle cx="110" cy="384" r="3" />
          <circle cx="581" cy="245" r="3" />
        </g>
        <g fill="#9ccaff">
          <circle cx="222" cy="458" r="2" />
          <circle cx="120" cy="143" r="2.2" />
          <circle cx="640" cy="415" r="2.4" />
        </g>
      </svg>
      <Plane className="airplane" fill="currentColor" aria-hidden="true" />
      {example && (
        <>
          <a
            className="pin origin"
            href={link(`${previewLink(example)}#pull`)}
            aria-label={t('GitHub · View pull request evidence', 'GitHub · 查看 PR 证据')}
          >
            <Mark name="github" />
            <span>GitHub</span>
          </a>
          <a
            className="pin parcel"
            href={link(`${previewLink(example)}#release`)}
            aria-label={t('View npm release evidence', '查看 npm 发布证据')}
          >
            <Mark name="npm" />
            <span>npm</span>
          </a>
          {vite && (
            <a className="pin vite-pin" href={link(previewLink(example, 'vitejs/vite'))}>
              <Mark name="vitejs/vite" />
              Vite
            </a>
          )}
          {vue && (
            <a className="pin vue-pin" href={link(previewLink(example, 'vuejs/core'))}>
              <Mark name="vuejs/core" />
              Vue
            </a>
          )}
          {next && (
            <a className="pin next-pin" href={link(previewLink(example, 'vercel/next.js'))}>
              <Mark name="vercel/next.js" />
              Next.js
            </a>
          )}
        </>
      )}
    </nav>
  )
}

function Featured({ reports }: { reports: Preview[] }) {
  const [index, set] = useState(0)
  const report = reports[index]
  const t = useText()
  if (!report) return null
  const { end, projects: count } = report
  const next = (dir: number) => set((i) => (i + dir + reports.length) % reports.length)
  return (
    <section className="featured">
      <div className="row spread section-heading">
        <h2>
          <span className="tiny-line" />
          {t('Featured journeys', '精选旅程')}
        </h2>
        <div className="row pager">
          <span className="mono">
            0{index + 1} <span>/ 0{reports.length}</span>
          </span>
          <button
            className="icon box"
            type="button"
            aria-label={t('Previous journey', '上一个旅程')}
            onClick={() => next(-1)}
          >
            <ChevronLeft />
          </button>
          <button
            className="icon box"
            type="button"
            aria-label={t('Next journey', '下一个旅程')}
            onClick={() => next(1)}
          >
            <ChevronRight />
          </button>
        </div>
      </div>
      <article className="boarding" aria-live="polite" key={report.path}>
        <div className="traveler">
          <span className="micro">
            <ShieldCheck size={14} />
            {t('Verified route', '已验证路线')}
          </span>
          <div className="row">
            <Avatar name={report.author} />
            <b>@{report.author}</b>
          </div>
          <span className="sub">{report.title}</span>
        </div>
        <div className="itinerary">
          <a href={link(`${previewLink(report)}#pull`)}>
            <span className="ticket-icon merge">
              <GitMerge />
            </span>
            <b>
              {report.repo.split('/')[1]} #{report.number}
            </b>
            <span className="sub">{t('Merged PR', '已合并 PR')}</span>
          </a>
          <span className="connector" />
          <a href={link(`${previewLink(report)}#release`)}>
            <span className="ticket-icon npm">
              <Mark name="npm" />
            </span>
            <b>
              {report.packageName}@{report.version}
            </b>
            <span className="sub">{t('npm release', 'npm 发布')}</span>
          </a>
          <span className="connector plane">
            <Plane fill="currentColor" />
          </span>
          <a href={link(previewLink(report, end.repo))}>
            <span className="ticket-icon">
              <Mark name={end.repo} />
            </span>
            <b>
              {end.repo} <small>{revision(end)}</small>
            </b>
            <span className="sub">
              {count > 1
                ? t(`+ ${count - 1} more projects`, `另有 ${count - 1} 个项目`)
                : t('Lockfile snapshot', '锁文件快照')}
            </span>
          </a>
        </div>
        <a className="open-passport" href={link(previewLink(report, end.repo))}>
          {t('View passport', '查看护照')} <ArrowUpRight size={18} />
        </a>
      </article>
    </section>
  )
}

export function Home({ examples }: { examples: Preview[] }) {
  const t = useText()
  return (
    <main className="wrap homepage">
      <section className="hero">
        <div className="intro">
          <p className="lead">
            <GitPullRequest size={19} />
            {t('You wrote 3 lines of code.', '你写下了 3 行代码。')}
          </p>
          <h1>
            {t('Find out how far', '看看它们')}
            <br />
            <em>{t('they traveled.', '走了多远。')}</em>
          </h1>
          <p className="description">
            {t(
              'Follow your merged pull requests through npm releases to the projects that locked them.',
              '从合并的 PR 出发，追踪你的代码进入了哪些 npm 版本，又被哪些项目锁定。',
            )}
          </p>
          <SearchForm />
          <div className="suggestions">
            <span>{t('Try a real example', '体验真实案例')}</span>
            {examples.slice(0, 2).map((report) => (
              <a href={link(report.path)} key={report.path}>
                {report.repo.split('/')[1]} <span>#{report.number}</span>
              </a>
            ))}
          </div>
        </div>
        <Globe example={examples[0]} />
      </section>
      <Featured reports={examples} />
    </main>
  )
}

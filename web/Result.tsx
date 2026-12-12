import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CircleDashed,
  Clock,
  LoaderCircle,
  Plane,
  RotateCw,
  Share2,
  TriangleAlert,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { passportNumber } from '../server/card.ts'
import type { Issue } from '../server/model.ts'
import {
  fromPath,
  type Passport,
  type Progress,
  pathFor,
  projectCount,
  stampText,
  stats,
} from '../server/passport.ts'
import { SearchForm } from './Home.tsx'
import { Journey, useJourney } from './Journey.tsx'
import { current, link, pages } from './paths.ts'
import { Share } from './Share.tsx'
import { type Budget, scan } from './scan.ts'
import {
  Avatar,
  date,
  type Explorer,
  External,
  issueText,
  Modal,
  retryTime,
  stageText,
  useText,
} from './ui.tsx'

function Seal({ report }: { report: Passport }) {
  const code = stampText(report)
  return (
    <svg className="passport-seal" viewBox="0 0 170 170" aria-hidden="true">
      <defs>
        <path d="M19 85a66 66 0 1 1 132 0a66 66 0 1 1 -132 0" id="seal-type" />
      </defs>
      <g fill="none" stroke="currentColor">
        <circle cx="85" cy="85" r="81" strokeWidth="2.5" />
        <circle cx="85" cy="85" r="76" />
        <circle cx="85" cy="85" r="55" strokeWidth="2" />
        <circle cx="85" cy="85" r="39" />
        <ellipse cx="85" cy="85" rx="17" ry="39" />
        <path d="M46 85h78M51 66h68M51 104h68" />
      </g>
      <text fill="currentColor" fontSize="12.3" letterSpacing="2" fontWeight="700">
        <textPath href="#seal-type" startOffset="9%">
          PR PASSPORT
        </textPath>
        <textPath href="#seal-type" startOffset="58%">
          {code}
        </textPath>
      </text>
      <Plane x={53} y={53} width={64} height={64} fill="currentColor" strokeWidth={1} />
      <circle cx={20} cy={85} r={3} fill="currentColor" />
      <circle cx={150} cy={85} r={3} fill="currentColor" />
    </svg>
  )
}
function Document({
  report,
  refresh,
  openCoverage,
}: {
  report: Passport
  refresh: () => void
  openCoverage: () => void
}) {
  const t = useText()
  const s = stats(report)
  const [share, setShare] = useState(false)
  const [recent, browse] = useState(false)
  const journey = useJourney(report)
  const { focus } = journey
  const number = passportNumber(report, focus.routeIndex)
  const user = report.path.startsWith('/u/')
  const other =
    report.recent?.filter((pr) => !report.pulls.some((p) => p.repo === pr.repo && p.number === pr.number)) ??
    []
  const statsList = [
    [s.merged, t('Merged PRs checked', '核验的合并 PR')],
    [s.sources, t('Source projects', '贡献项目')],
    [s.releases, t('npm releases', 'npm 发布版本')],
    [s.projects, t('Downstream projects', '下游项目')],
  ]
  return (
    <>
      <div className="row spread toolbar">
        <a className="row back" href={link('/')}>
          <ArrowLeft size={17} />
          {t('Explore', '探索')}
        </a>
        <div className="row">
          <button type="button" className="secondary" onClick={refresh}>
            <RotateCw />
            {t('Refresh', '重新分析')}
          </button>
          <button
            type="button"
            className="primary"
            onClick={(event) => {
              // A tap in WebKit may leave focus on the page behind the dialog.
              event.currentTarget.focus({ preventScroll: true })
              setShare(true)
            }}
          >
            <Share2 />
            {t('Share passport', '分享护照')}
          </button>
        </div>
      </div>
      <section className="document">
        <div className="document-top row">
          <Avatar name={report.author} />
          <div className="identity">
            <span className="micro">
              {t('Contributor passport', '开源贡献护照')}
              {number && <span title={t('Selected merge commit', '所选合并提交')}>{number}</span>}
            </span>
            <h1>@{report.author}</h1>
            <span className="sub">
              {user
                ? t(
                    `GitHub search · ${report.totalMerged} merged PRs found`,
                    `GitHub 搜索 · 找到 ${report.totalMerged} 个合并 PR`,
                  )
                : `${report.pulls[0]?.repo} #${report.pulls[0]?.number}`}
            </span>
          </div>
        </div>
        <div className="metrics">
          {statsList.map(([n, label]) => (
            <div key={label}>
              <b>{n}</b>
              <span>{label}</span>
            </div>
          ))}
        </div>
        <Seal report={report} />
      </section>
      <div className="row spread checked">
        <span>
          <Clock size={14} /> {report.cached ? t('Saved scan', '保存的分析') : t('Scanned', '分析于')} ·{' '}
          {date(report.checkedAt, t)}
        </span>
        {other.length > 0 && (
          <button className="link" type="button" onClick={() => browse(true)}>
            {t('Choose another recent PR', '选择其他近期 PR')} →
          </button>
        )}
        <button type="button" className="link" onClick={openCoverage}>
          {report.coverage.projects} {t('projects indexed', '个索引项目')} ↗
        </button>
      </div>
      {report.previous && (
        <p className="warning">
          {t('Refresh interrupted. Showing the last saved scan.', '更新中断，当前为上次保存的分析结果。')}
        </p>
      )}
      {report.issues.map((i) => (
        <p className="warning" key={i}>
          {issueText(i, t)}
        </p>
      ))}
      {report.retryAt && (
        <p>
          {t('Retry after', '可重试时间')} {retryTime(report.retryAt, t)}
        </p>
      )}
      {focus.missing && (
        <p className="warning">
          {t(
            'The shared route is no longer in this scan. Showing the current result.',
            '原分享路线已不在此次扫描中，以下为当前结果。',
          )}
        </p>
      )}
      <Journey report={report} journey={journey} />
      {report.pulls.length !== 0 && (
        <section className="pull-list">
          <h2>{t('Pull requests checked', '已检查的 PR')}</h2>
          {report.pulls.map((p, pull) => {
            const projects = projectCount(report.routes.filter((r) => r.pull === pull))
            const uncertain = p.packages.flatMap(
              (pkg) => pkg.candidates?.map((v) => `${pkg.name}@${v}`) ?? [],
            )
            return (
              <details key={p.repo + p.number}>
                <summary>
                  <span>
                    <b>
                      {p.repo} #{p.number}
                    </b>{' '}
                    {p.title}
                  </span>
                  {projects ? (
                    <span className="state verified">
                      <BadgeCheck />
                      {t(
                        `Verified · ${projects} project${projects === 1 ? '' : 's'}`,
                        `已验证 · ${projects} 个项目`,
                      )}
                    </span>
                  ) : (
                    <span className="state">
                      <CircleDashed />
                      {uncertain.length ? t('Possible', '可能关联') : t('No verified lock', '无已验证锁定')}
                    </span>
                  )}
                </summary>
                <div className="detail-content">
                  <div className="row links">
                    <External href={`https://github.com/${p.repo}/pull/${p.number}`}>GitHub PR</External>
                    {p.mergeSha && (
                      <External href={`https://github.com/${p.repo}/commit/${p.mergeSha}`}>
                        {p.mergeSha.slice(0, 8)}
                      </External>
                    )}
                    {user && (
                      <a
                        className="link"
                        href={link(pathFor({ kind: 'pr', repo: p.repo, number: p.number }))}
                      >
                        {t('Single PR passport', '单个 PR 护照')} →
                      </a>
                    )}
                  </div>
                  {p.packages.map((pkg, pkgIndex) => (
                    <div key={pkg.directory}>
                      <p>
                        {pkg.name} · {pkg.file}
                      </p>
                      {pkg.releases.map((r, release) => {
                        const i = report.routes.findIndex(
                          (route) =>
                            route.pull === pull && route.pkg === pkgIndex && route.release === release,
                        )
                        if (i < 0) return null
                        const count = projectCount([report.routes[i]])
                        return (
                          <div key={r.version} className="row links release-row">
                            <External href={`https://www.npmjs.com/package/${pkg.name}/v/${r.version}`}>
                              {r.version}
                            </External>
                            <span>{date(r.publishedAt, t)}</span>
                            <button type="button" className="link" onClick={() => journey.openRelease(i)}>
                              {count
                                ? t(
                                    `Explore ${count} project${count === 1 ? '' : 's'}`,
                                    `查看 ${count} 个项目`,
                                  )
                                : t('View release', '查看发布版本')}{' '}
                              →
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  ))}
                  {uncertain.length > 0 && (
                    <p className="warning">
                      {t('Possible releases, excluded from totals', '待核验的版本，未计入统计')} ·{' '}
                      {uncertain.join(', ')}
                    </p>
                  )}
                  {p.issues.map((i) => (
                    <p key={i}>{issueText(i, t)}</p>
                  ))}
                </div>
              </details>
            )
          })}
        </section>
      )}
      <div className="new-journey">
        <h2>{t('Where did your code go?', '你的代码去了哪里？')}</h2>
        <SearchForm />
      </div>
      {share && <Share report={report} focus={focus} close={() => setShare(false)} />}
      {recent && (
        <Modal title={t('Other recent merges', '其他近期合并记录')} close={() => browse(false)}>
          <p>
            {t(
              'We sample up to five PRs, favoring indexed names, varied repositories and likely source changes. Choose another from the 30 most recently updated results for a separate scan.',
              '个人护照结合包名、仓库多样性和标题线索抽查最多 5 条 PR。这里可从最近更新的 30 条记录里另选一条单独分析。',
            )}
          </p>
          <div className="snapshots recent">
            {other.map((pr) => (
              <a key={pr.repo + pr.number} href={link(pathFor({ kind: 'pr', ...pr }))}>
                <b>
                  {pr.repo} #{pr.number}
                </b>
                <span>{pr.title}</span>
              </a>
            ))}
          </div>
          <External
            href={`https://github.com/search?type=pullrequests&q=is%3Apr+is%3Amerged+author%3A${report.author}`}
          >
            {t('View all on GitHub', '在 GitHub 上查看全部')}
          </External>
        </Modal>
      )}
    </>
  )
}

export function Result({
  openCoverage,
  onCatalog,
}: {
  openCoverage: () => void
  onCatalog: (info: Explorer) => void
}) {
  const t = useText()
  const [report, set] = useState<Passport>()
  const [progress, update] = useState<Progress>()
  const [error, fail] = useState<{ issue: Issue | 'cancel'; retryAt?: string }>()
  const [cycle, restart] = useState(0)
  const [loading, busy] = useState(true)
  const controller = useRef<AbortController | null>(null)
  const path = current().pathname
  const target = fromPath(path)
  const [budget, setBudget] = useState<Budget>()
  const allowance = budget && (
    <p className="allowance">
      {t(`GitHub · ${budget.remaining} API requests left`, `GitHub · 剩余 ${budget.remaining} 次请求`)}
      {budget.resetAt && (
        <>
          {' '}
          · {t('Resets', '重置于')}{' '}
          {new Date(budget.resetAt).toLocaleTimeString(t('en-US', 'zh-CN'), {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </>
      )}
    </p>
  )
  const name = target?.kind === 'pr' ? `${target.repo} #${target.number}` : `@${target?.login ?? ''}`
  useEffect(() => {
    const abort = new AbortController()
    controller.current = abort
    const start = async () => {
      // Leave room for the server's 75 s budget and proxy transit. A stalled
      // connection may never deliver a final stream event.
      const timer = setTimeout(() => {
        abort.abort()
        fail({ issue: 'timeout' })
        busy(false)
      }, 95_000)
      try {
        const input = fromPath(path)
        if (!input) {
          fail({ issue: 'not-found' })
          busy(false)
          return
        }
        await scan(pathFor(input), cycle > 0, abort.signal, (event) => {
          if (abort.signal.aborted) return
          if (event.type === 'catalog') return onCatalog(event.info)
          if (event.type === 'budget') return setBudget(event)
          if (event.type === 'progress') return update(event.progress)
          if (event.type === 'result') {
            document.title = `@${event.report.author} · PR Passport`
            set(event.report)
          } else {
            if (event.issue === 'not-found') set(undefined)
            fail(event)
          }
          busy(false)
        })
      } catch {
        if (!abort.signal.aborted) {
          fail({ issue: 'network' })
          busy(false)
        }
      } finally {
        clearTimeout(timer)
      }
    }
    void start()
    return () => abort.abort()
  }, [cycle, path, onCatalog])
  function retry() {
    setBudget(undefined)
    update(undefined)
    fail(undefined)
    busy(true)
    restart((n) => n + 1)
  }
  const notFound = error?.issue === 'not-found'
  const cancelled = error?.issue === 'cancel'
  return (
    <main className="wrap results">
      {loading ? (
        <section className="waiting">
          <div className="radar">
            <Plane fill="currentColor" />
            <LoaderCircle className="spin" />
          </div>
          <h1>{name}</h1>
          <div role="status">
            <p>{progress ? stageText(progress.stage, t) : t('Starting your journey…', '开始分析…')}</p>
            <p className="mono">
              {progress?.total ? `${progress.current} / ${progress.total} · ` : ''}
              {progress?.detail}
            </p>
          </div>
          {allowance}
          <button
            type="button"
            className="secondary"
            onClick={() => {
              controller.current?.abort()
              busy(false)
              fail({ issue: 'cancel' })
            }}
          >
            {t('Cancel', '取消')}
          </button>
        </section>
      ) : (
        <>
          {error && (
            <section className="waiting error" role="alert">
              <TriangleAlert size={36} />
              <h1>
                {cancelled
                  ? t('Scan canceled', '已取消分析')
                  : notFound
                    ? t('No public record found', '未找到公开记录')
                    : t('Scan interrupted', '分析中断')}
              </h1>
              <p>{name}</p>
              {!cancelled && (
                <p>
                  {notFound
                    ? t(
                        'Check the username or pull request URL. Only public GitHub records are available.',
                        '请检查用户名或 PR 地址。仅支持公开的 GitHub 记录。',
                      )
                    : issueText(error.issue as Issue, t)}
                </p>
              )}
              {pages && !cancelled && !notFound && (
                <p>
                  <a className="link" href={link('/pr/alexeyraspopov/picocolors/87')}>
                    {t('Explore a saved example', '浏览已保存的案例')} →
                  </a>
                </p>
              )}
              {error.retryAt && (
                <p>
                  {t('Retry after', '可重试时间')} {retryTime(error.retryAt, t)}
                </p>
              )}
              <div className="row">
                <a className="secondary" href={link('/')}>
                  {t('Explore', '探索')} <ArrowRight />
                </a>
                <button className="primary" type="button" onClick={retry}>
                  {t('Retry', '重试')}
                </button>
              </div>
            </section>
          )}
          {report && <Document report={report} refresh={retry} openCoverage={openCoverage} />}
          {allowance}
        </>
      )}
    </main>
  )
}

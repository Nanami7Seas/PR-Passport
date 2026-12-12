import {
  BadgeCheck,
  ChevronRight,
  Download,
  GitCommitHorizontal,
  GitMerge,
  LockKeyhole,
  Package,
  Pause,
  Plane,
  Play,
  Search,
  UserRound,
} from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { focusQuery, type Passport, projectCount, readFocus, routeDetails } from '../server/passport.ts'
import { proof } from '../server/proof.ts'
import { current, link, replace } from './paths.ts'
import { date, External, issueText, Mark, Modal, revision, useText } from './ui.tsx'

type Step = 'author' | 'pull' | 'commit' | 'release' | 'lock'
function selection() {
  const match = /^#(author|pull|commit|release|lock)$/.exec(current().hash)
  return (match?.[1] ?? 'lock') as Step
}
function duration(start: string | undefined, end: string, t: ReturnType<typeof useText>) {
  const elapsed = Date.parse(end) - Date.parse(start ?? '')
  if (!Number.isFinite(elapsed) || elapsed < 0) return ''
  const minutes = Math.floor(elapsed / 60000)
  if (minutes < 1) return t('Under a minute from merge to npm', '合并至发布不到 1 分钟')
  const unit = minutes < 60 ? t('min', '分钟') : minutes < 1440 ? t('hr', '小时') : t('d', '天')
  const value =
    minutes < 60 ? minutes : minutes < 1440 ? Math.floor(minutes / 60) : Math.floor(minutes / 1440)
  return t(`${value} ${unit} from merge to npm`, `合并至发布用时 ${value} ${unit}`)
}
export function useJourney(report: Passport) {
  const releaseNode = useRef<HTMLButtonElement>(null)
  const [focus, choose] = useState(() => readFocus(report, current().searchParams))
  const { routeIndex, lockIndex } = focus
  const [position, change] = useState(selection)
  const route = report.routes[routeIndex]
  const [playing, replay] = useState(false)
  useEffect(() => {
    if (!playing) return
    const steps: Step[] = ['author', 'pull', 'commit', 'release']
    if (route.locks.length) steps.push('lock')
    const next = steps[steps.indexOf(position) + 1]
    if (!next) {
      replay(false)
      return
    }
    const timer = setTimeout(() => change(next), 2200)
    return () => clearTimeout(timer)
  }, [playing, position, route])
  function select(next: Step, index = lockIndex, route = routeIndex) {
    replay(false)
    change(next)
    const chosen = { routeIndex: route, lockIndex: index, missing: false }
    choose(chosen)
    replace(`${report.path}?${focusQuery(report, chosen)}#${next}`)
  }
  function toggle() {
    if (!playing) change('author')
    replay(!playing)
  }
  function openRelease(index: number) {
    select('release', 0, index)
    requestAnimationFrame(() => {
      releaseNode.current?.focus({ preventScroll: true })
      releaseNode.current?.scrollIntoView({ block: 'center' })
    })
  }
  return { focus, position, playing, route, select, toggle, releaseNode, openRelease }
}

function Timeline({
  details,
  current,
  pick,
  close,
}: {
  details: ReturnType<typeof routeDetails>
  current: number
  pick: (step: Step, index?: number) => void
  close: () => void
}) {
  const t = useText()
  const [year, setYear] = useState('')
  const [filter, setFilter] = useState('')
  const { pull, pkg, release, locks } = details
  // Keep the route's original indexes for selection. Dates refer to commits,
  // never to when a dependency was first added to a project.
  const ordered = locks
    .map((lock, index) => ({ lock, index }))
    .sort((a, b) => (a.lock.committedAt ?? '9999').localeCompare(b.lock.committedAt ?? '9999'))
  const years = [
    ...new Set(ordered.flatMap(({ lock }) => (lock.committedAt ? [lock.committedAt.slice(0, 4)] : []))),
  ]
  const visible = ordered.filter(
    ({ lock }) =>
      (!year || lock.committedAt?.startsWith(year)) &&
      lock.repo.toLowerCase().includes(filter.toLowerCase().trim()),
  )
  const time = (iso?: string) =>
    iso && (
      <time dateTime={iso}>
        {date(iso, t)} · {iso.slice(11, 16)} UTC
      </time>
    )
  return (
    <Modal close={close} title={t('Route timeline', '路线时间线')}>
      <div className="timeline-events">
        <button type="button" onClick={() => pick('pull')}>
          <GitMerge size={18} />
          <span>
            <b>
              {t('Merged', '合并')} · {pull.repo.split('/')[1]} #{pull.number}
            </b>
            {time(pull.mergedAt)}
          </span>
          <ChevronRight size={16} />
        </button>
        <button type="button" onClick={() => pick('release')}>
          <Package size={18} />
          <span>
            <b>
              {t('Published', '发布')} · {pkg.name}@{release.version}
            </b>
            {time(release.publishedAt)}
          </span>
          <ChevronRight size={16} />
        </button>
      </div>
      <p className="muted">
        {t(
          'Dates below show when each snapshot was committed. First adoption is unknown.',
          '快照日期为索引版本的提交日期，首次采用时间未知。',
        )}
      </p>
      <div className="row timeline-controls">
        <label className="filter row">
          <Search size={17} />
          <input
            placeholder={t('Search projects', '搜索项目')}
            aria-label={t('Search projects', '搜索项目')}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </label>
        {years.length > 1 && (
          <select
            aria-label={t('Snapshot year', '快照年份')}
            value={year}
            onChange={(e) => setYear(e.target.value)}
          >
            <option value="">{t('All years', '所有年份')}</option>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
        )}
      </div>
      <div className="row spread timeline-count">
        <span aria-live="polite">
          {t(
            `${visible.length} of ${locks.length} snapshot${locks.length === 1 ? '' : 's'}`,
            `快照 ${visible.length} / ${locks.length}`,
          )}
        </span>
        <span>{t('Oldest to newest · UTC', '按时间升序 · UTC')}</span>
      </div>
      <div className="snapshots timeline" key={`${year}:${filter}`}>
        {visible.map(({ lock, index }) => (
          <button
            key={lock.url}
            type="button"
            aria-current={current === index}
            onClick={() => pick('lock', index)}
          >
            <time dateTime={lock.committedAt}>{date(lock.committedAt, t)}</time>
            <b>{lock.repo}</b>
            <span>{revision(lock)}</span>
            <ChevronRight size={15} />
          </button>
        ))}
        {!visible.length && <p>{t('No projects found.', '没有找到项目。')}</p>}
      </div>
    </Modal>
  )
}

export function Journey({ report, journey }: { report: Passport; journey: ReturnType<typeof useJourney> }) {
  const t = useText()
  const [list, show] = useState(false)
  const { focus, position, playing, route, select, toggle } = journey
  const { routeIndex, lockIndex } = focus
  if (!route) {
    const missing = report.pulls[0]?.issues[0]
    return (
      <section className="no-results">
        <Plane size={35} />
        <h2>
          {report.totalMerged === 0
            ? t('No public merged PRs found', '没有找到已合并的公开 PR')
            : t('The trail stops before a verified release', '尚未核实对应的发布版本')}
        </h2>
        <p>
          {missing
            ? issueText(missing, t)
            : report.totalMerged === 0
              ? t(
                  'Try another profile or paste a specific pull request URL.',
                  '试试其他用户或输入单个 PR 链接。',
                )
              : t('There is not enough evidence to draw a route yet.', '暂无足够证据绘制传播路线。')}
        </p>
        {report.pulls.length > 0 && (
          <p>
            {t('Expand a pull request below for the evidence collected.', '展开下方的 PR 查看已收集的证据。')}
          </p>
        )}
        <a className="link" href={link('/')}>
          {t('Explore real cases', '查看真实案例')} →
        </a>
      </section>
    )
  }
  const details = routeDetails(report, route)
  const { pull, pkg, release, locks } = details
  const dest = locks[lockIndex]
  const step = position === 'lock' && !dest ? 'release' : position
  const source = proof(report, focus)
  const prUrl = source.request.url
  const nodes: { key: Step; icon: ReactNode; label: string; name: string; detail: string }[] = [
    {
      key: 'author',
      icon: <UserRound />,
      label: t('Contributor', '贡献者'),
      name: `@${pull.author}`,
      detail: 'GitHub',
    },
    {
      key: 'pull',
      icon: <GitMerge />,
      label: t('Pull request', '拉取请求'),
      name: `${pull.repo.split('/')[1]} #${pull.number}`,
      detail: date(pull.mergedAt, t),
    },
    {
      key: 'commit',
      icon: <GitCommitHorizontal />,
      label: t('Merge commit', '合并提交'),
      name: pull.mergeSha?.slice(0, 8) ?? '',
      detail: t('Base branch', '目标分支'),
    },
    {
      key: 'release',
      icon: <Package />,
      label: t('npm release', 'npm 发布'),
      name: `${pkg.name}@${release.version}`,
      detail: date(release.publishedAt, t),
    },
  ]
  const visible = [0, 1, Math.max(lockIndex, 2)].filter((i) => locks[i])
  const labels: Record<Step, string> = {
    author: t('Contributor', '贡献者'),
    pull: t('Pull request', '拉取请求'),
    commit: t('Merge commit', '合并提交'),
    release: t('Release evidence', '发布证据'),
    lock: t('Lockfile evidence', '锁文件证据'),
  }
  return (
    <section className="journey">
      <div className="row spread section-heading">
        <h2>{t('Route explorer', '路线探索')}</h2>
        {report.routes.length > 1 && (
          <select
            aria-label={t('Choose a release', '选择发布版本')}
            value={routeIndex}
            onChange={(e) => {
              select('lock', 0, Number(e.target.value))
            }}
          >
            {report.routes.map((r, i) => {
              const d = routeDetails(report, r)
              const count = projectCount([r])
              return (
                <option key={d.pull.repo + d.pull.number + d.pkg.name + d.release.version} value={i}>
                  #{d.pull.number} · {d.pkg.name}@{d.release.version} · {count}{' '}
                  {t(count === 1 ? 'project' : 'projects', '个项目')}
                </option>
              )
            })}
          </select>
        )}
      </div>
      <div className="map-panel">
        <div className="map-head row spread">
          <span className="micro">
            {dest ? (
              <>
                <BadgeCheck size={15} />
                {t('Verified route', '已验证路线')}
              </>
            ) : (
              t('Verified release', '已验证发布')
            )}
          </span>
          <div className="row map-tools">
            <span>{duration(pull.mergedAt, release.publishedAt, t)}</span>
            <button type="button" className="row replay" onClick={toggle}>
              {playing ? (
                <>
                  <Pause />
                  {t('Pause', '暂停')}
                </>
              ) : (
                <>
                  <Play />
                  {t('Replay route', '回放路线')}
                </>
              )}
            </button>
          </div>
        </div>
        <div className="graph" key={routeIndex}>
          {nodes.map((n) => (
            <button
              type="button"
              key={n.key}
              ref={n.key === 'release' ? journey.releaseNode : undefined}
              className={`node ${n.key}`}
              aria-pressed={step === n.key}
              onClick={() => select(n.key)}
            >
              <span className="node-icon">{n.icon}</span>
              <span className="node-caption">{n.label}</span>
              <b>{n.name}</b>
              <small>{n.detail}</small>
            </button>
          ))}
          <div className={`destinations count-${visible.length}`}>
            {visible.map((i, j) => (
              <button
                type="button"
                className="destination"
                key={locks[i].url}
                aria-pressed={step === 'lock' && lockIndex === i}
                onClick={() => select('lock', i)}
              >
                <svg className="branch" aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 90 100">
                  <path
                    d={`M0 ${50 + 100 * ((visible.length - 1) / 2 - j)} C47 ${50 + 100 * ((visible.length - 1) / 2 - j)} 43 50 90 50`}
                  />
                </svg>
                <Mark name={locks[i].repo} />
                <span>
                  <b>{locks[i].repo}</b>
                  <small>{revision(locks[i])}</small>
                </span>
              </button>
            ))}
            {!dest && (
              <div className="no-lock">
                <LockKeyhole />
                {t('No exact lock in this index', '索引中无精确锁定')}
              </div>
            )}
            {locks.length > 0 && (
              <button
                className="all-locks link row"
                type="button"
                aria-haspopup="dialog"
                onClick={() => {
                  if (playing) toggle()
                  show(true)
                }}
              >
                {t(
                  `Timeline · ${locks.length} snapshot${locks.length === 1 ? '' : 's'}`,
                  `时间线 · ${locks.length} 个快照`,
                )}{' '}
                <ChevronRight size={16} />
              </button>
            )}
          </div>
        </div>
        <div className="evidence" aria-live="polite">
          <div className="row spread evidence-heading">
            <h3>
              <BadgeCheck size={18} /> {labels[step]}
            </h3>
            <a
              className="row export"
              href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(source, null, 2))}%0A`}
              download={`pr-passport-${pull.number}-evidence.json`}
            >
              <Download size={15} />
              {t('Evidence JSON', '证据 JSON')}
            </a>
          </div>
          {step === 'author' && (
            <>
              <p>
                @{pull.author}{' '}
                {t(
                  'opened this pull request on GitHub. Authorship here refers to the PR submitter.',
                  '在 GitHub 上提交了这个 PR。此处贡献者指 PR 的提交人。',
                )}
              </p>
              <div className="row links">
                <External href={`https://github.com/${pull.author}`}>{t('Profile', '个人主页')}</External>
                <External href={prUrl}>#{pull.number}</External>
                {!pull.author.includes('[') && (
                  <a className="link" href={link(`/u/${pull.author}`)}>
                    {t('Explore contributor', '查看贡献者')} →
                  </a>
                )}
              </div>
            </>
          )}
          {step === 'pull' && (
            <>
              <p>
                <b>{pull.title}</b> · {t('Merged', '合并于')} {date(pull.mergedAt, t)}
              </p>
              <div className="row links">
                <External href={prUrl}>
                  {pull.repo} #{pull.number}
                </External>
                <External href={source.request.files}>{t('View changes', '查看变更')}</External>
                <External href={source.request.metadata}>GitHub API</External>
              </div>
            </>
          )}
          {step === 'commit' && (
            <>
              <p>
                {t('The PR patch and the resulting commit match on', 'PR 补丁与合并后的提交匹配，文件为')}{' '}
                <code>{pkg.file}</code>
                {t('.', '。')}
              </p>
              <div className="row links">
                <External href={source.request.commit}>{pull.mergeSha?.slice(0, 8)}</External>
                <External href={source.request.file}>{t('Merged file', '合并文件')}</External>
                <External href={source.request.manifest}>package.json</External>
                <External href={source.release.compare}>
                  {t('Compare with release', '与发布提交对比')}
                </External>
              </div>
            </>
          )}
          {step === 'release' && (
            <>
              <p>
                {release.method === 'exact'
                  ? t('The entire merged file matches the published source.', '合并文件与发布源码完全相同。')
                  : t(
                      'The changed JavaScript statements match after accounting for formatting.',
                      '排除格式差异后，变更的 JavaScript 语句匹配。',
                    )}{' '}
                {t(
                  'The npm archive matches the release source byte for byte for',
                  'npm 发布包中与发布提交逐字节一致的文件为',
                )}{' '}
                <code>{pkg.file}</code>
                {t('.', '。')}
              </p>
              <div className="row links">
                <External href={source.release.metadata}>npm {t('metadata', '元数据')}</External>
                <External href={source.release.file}>{t('Release file', '发布文件')}</External>
                <External href={release.tarball}>.tgz</External>
                <External href={source.release.history}>{t('Publication time', '发布时间')}</External>
                <External href={`https://www.npmjs.com/package/${pkg.name}/v/${release.version}`}>
                  npm
                </External>
              </div>
              <code className="hash">{release.integrity}</code>
            </>
          )}
          {step === 'lock' && dest && source.lock && (
            <>
              <p>
                <b>{dest.repo}</b> {t('locked', '锁定了')}{' '}
                <code>
                  {pkg.name}@{release.version}
                </code>
                {t(' with the same SHA-512 hash as the npm archive.', '，SHA-512 摘要与 npm 压缩包一致。')}
              </p>
              <div className="row links">
                <External href={dest.url}>
                  {dest.path} #L{dest.line}
                </External>
                <External href={source.lock.commit}>
                  {revision(dest)} · {date(dest.committedAt, t)}
                </External>
                <External href={source.lock.raw}>{t('Raw lockfile', '锁文件原文')}</External>
                <External href={source.release.metadata}>{t('npm metadata', 'npm 元数据')}</External>
              </div>
              <details>
                <summary>{t('Compare digests', '核对摘要')}</summary>
                <code className="hash">npm · {release.integrity}</code>
                <code className="hash">
                  {dest.path} · {dest.integrity}
                </code>
              </details>
            </>
          )}
        </div>
      </div>
      <p className="limitation">
        {t(
          'Each route verifies at least one changed file. Lockfiles can include development and transitive dependencies. They do not prove execution or first adoption.',
          '每条路线至少核实了一个变更文件。锁文件可能包含开发依赖和传递依赖，不能证明实际运行或首次采用时间。',
        )}
      </p>
      {list && (
        <Timeline
          details={details}
          current={lockIndex}
          close={() => show(false)}
          pick={(step, i) => {
            select(step, i)
            show(false)
          }}
        />
      )}
    </section>
  )
}

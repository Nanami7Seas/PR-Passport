import { ArrowUpRight, Check, Copy as CopyIcon, FolderGit2, GitBranch, Package, X } from 'lucide-react'
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import type { Coverage } from '../server/locks.ts'
import type { Issue, Stage } from '../server/model.ts'
import type { Preview } from '../server/passport.ts'

import { asset } from './paths.ts'
export const Language = createContext(false)
export type Translate = (en: string, zh: string) => string
export function retryTime(iso: string, t: Translate) {
  return new Date(iso).toLocaleString(t('en-US', 'zh-CN'), { dateStyle: 'medium', timeStyle: 'long' })
}
export function useText(): Translate {
  const zh = useContext(Language)
  return (a, b) => (zh ? b : a)
}
export function date(iso: string | undefined, t: Translate) {
  return iso
    ? new Date(iso).toLocaleDateString(t('en-US', 'zh-CN'), {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        timeZone: 'UTC',
      })
    : '—'
}
export { revision } from '../server/passport.ts'
export function initials(name: string) {
  const parts = name.split(/[-_.]/)
  return (parts[0].slice(0, 1) + (parts[1]?.slice(0, 1) || parts[0].slice(1, 2))).toUpperCase()
}
export interface Explorer {
  version?: string
  coverage: Coverage
  examples: Preview[]
  repository?: string
}
export function stageText(stage: Stage, t: Translate) {
  return {
    profile: t('Finding the GitHub profile', '查询 GitHub 个人资料'),
    search: t('Finding merged pull requests', '查找已合并的 PR'),
    pull: t('Checking the merge commit', '核对合并提交'),
    package: t('Locating the npm package', '定位 npm 包'),
    release: t('Checking release history', '核对发布历史'),
    artifact: t('Comparing published files', '比对发布包文件'),
    locks: t('Matching lockfile hashes', '匹配锁文件哈希'),
  }[stage]
}
export function issueText(issue: Issue, t: Translate) {
  return {
    limited: t(
      'The scan reached its sample limit. Some files or releases remain unchecked.',
      '已达到本次抽样上限，部分文件或版本尚未核验。',
    ),
    'no-source': t(
      'No eligible source patch was found in the files inspected.',
      '已检查的文件中没有可核验的源码补丁。',
    ),
    unmerged: t('The pull request has not been merged.', '这个 PR 尚未合并。'),
    'no-package': t(
      'No public npm package was identified for the changed source.',
      '未能为改动的源文件匹配公开 npm 包。',
    ),
    'no-release': t('No matching npm release was found after the merge.', '未查到合并后发布的匹配版本。'),
    'no-head': t(
      'A merge or release commit is missing from the published metadata.',
      '元数据缺少合并或发布提交。',
    ),
    'no-repository': t(
      'The npm release does not identify its source repository.',
      'npm 发布记录未注明对应的源码仓库。',
    ),
    'unsupported-archive': t(
      'The archive uses links or a format this scanner cannot verify.',
      '发布包使用了链接或当前无法核验的归档格式。',
    ),
    unrelated: t('The repository or commit history did not match.', '仓库或提交历史不匹配。'),
    reverted: t(
      'An inspected file reverted to earlier code. That match was excluded.',
      '有文件回退到了较早的代码，已排除该匹配。',
    ),
    mismatch: t('Some changes could not be matched to published source.', '部分改动与发布的源码无法对应。'),
    unpacked: t(
      'The source file was missing from a published archive. Bundled output can cause this.',
      '发布包中未找到对应的源文件，可能经过了打包转换。',
    ),
    'not-found': t(
      'A public GitHub or npm record was not found or is no longer accessible.',
      '找不到公开的 GitHub 或 npm 记录，或记录已无法访问。',
    ),
    'rate-limit': t(
      'The request limit was reached. Please try again after the quota resets.',
      '已达到请求上限，请在额度重置后重试。',
    ),
    network: t(
      'A data source could not be reached. Check the connection and try again.',
      '无法连接数据源，请检查网络后重试。',
    ),
    timeout: t(
      'The scan ran out of time. You can retry or trace a single PR.',
      '分析超时，可重试或单独查一个 PR。',
    ),
    invalid: t('A source returned incomplete or inconsistent evidence.', '数据源返回的证据不完整或不一致。'),
    'too-large': t('A response exceeded the analysis size limit.', '数据超出了单次分析的大小上限。'),
    unavailable: t(
      'The service could not finish this request. Try again shortly.',
      '暂时无法完成请求，请稍后重试。',
    ),
  }[issue]
}

export function Modal({
  title,
  close,
  children,
  wide = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  wide?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const id = useId()
  const t = useText()
  useLayoutEffect(() => {
    const node = dialog.current
    const previous = document.activeElement
    node?.showModal()
    return () => {
      node?.close()
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={dialog}
      className={wide ? 'wide' : ''}
      aria-labelledby={id}
      onCancel={close}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section className="modal-body">
        <header className="row spread">
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon" onClick={close} aria-label={t('Close', '关闭')}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  )
}
export function External({
  href,
  children,
  className = '',
}: {
  href: string
  children: ReactNode
  className?: string
}) {
  return (
    <a href={href} className={`external ${className}`} target="_blank" rel="noopener noreferrer">
      {children} <ArrowUpRight size={15} />
    </a>
  )
}
export function Mark({ name }: { name: string }) {
  if (name === 'github') return <GitBranch className="mark" aria-hidden="true" />
  if (name === 'npm') return <Package className="mark" aria-hidden="true" />
  const icon: Record<string, string> = {
    'vitejs/vite': 'vite',
    'vuejs/core': 'vue',
    'vercel/next.js': 'next',
  }
  return Object.hasOwn(icon, name) ? (
    <img src={asset(`/marks/${icon[name]}.svg`)} className={`mark ${icon[name]}`} alt="" />
  ) : (
    <FolderGit2 size={21} />
  )
}
export function Avatar({ name }: { name: string }) {
  let sum = 37
  for (const char of name) sum = (31 * sum + char.charCodeAt(0)) >>> 0
  return (
    <span className="avatar" style={{ '--hue': String(sum % 360) } as React.CSSProperties}>
      {initials(name)}
    </span>
  )
}
export function Copy({ value, children }: { value: string; children: ReactNode }) {
  const t = useText()
  const [status, set] = useState<'idle' | 'done' | 'manual'>('idle')
  useEffect(() => {
    if (status === 'done') {
      const timer = setTimeout(() => set('idle'), 2200)
      return () => clearTimeout(timer)
    }
  }, [status])
  return (
    <>
      <button
        className="secondary"
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            set('done')
          } catch {
            set('manual')
          }
        }}
      >
        {status === 'done' ? (
          <>
            <Check />
            {t('Copied', '已复制')}
          </>
        ) : (
          <>
            <CopyIcon />
            {children}
          </>
        )}
      </button>
      {status === 'manual' && (
        <textarea
          rows={value.includes('\n') ? 7 : 2}
          className="manual"
          aria-label={t('Copy manually', '手动复制')}
          onFocus={(e) => e.target.select()}
          value={value}
          readOnly
        />
      )}
    </>
  )
}

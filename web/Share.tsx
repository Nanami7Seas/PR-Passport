import { Download, ExternalLink } from 'lucide-react'
import { useEffect, useState } from 'react'
import template from '../docs/profile-card.yml?raw'
import { type Focus, focusQuery, type Passport } from '../server/passport.ts'
import { buildRef, link, pages, repository } from './paths.ts'
import { Copy, External, Modal, useText } from './ui.tsx'
import './share.css'

function Weekly({ url }: { url: string }) {
  const t = useText()
  // Only substitute trusted build inputs and the encoded, canonical route.
  const ready = repository && buildRef && /^https:\/\/[\w-]+\.github\.io\/[\w./-]*#\/[\w./?%&=+-]+$/.test(url)
  const workflow =
    ready &&
    template
      .replace('PASSPORT_REPOSITORY', repository.slice('https://github.com/'.length))
      .replace('PASSPORT_REVISION', buildRef)
      .replace('PASSPORT_URL', url)
  return (
    <details>
      <summary className="link">
        {t('Update weekly with GitHub Actions', '通过 GitHub Actions 每周更新')}
      </summary>
      <p className="muted">
        {workflow
          ? t(
              'Review the workflow before saving it in your public profile repository as .github/workflows/pr-passport.yml. It updates pr-passport.svg only when this route still verifies.',
              '审阅工作流后，将它保存到公开个人仓库的 .github/workflows/pr-passport.yml。只在选定路线仍可核实时更新 pr-passport.svg。',
            )
          : t(
              'This template needs a public Pages URL, repository and commit. Replace the three placeholders as described in docs/profile-card.md.',
              '此模板需要公开 Pages 网址、仓库和提交编号。请按照 docs/profile-card.md 替换三处占位内容。',
            )}{' '}
        {repository && (
          <External href={`${repository}/blob/${buildRef || 'main'}/docs/profile-card.md`}>
            {t('Setup guide', '设置指南')}
          </External>
        )}
      </p>
      <div className="row share-actions">
        <Copy value={workflow || template}>
          {workflow ? t('Copy workflow', '复制工作流') : t('Copy template', '复制模板')}
        </Copy>
        <a
          href={`data:text/yaml;charset=utf-8,${encodeURIComponent(workflow || template)}`}
          download={workflow ? 'pr-passport.yml' : 'pr-passport.template.yml'}
          className="link"
        >
          {workflow ? t('Download workflow', '下载工作流') : t('Download template', '下载模板')}
        </a>
      </div>
    </details>
  )
}

export function Share({ report, focus, close }: { report: Passport; focus: Focus; close: () => void }) {
  const t = useText()
  const [embed, show] = useState(false)
  const canonical = document.querySelector<HTMLLinkElement>('link[rel=canonical]')?.href
  const base =
    canonical && !canonical.startsWith('http://localhost:') ? new URL(canonical).origin : location.origin
  const params = focusQuery(report, focus)
  const query = params ? `?${params}` : ''
  const versioned = `?${new URLSearchParams({ v: `${Date.parse(report.checkedAt)}-${Date.parse(report.coverage.updatedAt)}` })}${params ? `&${params}` : ''}`
  const url = base + link(report.path + query)
  const png = `/image${report.path}.png${versioned}`
  const card = `/card${report.path}.svg`
  const markdown = `[![PR Passport for @${report.author}](${pages ? './pr-passport.svg' : base + card + query})](${url})`
  const [failed, setFailed] = useState(false)
  const [image, setImage] = useState<string>()
  useEffect(() => {
    if (!pages) return
    const abort = new AbortController()
    let blob: string | undefined
    import('./share-image.ts')
      .then(({ shareImage }) => shareImage(report, params, embed, abort.signal))
      .then((file) => {
        if (abort.signal.aborted) return
        blob = URL.createObjectURL(file)
        setImage(blob)
      })
      .catch(() => {
        if (!abort.signal.aborted) setFailed(true)
      })
    return () => {
      abort.abort()
      if (blob) URL.revokeObjectURL(blob)
    }
  }, [report, params, embed])
  const preview = pages ? image : embed ? card + versioned : png
  function tab(next: boolean) {
    if (next === embed) return
    show(next)
    setImage(undefined)
    setFailed(false)
  }
  return (
    <Modal wide title={t('Share your passport', '分享贡献护照')} close={close}>
      <div className="tabs row">
        <button type="button" aria-pressed={!embed} onClick={() => tab(false)}>
          {t('Social image', '社交图片')}
        </button>
        <button type="button" aria-pressed={embed} onClick={() => tab(true)}>
          GitHub README
        </button>
      </div>
      <div className="preview" style={{ aspectRatio: embed ? '800 / 270' : '1200 / 630' }}>
        {preview && !failed && (
          <img
            key={preview}
            alt={t('Personalized contribution card', '个人贡献分享卡片')}
            src={preview}
            onError={() => setFailed(true)}
          />
        )}
        {!preview && !failed && <p role="status">{t('Preparing your image…', '正在生成图片…')}</p>}
        {failed && (
          <p role="alert">{t('Could not load image. Reopen to retry.', '图片加载失败，请重新打开重试。')}</p>
        )}
      </div>
      {embed && (
        <textarea
          readOnly
          aria-label="Markdown"
          onFocus={(e) => e.target.select()}
          value={markdown}
          rows={4}
        />
      )}
      <div className="row share-actions">
        {!failed && (pages || !embed) && (
          <a
            className="primary"
            download={embed ? 'pr-passport.svg' : 'PR-Passport.png'}
            href={pages ? preview : `${png}&download`}
          >
            <Download />
            {embed ? t('Download SVG', '下载 SVG') : t('Download PNG', '下载 PNG')}
          </a>
        )}
        {embed && <Copy value={markdown}>{t('Copy Markdown', '复制 Markdown')}</Copy>}
        <Copy value={url}>{t('Copy link', '复制链接')}</Copy>
        {embed && !pages && (
          <a href={card + versioned} className="link row" target="_blank" rel="noreferrer">
            SVG <ExternalLink size={14} />
          </a>
        )}
      </div>
      {pages && embed && (
        <p>
          {t(
            'Save pr-passport.svg next to README.md, then paste the Markdown into your README.',
            '将 pr-passport.svg 放在 README.md 同一目录，再把 Markdown 粘贴到 README 中。',
          )}
        </p>
      )}
      <p className="muted">
        {['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname)
          ? pages
            ? t(
                'Local preview. Open the public site to copy a link others can visit.',
                '本地预览。请在公开站点复制可供他人访问的链接。',
              )
            : t(
                'Local preview. Host PR Passport publicly to share links or embed the live card on GitHub.',
                '本地预览。公开部署后，其他人才能访问链接和 GitHub 动态卡片。',
              )
          : t(
              'Public results can change as evidence and the index are refreshed.',
              '公开结果会随证据和索引更新。',
            )}
      </p>
      {pages && embed && report.routes[focus.routeIndex]?.locks[focus.lockIndex] && <Weekly url={url} />}
    </Modal>
  )
}

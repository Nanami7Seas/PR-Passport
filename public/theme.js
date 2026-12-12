try {
  const html = document.documentElement
  html.dataset.theme = localStorage.getItem('pr-theme') === 'light' ? 'light' : 'dark'
  html.lang = localStorage.getItem('pr-lang') === 'zh' ? 'zh-CN' : 'en'
} catch {}

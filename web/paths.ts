// Hash links survive a direct visit on a static host with no rewrite rules.
export const pages = import.meta.env.MODE === 'pages'
export const repository: string = import.meta.env.REPOSITORY
export const buildRef: string = import.meta.env.BUILD_REF

export function asset(path: string) {
  return import.meta.env.BASE_URL + path.replace(/^\//, '')
}

export function link(path: string) {
  if (!pages) return path
  if (path === '/') return asset('/')
  const route = new URL(path, location.origin)
  if (route.hash) route.searchParams.set('step', route.hash.slice(1))
  return `${asset('/')}#${route.pathname}${route.search}`
}

export function current() {
  if (!pages) return new URL(location.href)
  const url = new URL(location.origin)
  const route = location.hash.slice(1)
  if (!route.startsWith('/')) return url
  const at = route.indexOf('?')
  url.pathname = at < 0 ? route : route.slice(0, at)
  if (at >= 0) url.search = route.slice(at)
  url.hash = url.searchParams.get('step') ?? ''
  url.searchParams.delete('step')
  return url
}

export function replace(path: string) {
  history.replaceState(null, '', link(path))
}

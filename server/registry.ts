export function isPackageName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= 214 &&
    /^(?:@[a-z\d][a-z\d._-]*\/)?[a-z\d][a-z\d._-]*$/i.test(value)
  )
}

export function exactVersion(version: string): boolean {
  if (version.length > 128) return false
  const v =
    /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-([\da-z-]+(?:\.[\da-z-]+)*))?(?:\+[\da-z-]+(?:\.[\da-z-]+)*)?$/i.exec(
      version,
    )
  return v !== null && !v[1]?.split('.').some((segment) => /^0\d+$/.test(segment))
}

export function tarballUrl(name: string, version: string) {
  const base = name.slice(name.lastIndexOf('/') + 1)
  return `https://registry.npmjs.org/${name}/-/${base}-${version}.tgz`
}

export function isDigest(value: unknown): value is string {
  // SHA-512 has 512 bits. Only the top two bits of the last base64 digit
  // may be set, so every digest has exactly one canonical representation.
  return typeof value === 'string' && /^sha512-[a-zA-Z\d+/]{85}[AQgw]==$/.test(value)
}

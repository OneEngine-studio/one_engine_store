// Which Platform API addresses an installation may use. No electron imports, so build scripts can share it.
// A trailing dot ("localhost.") still resolves to the loopback, so strip it before matching.
// Octal/hex spellings of 127.0.0.1 (0177.0.0.1, 0x7f000001) resolve to the loopback too.
const isLocalHost = (host) =>
  /^(localhost|127\.\d+\.\d+\.\d+|0*(127|177)\.\d+\.\d+\.\d+|0x7f[0-9a-f]+|\[?::1\]?|0\.0\.0\.0)$/i.test(String(host).replace(/\.$/, ''));

/** Returns an origin (plus optional path) for an acceptable address, or '' when it is not acceptable. */
function cleanUrl(value, { allowLocal = false, allowInsecureHttp = false } = {}) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim());
    if (url.username || url.password) return '';
    const local = isLocalHost(url.hostname);
    if (local && !allowLocal) return '';
    const httpAllowed = local || allowInsecureHttp;
    if (url.protocol !== 'https:' && !(httpAllowed && url.protocol === 'http:')) return '';
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

module.exports = { cleanUrl, isLocalHost };

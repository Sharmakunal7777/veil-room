// Hosted mode expects a single trusted TLS proxy that replaces forwarding headers.
export function hosting(env) {
  const origin = env.PUBLIC_ORIGIN;
  if (!origin) return { host: '127.0.0.1', cookie: '', hosted: false };
  const url = new URL(origin);
  if (url.protocol !== 'https:' || url.origin !== origin || !env.PORT)
    throw new Error('Set PUBLIC_ORIGIN to an HTTPS origin without a trailing slash and supply PORT.');
  return { host: env.IP || env.HOST || '127.0.0.1', cookie: '; Secure', hosted: true, origin, authority: url.host };
}

export function allowed(config, req, requireOrigin) {
  const { host, origin } = req.headers;
  if (config.hosted) {
    if (host !== config.authority || req.headers['x-forwarded-proto'] !== 'https') return false;
    return origin === config.origin || (!requireOrigin && origin === undefined);
  }
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) &&
    (origin === 'http://' + host || (origin === undefined && !requireOrigin));
}

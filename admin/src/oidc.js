// The public site is built by this repository's own workflow. GitHub signs a short-lived pass for each run,
// so the export needs no shared password, and nobody else can drain the free data allowance through it.
const REPOSITORY_ID = '1511928887', AUDIENCE = 'kisan-store-news', GITHUB = 'https://token.actions.githubusercontent.com';
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const part = (s) => JSON.parse(new TextDecoder().decode(bytes(s)));
let keys = { at: 0, list: [] };

// The run must come from this repository's main branch and, for the AI desk, from its own workflow file.
export async function isOurWorkflow(req, env, file) {
  const token = (req.headers.get('authorization') || '').match(/^Bearer ([\w-]{10,2000}\.[\w-]{10,6000}\.[\w-]{100,1000})$/)?.[1];
  if (!token) return false;
  try {
    const issuer = env.OIDC_ISSUER || GITHUB, [h, p, s] = token.split('.'), head = part(h), c = part(p), now = Date.now() / 1000;
    if (head.alg !== 'RS256' || c.iss !== issuer || c.aud !== AUDIENCE || !(c.exp > now) || !(c.nbf <= now + 60) || c.repository_id !== REPOSITORY_ID || c.ref !== 'refs/heads/main') return false;
    if (file && !String(c.job_workflow_ref || c.workflow_ref).toLowerCase().endsWith(`/the-kisan-store-news/.github/workflows/${file}@refs/heads/main`)) return false;
    if (Date.now() - keys.at > 600_000 || !keys.list.some((k) => k.kid === head.kid)) {
      if (Date.now() - keys.at < 5000) return false;      // unknown key numbers cannot make us fetch in a loop
      const r = await fetch(`${issuer}/.well-known/jwks`, { signal: AbortSignal.timeout(5000) }); keys = { at: Date.now(), list: r.ok ? (await r.json()).keys : [] };
    }
    const jwk = keys.list.find((k) => k.kid === head.kid && k.kty === 'RSA'); if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(s), new TextEncoder().encode(`${h}.${p}`));
  } catch { return false; }
}

// The AI desk's side of the backend. Only our own GitHub workflow can reach it (see oidc.js), and it can do only what is listed here.
// The models run on Cloudflare Workers AI inside the free daily allowance. On the free plan Cloudflare stops at the limit and never bills.
const MODELS = {
  write: '@cf/google/gemma-4-26b-a4b-it',   // writes, and looks at pictures
  check: '@cf/openai/gpt-oss-120b',         // a different model checks the writing
  picture: '@cf/black-forest-labs/flux-2-klein-4b',
};
export const CALLS_A_DAY = 200;
const str = (v, max) => (typeof v === 'string' && v.length > 0 && v.length <= max ? v : null);

// Models answer in a few different shapes. This returns plain text from any of them.
export function answer(r) {
  if (typeof r === 'string') return r;
  const c = r?.choices?.[0]?.message?.content ?? r?.response ?? r?.output_text;
  if (typeof c === 'string') return c;
  if (c && typeof c === 'object') return JSON.stringify(c);
  if (Array.isArray(r?.output)) return r.output.filter((o) => o.type === 'message').flatMap((o) => o.content || []).map((x) => x.text || '').join('');
  return '';
}

export async function think(env, b) {
  const system = str(b.system, 12_000), user = str(b.user, 60_000), max = Math.min(Math.max(Number(b.max) || 1500, 50), 7000);
  if (!['write', 'check'].includes(b.as) || !system || !user) return null;
  let content = user;
  if (b.image !== undefined) { if (!str(b.image, 1_500_000) || !/^[A-Za-z0-9+/=]+$/.test(b.image)) return null; content = [{ type: 'text', text: user }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b.image } }]; }
  const input = { messages: [{ role: 'system', content: system }, { role: 'user', content }], max_completion_tokens: max, temperature: b.as === 'write' ? 0.4 : 0.1 };
  if (b.as === 'write') input.chat_template_kwargs = { enable_thinking: false }; else input.reasoning_effort = 'low';
  if (b.json) input.response_format = { type: 'json_object' };
  const r = await env.AI.run(MODELS[b.as], input);
  return { text: answer(r), usage: r?.usage || null, stop: r?.choices?.[0]?.finish_reason || null };
}

export async function paint(env, b) {
  const prompt = str(b.prompt, 2000); if (!prompt) return null;
  const f = new FormData(); f.append('prompt', prompt); f.append('width', '1360'); f.append('height', '768');   // just under one megapixel, which is the cheapest size
  const made = new Response(f);
  const r = await env.AI.run(MODELS.picture, { multipart: { body: made.body, contentType: made.headers.get('content-type') } });
  return { image: r?.image || null };
}

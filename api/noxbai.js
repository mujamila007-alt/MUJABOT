const BASE_URL = 'https://api.noxbai.xyz/v1';

function send(res, status, payload) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.end(JSON.stringify(payload));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method tidak didukung.' });
  const { action, apiKey, model, messages, temperature, max_tokens } = req.body || {};
  const key = String(apiKey || '').trim();
  if (!key) return send(res, 400, { error: 'Noxbai API Key belum diisi.' });

  const endpoint = action === 'models' ? '/models' : action === 'chat' ? '/chat/completions' : null;
  if (!endpoint) return send(res, 400, { error: 'Action Noxbai tidak dikenal.' });

  try {
    const response = await fetch(BASE_URL + endpoint, {
      method: 'GET' === (action === 'models' ? 'GET' : 'POST') ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      ...(action === 'models' ? {} : { body: JSON.stringify({ model, messages, temperature: temperature ?? 0.5, max_tokens: max_tokens ?? 1400, stream: false }) }),
      signal: AbortSignal.timeout(55000),
      cache: 'no-store',
    });
    const raw = await response.text();
    let data;
    try { data = raw ? JSON.parse(raw) : {}; } catch { data = { message: raw.slice(0, 500) }; }
    if (!response.ok) {
      const detail = data?.error?.message || data?.message || data?.error || 'Noxbai API menolak permintaan.';
      return send(res, response.status, { error: String(detail).slice(0, 700) });
    }
    return send(res, 200, data);
  } catch (error) {
    const timeout = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    return send(res, timeout ? 504 : 502, { error: timeout ? 'Noxbai terlalu lama merespons. Coba lagi.' : 'Tidak dapat terhubung ke Noxbai API.' });
  }
}

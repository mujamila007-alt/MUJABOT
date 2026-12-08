export const MAX_INPUT_CHARS = 1_500_000;

export function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 5 * 1024 * 1024) throw new Error('Ukuran permintaan terlalu besar. Coba gunakan gambar yang lebih kecil.');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

export function parseImageDataUrl(value) {
  if (!value || typeof value !== 'string') return null;
  const match = value.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) throw new Error('Gambar referensi harus berupa PNG, JPG, atau WEBP.');
  if (value.length > MAX_INPUT_CHARS) throw new Error('Gambar referensi terlalu besar setelah kompresi. Coba unggah gambar lain.');
  return { mimeType: match[1].toLowerCase(), base64: match[2], dataUrl: value };
}

export async function outputUrlToDataUrl(url) {
  const parsed = new URL(url);
  const allowed = ['fal.media', 'fal.ai', 'replicate.delivery', 'replicate.com'];
  if (!allowed.some((host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`))) {
    throw new Error('Provider mengembalikan alamat gambar yang tidak dikenal.');
  }
  const response = await fetch(parsed.toString());
  if (!response.ok) throw new Error('Gambar hasil AI tidak dapat diunduh dari penyedia.');
  const mimeType = response.headers.get('content-type')?.split(';')[0] || 'image/jpeg';
  if (!mimeType.startsWith('image/')) throw new Error('Hasil dari penyedia bukan file gambar.');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > 3 * 1024 * 1024) throw new Error('File hasil terlalu besar untuk dikirim. Coba pilih resolusi lebih rendah.');
  return `data:${mimeType};base64,${buffer.toString('base64')}`;
}

export function safeErrorMessage(payload, fallback) {
  return payload?.detail || payload?.error?.message || payload?.error || payload?.message || fallback;
}

export function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const requestHost = String(req.headers.host || '').split(',')[0].trim();
    return originHost === requestHost;
  } catch {
    return false;
  }
}

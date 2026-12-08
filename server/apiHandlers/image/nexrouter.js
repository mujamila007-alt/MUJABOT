import {
  isSameOrigin,
  parseImageDataUrl,
  readJson,
  sendJson,
} from '../../imageShared.js';

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 10;
const rateBuckets = new Map();

function checkRateLimit(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  const ip = forwarded || 'unknown';
  const now = Date.now();
  const current = rateBuckets.get(ip);
  if (!current || now - current.startedAt >= RATE_WINDOW_MS) {
    rateBuckets.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  if (current.count >= RATE_LIMIT) return false;
  current.count += 1;
  return true;
}

function safeModelId(value) {
  return typeof value === 'string'
    && value.length > 0
    && value.length <= 180
    && /^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/.test(value);
}

function providerError(status, payload) {
  const detail = payload?.error?.message || payload?.error || payload?.message || payload?.detail;
  if (status === 401) return 'API Key NexRouter ditolak. Periksa NEXROUTER_API_KEY di Vercel.';
  if (status === 402) return 'Saldo/kredit NexRouter tidak mencukupi. Periksa saldo dan batas penggunaan akun.';
  if (status === 403) return 'Token NexRouter tidak memiliki izin untuk model yang dipilih.';
  if (status === 404) return 'Model tidak ditemukan atau bukan model gambar. Periksa ID model pada katalog NexRouter.';
  if (status === 413) return 'Gambar referensi terlalu besar untuk NexRouter.';
  if (status === 429) return 'Batas permintaan NexRouter tercapai. Tunggu sebentar lalu coba lagi.';
  return typeof detail === 'string' ? detail.slice(0, 450) : `NexRouter gagal memproses permintaan (HTTP ${status || 'tidak diketahui'}).`;
}

function imageDataUrlFromResponse(payload) {
  const item = payload?.data?.[0];
  if (!item) return null;
  if (typeof item.b64_json === 'string' && item.b64_json.length) {
    const mime = typeof item.mime_type === 'string' && item.mime_type.startsWith('image/')
      ? item.mime_type
      : 'image/png';
    return `data:${mime};base64,${item.b64_json}`;
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method tidak didukung.' });
  if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Permintaan lintas situs ditolak.' });
  if (!checkRateLimit(req)) return sendJson(res, 429, { error: 'Batas sementara tercapai: maksimal 10 permintaan NexRouter per menit dari satu alamat.' });

  const key = process.env.NEXROUTER_API_KEY;
  if (!key) return sendJson(res, 503, { error: 'NEXROUTER_API_KEY belum dipasang di Vercel → Project Settings → Environment Variables.' });

  try {
    const body = await readJson(req);
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const model = typeof body.model === 'string' ? body.model.trim() : '';
    if (!prompt) return sendJson(res, 400, { error: 'Tuliskan prompt gambar terlebih dahulu.' });
    if (prompt.length > 12_000) return sendJson(res, 400, { error: 'Prompt terlalu panjang (maksimal 12.000 karakter).' });
    if (!safeModelId(model)) return sendJson(res, 400, { error: 'Masukkan ID model gambar NexRouter yang valid dari katalog akunmu.' });

    const image = parseImageDataUrl(body.imageDataUrl);
    const endpoint = image
      ? 'https://api.nexrouter.ai/v1/images/edits'
      : 'https://api.nexrouter.ai/v1/images/generations';

    let requestBody;
    let contentType;
    if (image) {
      // OpenAI-compatible image edit endpoint accepts multipart/form-data.
      requestBody = new FormData();
      requestBody.append('model', model);
      requestBody.append('prompt', prompt);
      requestBody.append('response_format', 'b64_json');
      const bytes = Buffer.from(image.base64, 'base64');
      const extension = image.mimeType === 'image/jpeg' ? 'jpg' : image.mimeType === 'image/webp' ? 'webp' : 'png';
      requestBody.append('image', new Blob([bytes], { type: image.mimeType }), `mujabot-reference.${extension}`);
    } else {
      requestBody = JSON.stringify({
        model,
        prompt,
        n: 1,
        size: '1024x1024',
        response_format: 'b64_json',
      });
      contentType = 'application/json';
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        ...(contentType ? { 'Content-Type': contentType } : {}),
      },
      body: requestBody,
      signal: AbortSignal.timeout(55_000),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) return sendJson(res, response.status >= 400 && response.status < 600 ? response.status : 502, {
      error: providerError(response.status, payload),
    });

    const imageDataUrl = imageDataUrlFromResponse(payload);
    if (!imageDataUrl) {
      return sendJson(res, 502, {
        error: 'NexRouter merespons tanpa b64_json. Pastikan model yang dipilih mendukung endpoint Images dan response_format b64_json.',
      });
    }

    const base64 = imageDataUrl.split(',')[1] || '';
    if (Buffer.byteLength(base64, 'base64') > 3 * 1024 * 1024) {
      return sendJson(res, 413, { error: 'Gambar hasil lebih dari 3 MB. Coba gunakan model atau resolusi yang lebih kecil.' });
    }

    return sendJson(res, 200, { provider: 'nexrouter', model, imageDataUrl });
  } catch (error) {
    const message = error?.name === 'TimeoutError'
      ? 'NexRouter membutuhkan waktu terlalu lama. Coba lagi atau pilih model yang lebih cepat.'
      : error?.message || 'Gagal menghubungi NexRouter.';
    return sendJson(res, 502, { error: message });
  }
}

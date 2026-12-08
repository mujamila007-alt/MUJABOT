import { isSameOrigin, parseImageDataUrl, readJson, sendJson } from '../../server/imageShared.js';

export const config = { maxDuration: 240 };

const BASE_URL = 'https://nexabot.id';
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 10;
const buckets = new Map();

function allowRequest(req) {
  const ip = String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const current = buckets.get(ip);
  if (!current || now - current.startedAt >= RATE_WINDOW_MS) {
    buckets.set(ip, { startedAt: now, count: 1 });
    return true;
  }
  if (current.count >= RATE_LIMIT) return false;
  current.count += 1;
  return true;
}

function providerError(status, payload) {
  const detail = payload?.error || payload?.message || payload?.detail;
  if (status === 401) return 'API Key Nexabot ditolak. Periksa NEXA_API_KEY di Vercel.';
  if (status === 402) return 'Kredit Nexabot tidak mencukupi. Periksa saldo API Nexabot.';
  if (status === 403) return 'API Key Nexabot tidak memiliki izin untuk endpoint gambar.';
  if (status === 429) return 'Batas permintaan Nexabot tercapai. Tunggu sebentar sebelum mencoba lagi.';
  if (status === 502) return typeof detail === 'string' ? detail.slice(0, 450) : 'Generasi Nexabot gagal (HTTP 502). Kemungkinan prompt ditolak filter keamanan, engine sibuk, atau proses upstream timeout; dokumentasi menyatakan kredit dikembalikan jika generasi gagal.';
  if (status === 503) return 'Image engine Nano Banana Nexabot sedang tidak tersedia (HTTP 503). Dokumentasi Nexabot menyatakan tidak ada kredit yang dipotong. Coba lagi beberapa saat atau pilih Omni Flash 1.2 · Image.';
  return typeof detail === 'string' ? detail.slice(0, 450) : `Nexabot merespons HTTP ${status}.`;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method tidak didukung.' });
  if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Permintaan lintas situs ditolak.' });
  if (!allowRequest(req)) return sendJson(res, 429, { error: 'Batas MUJABOT: maksimal 10 permintaan gambar Nexabot per menit.' });

  const apiKey = process.env.NEXA_API_KEY;
  if (!apiKey) return sendJson(res, 503, { error: 'NEXA_API_KEY belum dipasang di Vercel → Settings → Environment Variables.' });

  try {
    const body = await readJson(req);
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const aspect = typeof body.aspect === 'string' ? body.aspect : 'auto';
    const allowedAspects = new Set(['auto', '1:1', '16:9', '9:16', '4:5', '5:4', '3:2', '2:3']);
    if (!prompt) return sendJson(res, 400, { error: 'Tuliskan prompt gambar terlebih dahulu.' });
    if (prompt.length > 4000) return sendJson(res, 400, { error: 'Prompt Nexabot maksimal 4.000 karakter.' });
    if (!allowedAspects.has(aspect)) return sendJson(res, 400, { error: 'Rasio gambar tidak valid.' });

    const image = parseImageDataUrl(body.imageDataUrl);
    const requestBody = {
      prompt,
      aspect,
      ...(image ? { images: [image.dataUrl] } : {}),
    };

    // Nano Banana Pro 2.1 is synchronous (~30–60s). Nexabot documents HTTP 503
    // as a no-charge temporary engine outage, so retry only 503 responses.
    // Do not retry timeouts or 502 safety/generation failures to avoid duplicate work.
    let response;
    let payload = {};
    const retryDelays = [0, 1800, 4200];
    for (let attempt = 0; attempt < retryDelays.length; attempt += 1) {
      if (retryDelays[attempt]) await new Promise((resolve) => setTimeout(resolve, retryDelays[attempt]));
      response = await fetch(`${BASE_URL}/api/v1/image`, {
        method: 'POST',
        headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(70_000),
      });
      payload = await response.json().catch(() => ({}));
      if (response.status !== 503 || attempt === retryDelays.length - 1) break;
    }
    if (!response.ok || payload?.ok === false) {
      return sendJson(res, response.status || 502, {
        error: providerError(response.status, payload),
        refunded: Boolean(payload?.refunded),
        noCharge: response.status === 503,
        upstreamStatus: response.status || 502,
        retryable: response.status === 503 || response.status === 429,
      });
    }

    const imageUrl = payload?.image?.url;
    if (typeof imageUrl !== 'string' || !/^https:\/\//i.test(imageUrl)) {
      return sendJson(res, 502, { error: 'Nexabot tidak mengembalikan URL gambar HTTPS yang valid.' });
    }

    return sendJson(res, 200, {
      ok: true,
      provider: 'nexabot',
      model: payload.model || 'nano_banana_pro_2_1',
      modelLabel: payload.model_label || 'Nano Banana Pro 2.1',
      imageUrl,
      width: payload.image?.width ?? null,
      height: payload.image?.height ?? null,
      aspect: payload.aspect || aspect,
      creditCost: payload.credit_cost ?? null,
      balance: payload.balance ?? null,
    });
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || error?.name === 'AbortError';
    return sendJson(res, timedOut ? 504 : 502, {
      error: timedOut
        ? 'Nexabot belum menyelesaikan gambar dalam batas waktu server. Coba lagi; periksa riwayat/kredit sebelum mengirim ulang.'
        : error?.message || 'Gagal menghubungi Nexabot.',
    });
  }
}

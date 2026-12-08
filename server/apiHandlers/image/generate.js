import { isSameOrigin, parseImageDataUrl, readJson, safeErrorMessage, sendJson } from '../../imageShared.js';

const rateBuckets = new Map();
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 30;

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

const ALLOWED_REPLICATE_MODELS = new Set([
  'black-forest-labs/flux-schnell',
  'black-forest-labs/flux-kontext-pro',
]);

function validatePrompt(prompt) {
  if (typeof prompt !== 'string' || !prompt.trim()) throw new Error('Tuliskan prompt gambar terlebih dahulu.');
  if (prompt.length > 12000) throw new Error('Prompt terlalu panjang (maksimal 12.000 karakter).');
  return prompt.trim();
}

async function submitFal({ prompt, image }) {
  const key = process.env.FAL_KEY;
  if (!key) throw new Error('FAL_KEY belum dipasang di Vercel. Buka Project Settings → Environment Variables.');
  const endpoint = image
    ? 'blackforestlabs/flux-3/klein/edit-image'
    : 'blackforestlabs/flux-3/klein/text-to-image';
  const input = {
    prompt,
    output_format: 'jpeg',
    num_images: 1,
  };
  if (image) {
    input.image_urls = [image.dataUrl];
    // Leave image_size unset so FLUX.3 Klein preserves the reference aspect ratio.
  } else {
    input.image_size = { width: 1024, height: 1024 };
  }

  const response = await fetch(`https://queue.fal.run/${endpoint}`, {
    method: 'POST',
    headers: {
      Authorization: `Key ${key}`,
      'Content-Type': 'application/json',
      'X-Fal-Store-IO': '0',
    },
    body: JSON.stringify(input),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(safeErrorMessage(payload, `fal.ai menolak permintaan (HTTP ${response.status}).`));
  if (!payload.request_id) throw new Error('fal.ai tidak mengembalikan ID antrean.');
  return { jobId: payload.request_id, provider: 'fal', model: 'blackforestlabs/flux-3/klein', status: 'queued' };
}

async function submitReplicate({ prompt, image, model }) {
  const key = process.env.REPLICATE_API_TOKEN;
  if (!key) throw new Error('REPLICATE_API_TOKEN belum dipasang di Vercel. Buka Project Settings → Environment Variables.');
  if (!ALLOWED_REPLICATE_MODELS.has(model)) throw new Error('Model Replicate belum didukung oleh konfigurasi MUJABOT.');
  if (model === 'black-forest-labs/flux-kontext-pro' && !image) {
    throw new Error('FLUX Kontext Pro membutuhkan gambar referensi. Unggah gambar atau pilih FLUX Schnell.');
  }
  if (model === 'black-forest-labs/flux-schnell' && image) {
    throw new Error('FLUX Schnell adalah text-to-image. Untuk mengedit foto referensi, pilih FLUX Kontext Pro.');
  }
  const input = model.endsWith('flux-kontext-pro')
    ? { prompt, input_image: image.dataUrl, aspect_ratio: 'match_input_image', output_format: 'jpg', safety_tolerance: 2, prompt_upsampling: true }
    : { prompt, aspect_ratio: '1:1', output_format: 'jpg', output_quality: 85, num_outputs: 1, num_inference_steps: 4 };

  const response = await fetch(`https://api.replicate.com/v1/models/${model}/predictions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Prefer: 'wait=1',
    },
    body: JSON.stringify({ input }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(safeErrorMessage(payload, `Replicate menolak permintaan (HTTP ${response.status}).`));
  if (!payload.id) throw new Error('Replicate tidak mengembalikan ID prediksi.');
  return { jobId: payload.id, provider: 'replicate', model, status: payload.status || 'starting' };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method tidak didukung.' });
  if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Permintaan lintas situs ditolak.' });
  if (!checkRateLimit(req)) return sendJson(res, 429, { error: 'Batas sementara tercapai: maksimal 30 permintaan generate per menit dari satu alamat. Tunggu sebentar lalu coba lagi.' });
  try {
    const body = await readJson(req);
    const provider = body.provider;
    const prompt = validatePrompt(body.prompt);
    const image = parseImageDataUrl(body.imageDataUrl);
    if (provider === 'fal') return sendJson(res, 200, await submitFal({ prompt, image }));
    if (provider === 'replicate') return sendJson(res, 200, await submitReplicate({ prompt, image, model: body.model }));
    return sendJson(res, 400, { error: 'Provider tidak valid. Pilih fal.ai atau Replicate.' });
  } catch (error) {
    return sendJson(res, error.message?.includes('terlalu besar') ? 413 : 400, { error: error.message || 'Gagal mengirim permintaan gambar.' });
  }
}

import { InferenceClient } from '@huggingface/inference';
import {
  isSameOrigin,
  parseImageDataUrl,
  readJson,
  sendJson,
} from '../../imageShared.js';

// Give image inference enough time to finish on Vercel Functions.
const MODEL_TEXT_TO_IMAGE = 'black-forest-labs/FLUX.1-schnell';
const MODEL_IMAGE_TO_IMAGE = 'black-forest-labs/FLUX.2-dev';
const ALLOWED_MODELS = new Set([MODEL_TEXT_TO_IMAGE, MODEL_IMAGE_TO_IMAGE]);
const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT = 12;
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

function statusOf(error) {
  return error?.status || error?.response?.status || error?.httpResponse?.status || error?.cause?.status || 0;
}

function friendlyError(error) {
  const status = statusOf(error);
  if (status === 401) return 'Token Hugging Face ditolak. Periksa HUGGINGFACE_API_TOKEN dan pastikan token masih aktif.';
  if (status === 402) return 'Saldo atau billing Hugging Face belum mencukupi untuk menjalankan model ini.';
  if (status === 403) return 'Token tidak memiliki izin Inference Providers atau model memerlukan persetujuan akses.';
  if (status === 404) return 'Model tidak ditemukan atau belum tersedia melalui Inference Providers. Periksa model yang dipilih.';
  if (status === 429) return 'Batas penggunaan Hugging Face tercapai. Tunggu sebentar sebelum mencoba lagi.';
  if (status === 503) return 'Provider Hugging Face sedang memuat model atau belum tersedia. Coba lagi beberapa saat.';
  const message = String(error?.message || 'Permintaan Hugging Face gagal.');
  if (/credit|billing|payment/i.test(message)) return 'Saldo atau billing Hugging Face belum mencukupi untuk menjalankan model ini.';
  if (/token|unauthorized|authentication/i.test(message)) return 'Token Hugging Face tidak valid atau izin Inference Providers belum aktif.';
  if (/rate.?limit|too many requests/i.test(message)) return 'Batas penggunaan Hugging Face tercapai. Tunggu sebentar sebelum mencoba lagi.';
  return message.slice(0, 500);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function inferWithRetry(client, model, prompt, image) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      if (model === MODEL_TEXT_TO_IMAGE) {
        return await client.textToImage({
          model,
          inputs: prompt,
          parameters: {
            width: 1024,
            height: 1024,
            num_inference_steps: 4,
          },
          provider: 'auto',
        }, { outputType: 'blob' });
      }

      return await client.imageTextToImage({
        model,
        ...(image ? { inputs: image.base64 } : {}),
        parameters: {
          prompt,
          num_inference_steps: 28,
        },
        provider: 'auto',
      });
    } catch (error) {
      lastError = error;
      const status = statusOf(error);
      const retryable = status === 429 || status === 502 || status === 503 || status === 504 || /temporarily unavailable|rate.?limit|overloaded/i.test(String(error?.message || ''));
      if (!retryable || attempt === 2) break;
      await sleep(900 * (2 ** attempt));
    }
  }
  throw lastError || new Error('Inference Hugging Face gagal.');
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { error: 'Method tidak didukung.' });
  if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Permintaan lintas situs ditolak.' });
  if (!checkRateLimit(req)) return sendJson(res, 429, { error: 'Batas sementara tercapai: maksimal 12 permintaan Hugging Face per menit dari satu alamat.' });

  const token = process.env.HUGGINGFACE_API_TOKEN;
  if (!token) return sendJson(res, 503, { error: 'HUGGINGFACE_API_TOKEN belum dipasang di Vercel → Project Settings → Environment Variables.' });

  try {
    const body = await readJson(req);
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
    const model = typeof body.model === 'string' ? body.model : '';
    if (!prompt) return sendJson(res, 400, { error: 'Tuliskan prompt gambar terlebih dahulu.' });
    if (prompt.length > 12_000) return sendJson(res, 400, { error: 'Prompt terlalu panjang (maksimal 12.000 karakter).' });
    if (!ALLOWED_MODELS.has(model)) return sendJson(res, 400, { error: 'Model Hugging Face tidak termasuk daftar model yang diizinkan MUJABOT.' });

    const image = parseImageDataUrl(body.imageDataUrl);
    if (image && model !== MODEL_IMAGE_TO_IMAGE) {
      return sendJson(res, 400, { error: 'Foto referensi memerlukan model FLUX.2 Dev. Pilih model tersebut di MUJABOT.' });
    }

    const client = new InferenceClient(token);
    const resultBlob = await inferWithRetry(client, model, prompt, image);
    if (!resultBlob || typeof resultBlob.arrayBuffer !== 'function') {
      return sendJson(res, 502, { error: 'Hugging Face tidak mengembalikan data gambar yang dapat dibaca.' });
    }

    const buffer = Buffer.from(await resultBlob.arrayBuffer());
    if (!buffer.length) return sendJson(res, 502, { error: 'Hugging Face mengembalikan gambar kosong.' });
    if (buffer.length > 3 * 1024 * 1024) {
      return sendJson(res, 413, { error: 'Gambar hasil lebih dari 3 MB. Coba gunakan prompt atau model dengan ukuran hasil lebih kecil.' });
    }
    const mimeType = resultBlob.type?.startsWith('image/') ? resultBlob.type : 'image/png';
    return sendJson(res, 200, {
      provider: 'huggingface',
      model,
      imageDataUrl: `data:${mimeType};base64,${buffer.toString('base64')}`,
    });
  } catch (error) {
    console.error('[MUJABOT Hugging Face]', statusOf(error) || 'unknown', error?.message || error);
    return sendJson(res, statusOf(error) === 429 ? 429 : 502, { error: friendlyError(error) });
  }
}

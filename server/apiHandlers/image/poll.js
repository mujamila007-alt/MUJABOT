import { isSameOrigin, outputUrlToDataUrl, safeErrorMessage, sendJson } from '../../imageShared.js';

const ALLOWED_REPLICATE_MODELS = new Set([
  'black-forest-labs/flux-schnell',
  'black-forest-labs/flux-kontext-pro',
]);

async function pollFal(jobId) {
  const key = process.env.FAL_KEY;
  if (!key) throw new Error('FAL_KEY belum dipasang di Vercel.');
  const statusResponse = await fetch(`https://queue.fal.run/blackforestlabs/flux-3/requests/${encodeURIComponent(jobId)}/status`, {
    headers: { Authorization: `Key ${key}` },
  });
  const status = await statusResponse.json().catch(() => ({}));
  if (!statusResponse.ok) throw new Error(safeErrorMessage(status, `Gagal memeriksa antrean fal.ai (HTTP ${statusResponse.status}).`));
  if (status.status !== 'COMPLETED') return { status: status.status === 'IN_QUEUE' ? 'queued' : 'processing', queuePosition: status.queue_position };

  const resultResponse = await fetch(`https://queue.fal.run/blackforestlabs/flux-3/requests/${encodeURIComponent(jobId)}`, {
    headers: { Authorization: `Key ${key}` },
  });
  const result = await resultResponse.json().catch(() => ({}));
  if (!resultResponse.ok) throw new Error(safeErrorMessage(result, 'Gagal mengambil hasil fal.ai.'));
  if (result.error || result.images?.[0]?.url == null) throw new Error(result.error || 'fal.ai tidak menghasilkan gambar.');
  return { status: 'succeeded', imageDataUrl: await outputUrlToDataUrl(result.images[0].url) };
}

async function pollReplicate(jobId) {
  const key = process.env.REPLICATE_API_TOKEN;
  if (!key) throw new Error('REPLICATE_API_TOKEN belum dipasang di Vercel.');
  const response = await fetch(`https://api.replicate.com/v1/predictions/${encodeURIComponent(jobId)}`, {
    headers: { Authorization: `Bearer ${key}` },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(safeErrorMessage(result, `Gagal memeriksa prediksi Replicate (HTTP ${response.status}).`));
  if (result.status === 'failed' || result.status === 'canceled') throw new Error(result.error || `Prediksi Replicate ${result.status}.`);
  if (result.status !== 'succeeded') return { status: result.status === 'starting' ? 'queued' : 'processing' };
  const output = Array.isArray(result.output) ? result.output[0] : result.output;
  if (!output || typeof output !== 'string') throw new Error('Replicate tidak mengembalikan URL gambar.');
  return { status: 'succeeded', imageDataUrl: await outputUrlToDataUrl(output) };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method tidak didukung.' });
  if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Permintaan lintas situs ditolak.' });
  const { provider, jobId, model } = req.query || {};
  if (typeof jobId !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(jobId)) return sendJson(res, 400, { error: 'ID pekerjaan tidak valid.' });
  try {
    if (provider === 'fal') return sendJson(res, 200, await pollFal(jobId));
    if (provider === 'replicate') {
      if (!ALLOWED_REPLICATE_MODELS.has(model)) return sendJson(res, 400, { error: 'Model Replicate tidak valid.' });
      return sendJson(res, 200, await pollReplicate(jobId));
    }
    return sendJson(res, 400, { error: 'Provider tidak valid.' });
  } catch (error) {
    return sendJson(res, 502, { error: error.message || 'Gagal mengambil status gambar.' });
  }
}

import { isSameOrigin, sendJson } from '../../server/imageShared.js';

const BASE_URL = 'https://nexabot.id';

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method tidak didukung.' });
  if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Permintaan lintas situs ditolak.' });
  const jobId = req.query?.id;
  if (typeof jobId !== 'string' || !/^[a-zA-Z0-9_-]{6,100}$/.test(jobId)) {
    return sendJson(res, 400, { error: 'Job ID tidak valid.' });
  }
  const apiKey = process.env.NEXA_API_KEY;
  if (!apiKey) return sendJson(res, 503, { error: 'NEXA_API_KEY belum dipasang di Vercel.' });

  try {
    const response = await fetch(`${BASE_URL}/api/v1/jobs/${encodeURIComponent(jobId)}`, {
      headers: { 'x-api-key': apiKey },
      signal: AbortSignal.timeout(12_000),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload?.ok === false) {
      const message = response.status === 401
        ? 'API Key Nexabot ditolak.'
        : response.status === 404
          ? 'Job ID tidak ditemukan atau sudah tidak tersedia.'
          : (typeof payload?.error === 'string' ? payload.error : `Gagal memeriksa job (HTTP ${response.status}).`);
      return sendJson(res, response.status || 502, { error: message });
    }
    if (!payload.job) return sendJson(res, 502, { error: 'Respons status Nexabot tidak berisi objek job.' });
    return sendJson(res, 200, { ok: true, job: payload.job });
  } catch (error) {
    return sendJson(res, 502, { error: error?.name === 'TimeoutError' ? 'Pemeriksaan job Nexabot melewati batas waktu.' : 'Gagal menghubungi status job Nexabot.' });
  }
}

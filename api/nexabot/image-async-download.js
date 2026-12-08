import { isSameOrigin, sendJson } from '../../server/imageShared.js';

const BASE_URL = 'https://nexabot.id';

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method tidak didukung.' });
  if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Permintaan lintas situs ditolak.' });
  const jobId = req.query?.id;
  if (typeof jobId !== 'string' || !/^[a-zA-Z0-9_-]{6,100}$/.test(jobId)) return sendJson(res, 400, { error: 'Job ID tidak valid.' });
  const apiKey = process.env.NEXA_API_KEY;
  if (!apiKey) return sendJson(res, 503, { error: 'NEXA_API_KEY belum dipasang di Vercel.' });

  try {
    const upstream = await fetch(`${BASE_URL}/api/v1/jobs/${encodeURIComponent(jobId)}/download`, {
      headers: { 'x-api-key': apiKey },
      redirect: 'follow',
      signal: AbortSignal.timeout(60_000),
    });
    if (!upstream.ok) {
      const payload = await upstream.json().catch(() => ({}));
      return sendJson(res, upstream.status, { error: typeof payload?.error === 'string' ? payload.error : `Gambar belum dapat diunduh (HTTP ${upstream.status}).` });
    }
    const mime = (upstream.headers.get('content-type') || 'image/jpeg').split(';')[0];
    if (!/^image\/(jpeg|png|webp)$/.test(mime)) return sendJson(res, 415, { error: 'Hasil Omni Flash bukan file gambar yang didukung.' });
    const disposition = req.query?.inline === '1' ? 'inline' : 'attachment';
    res.statusCode = 200;
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `${disposition}; filename="mujabot-nexabot-omni-flash.jpg"`);
    res.setHeader('Cache-Control', 'private, no-store');
    const length = upstream.headers.get('content-length');
    if (length) res.setHeader('Content-Length', length);
    if (!upstream.body) return res.end();
    for await (const chunk of upstream.body) {
      if (res.destroyed) break;
      res.write(Buffer.from(chunk));
    }
    if (!res.writableEnded) res.end();
  } catch (error) {
    if (!res.headersSent) return sendJson(res, 502, { error: error?.name === 'TimeoutError' ? 'Download gambar melewati batas waktu.' : 'Gagal mengambil hasil gambar Nexabot.' });
    if (!res.writableEnded) res.end();
  }
}

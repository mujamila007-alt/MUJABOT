import { isSameOrigin, sendJson } from '../../server/imageShared.js';

function isAllowedMediaUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'nexabot.id' || url.hostname.endsWith('.nexabot.id'));
  } catch {
    return false;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return sendJson(res, 405, { error: 'Method tidak didukung.' });
  if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Permintaan lintas situs ditolak.' });

  try {
    const rawUrl = req.query?.url;
    if (typeof rawUrl !== 'string' || rawUrl.length > 2048 || !isAllowedMediaUrl(rawUrl)) {
      return sendJson(res, 400, { error: 'URL gambar tidak valid atau host tidak diizinkan.' });
    }

    let upstream = await fetch(rawUrl, { redirect: 'manual', signal: AbortSignal.timeout(30_000) });
    if (upstream.status >= 300 && upstream.status < 400) {
      const location = upstream.headers.get('location');
      if (!location) return sendJson(res, 502, { error: 'Alamat unduhan gambar tidak valid.' });
      const redirectUrl = new URL(location, rawUrl).toString();
      if (!isAllowedMediaUrl(redirectUrl)) return sendJson(res, 400, { error: 'Host pengalihan gambar tidak diizinkan.' });
      upstream = await fetch(redirectUrl, { redirect: 'manual', signal: AbortSignal.timeout(30_000) });
    }
    if (!upstream.ok) return sendJson(res, upstream.status, { error: 'File gambar Nexabot tidak dapat diunduh.' });
    const mime = upstream.headers.get('content-type')?.split(';')[0] || 'image/png';
    if (!/^image\/(png|jpeg|webp)$/.test(mime)) return sendJson(res, 415, { error: 'Format hasil bukan PNG, JPG, atau WEBP.' });

    const bytes = Buffer.from(await upstream.arrayBuffer());
    if (bytes.length > 12 * 1024 * 1024) return sendJson(res, 413, { error: 'File gambar terlalu besar untuk diunduh melalui MUJABOT.' });
    const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
    res.statusCode = 200;
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Length', String(bytes.length));
    res.setHeader('Content-Disposition', `attachment; filename="mujabot-nexabot-image.${ext}"`);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.end(bytes);
  } catch {
    return sendJson(res, 502, { error: 'Gagal mengambil gambar hasil dari Nexabot.' });
  }
}

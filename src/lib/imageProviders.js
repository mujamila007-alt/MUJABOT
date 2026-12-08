import { generateImage } from './gemini.js';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function loadImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Gambar referensi tidak dapat dibaca oleh browser.'));
    image.src = dataUrl;
  });
}

export async function compressReferenceImage(image) {
  if (!image?.dataUrl) return null;
  const source = await loadImage(image.dataUrl);
  let maxSide = 1280;
  let quality = 0.82;
  let result = '';
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const ratio = Math.min(1, maxSide / Math.max(source.naturalWidth, source.naturalHeight));
    const width = Math.max(1, Math.round(source.naturalWidth * ratio));
    const height = Math.max(1, Math.round(source.naturalHeight * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);
    result = canvas.toDataURL('image/jpeg', quality);
    if (result.length <= 1_100_000) return result;
    if (attempt >= 2) maxSide = Math.max(640, Math.round(maxSide * 0.82));
    quality = Math.max(0.48, quality - 0.08);
  }
  if (result.length > 1_500_000) throw new Error('Ukuran gambar referensi masih terlalu besar. Coba gambar dengan resolusi lebih kecil.');
  return result;
}

async function readResponse(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || payload.message || `Server MUJABOT merespons HTTP ${response.status}.`);
  return payload;
}

export async function generateImageWithProvider({ provider, model, apiKey, prompt, image }) {
  if (!prompt?.trim()) throw new Error('Tuliskan prompt gambar terlebih dahulu.');
  if (provider === 'gemini') return generateImage(apiKey, model || 'gemini-3.1-flash-image-preview', prompt, image);
  if (!['fal', 'replicate', 'huggingface', 'nexrouter', 'nexabot'].includes(provider)) throw new Error('Penyedia gambar tidak dikenal.');

  const imageDataUrl = await compressReferenceImage(image);
  if (provider === 'nexabot') {
    if (model === 'omni_flash_img') {
      if (image) throw new Error('Omni Flash Image hanya mendukung prompt teks. Pilih Nano Banana Pro 2.1 untuk foto referensi.');
      const submitResponse = await fetch('/api/nexabot/image-async', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim(), aspect: 1 }),
      });
      const submitted = await readResponse(submitResponse);
      if (!submitted.jobId) throw new Error('Nexabot Omni Flash tidak mengembalikan job_id.');
      const startedAt = Date.now();
      while (Date.now() - startedAt < 8 * 60 * 1000) {
        await sleep(3000);
        const pollResponse = await fetch(`/api/nexabot/job-status?id=${encodeURIComponent(submitted.jobId)}`, { cache: 'no-store' });
        const statusPayload = await readResponse(pollResponse);
        const job = statusPayload.job;
        if (!job) throw new Error('Respons status Nexabot tidak berisi data job.');
        if (job.status === 'done') return `/api/nexabot/image-async-download?id=${encodeURIComponent(submitted.jobId)}&inline=1`;
        if (job.status === 'failed') throw new Error(job.error || 'Nexabot Omni Flash gagal membuat gambar.');
      }
      throw new Error(`Pembuatan gambar Omni Flash masih berjalan. Job ID: ${submitted.jobId}. Coba periksa kembali beberapa saat lagi.`);
    }
    const response = await fetch('/api/nexabot/image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: prompt.trim(), imageDataUrl, aspect: 'auto' }),
    });
    const payload = await readResponse(response);
    if (!payload.imageUrl) throw new Error('Nexabot tidak mengembalikan URL gambar.');
    return payload.imageUrl;
  }
  if (provider === 'nexrouter') {
    if (!model?.trim()) throw new Error('Masukkan ID model gambar NexRouter dari katalog model akunmu.');
    const response = await fetch('/api/image/nexrouter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: model.trim(), prompt: prompt.trim(), imageDataUrl }),
    });
    const payload = await readResponse(response);
    if (!payload.imageDataUrl) throw new Error('NexRouter tidak mengembalikan gambar.');
    return payload.imageDataUrl;
  }
  if (provider === 'huggingface') {
    const response = await fetch('/api/image/huggingface', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, prompt: prompt.trim(), imageDataUrl }),
    });
    const payload = await readResponse(response);
    if (!payload.imageDataUrl) throw new Error('Hugging Face tidak mengembalikan gambar.');
    return payload.imageDataUrl;
  }
  const submitResponse = await fetch('/api/image/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ provider, model, prompt: prompt.trim(), imageDataUrl }),
  });
  const job = await readResponse(submitResponse);
  if (!job.jobId) throw new Error('Server tidak mengembalikan ID pekerjaan gambar.');

  const startedAt = Date.now();
  const timeoutMs = 180_000;
  while (Date.now() - startedAt < timeoutMs) {
    await sleep(1600);
    const params = new URLSearchParams({ provider, jobId: job.jobId });
    if (model) params.set('model', model);
    const pollResponse = await fetch(`/api/image/poll?${params.toString()}`, { cache: 'no-store' });
    const status = await readResponse(pollResponse);
    if (status.status === 'succeeded' && status.imageDataUrl) return status.imageDataUrl;
    if (status.status === 'failed') throw new Error(status.error || 'Pembuatan gambar gagal.');
  }
  throw new Error('Proses gambar masih berjalan terlalu lama. Coba periksa kembali beberapa saat lagi.');
}

const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function readError(response) {
  const raw = await response.text().catch(() => '');
  try {
    const parsed = JSON.parse(raw);
    return parsed?.error?.message || parsed?.message || raw || `HTTP ${response.status}`;
  } catch {
    return raw || `HTTP ${response.status}`;
  }
}

export async function fetchWithRetry(url, options = {}, maxAttempts = 4) {
  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      const response = await fetch(url, options);
      if (response.ok) return response;
      const message = await readError(response);
      const retryable = [408, 425, 429, 500, 502, 503, 504].includes(response.status);
      if (!retryable || attempt === maxAttempts - 1) {
        const error = new Error(message);
        error.status = response.status;
        throw error;
      }
      lastError = new Error(message);
      const retryAfter = Number(response.headers.get('retry-after'));
      const backoff = retryAfter > 0 ? retryAfter * 1000 : Math.min(12000, 900 * (2 ** attempt)) + Math.random() * 350;
      await sleep(backoff);
    } catch (error) {
      if (error.status) throw error;
      lastError = error;
      if (attempt === maxAttempts - 1) break;
      await sleep(Math.min(12000, 900 * (2 ** attempt)) + Math.random() * 350);
    }
  }
  throw new Error(lastError?.message || 'Koneksi gagal. Periksa internet lalu coba lagi.');
}

function imagePart(image) {
  if (!image?.dataUrl) return null;
  const match = image.dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) throw new Error('Format gambar tidak valid. Unggah PNG, JPG, atau WEBP.');
  return { inlineData: { mimeType: match[1], data: match[2] } };
}

function endpoint(model) {
  return `${API_ROOT}/models/${encodeURIComponent(model)}:generateContent`;
}

async function generateContent({ apiKey, model, parts, generationConfig, maxAttempts = 4 }) {
  if (!apiKey) throw new Error('Masukkan Google Gemini API Key melalui API Settings terlebih dahulu.');
  const response = await fetchWithRetry(endpoint(model), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      ...(generationConfig ? { generationConfig } : {}),
    }),
  }, maxAttempts);
  return response.json();
}

export function extractText(result) {
  return (result?.candidates?.[0]?.content?.parts || [])
    .filter((part) => typeof part.text === 'string')
    .map((part) => part.text)
    .join('\n')
    .trim();
}

export function extractImage(result) {
  const parts = result?.candidates?.[0]?.content?.parts || [];
  const image = parts.find((part) => part.inlineData?.data && part.inlineData?.mimeType);
  if (!image) return null;
  return `data:${image.inlineData.mimeType};base64,${image.inlineData.data}`;
}

export async function generateDescription(apiKey, image) {
  const imageInput = imagePart(image);
  if (!imageInput) throw new Error('Masukkan gambar referensi terlebih dahulu.');
  const prompt = `Analisis gambar referensi yang dilampirkan dan tulis satu deskripsi visual yang sangat kaya, rinci, akurat, dan siap dipakai sebagai prompt generasi gambar.\n\nATURAN WAJIB:\n1. Mulai langsung dengan penyebutan subjek utama, lalu sisipkan tag persis "(gambar referensi)" tepat setelah penyebutan subjek utama. Contoh pola: "Seorang model (gambar referensi) ...".\n2. Jangan menulis judul, pengantar, penjelasan, sapaan, atau kalimat percakapan.\n3. Jelaskan pakaian dan aksesori, warna, bahan, detail potongan, pose tubuh, posisi tangan dan kaki, gestur, arah pandangan, ekspresi wajah, pencahayaan, bayangan, sudut dan framing kamera, komposisi, latar/lingkungan, suasana, serta detail visual penting lain.\n4. DILARANG menyebut atau menebak etnis, ras, warna kulit sebagai identitas, gaya/rambut, warna rambut, bentuk kepala, atau struktur/bentuk wajah. Untuk wajah, hanya jelaskan ekspresi.\n5. Jangan menambahkan detail yang tidak terlihat. Gunakan bahasa Indonesia yang natural, deskriptif, dan presisi.\n6. Keluarkan hanya deskripsi final, tanpa bullet dan tanpa catatan tambahan.`;
  const result = await generateContent({
    apiKey,
    model: 'gemini-3.1-flash-lite',
    parts: [imageInput, { text: prompt }],
    generationConfig: { temperature: 0.45, maxOutputTokens: 1300 },
  });
  const text = extractText(result);
  if (!text) throw new Error('Gemini tidak mengembalikan deskripsi. Coba ulangi dengan gambar yang lebih jelas.');
  return text;
}

export async function generateImage(apiKey, model, prompt, image) {
  if (!apiKey) throw new Error('Masukkan Google Gemini API Key melalui API Settings terlebih dahulu.');
  if (!prompt.trim()) throw new Error('Tuliskan prompt gambar terlebih dahulu.');
  const parts = [];
  const ref = imagePart(image);
  if (ref) parts.push(ref);
  parts.push({ text: `${prompt.trim()}\n\nJika gambar referensi disertakan, gunakan sebagai acuan visual utama. Pertahankan identitas visual subjek, pakaian, dan detail yang relevan kecuali prompt secara eksplisit meminta perubahan. Hasilkan satu gambar berkualitas tinggi.` });
  const result = await generateContent({
    apiKey,
    model,
    parts,
    generationConfig: { responseModalities: ['TEXT', 'IMAGE'] },
  });
  const imageUrl = extractImage(result);
  if (!imageUrl) {
    const reason = result?.promptFeedback?.blockReason;
    throw new Error(reason ? `Permintaan diblokir oleh filter keamanan Gemini (${reason}). Ubah prompt lalu coba lagi.` : 'Model tidak mengembalikan gambar. Periksa akses model dan coba lagi.');
  }
  return imageUrl;
}

export async function planPoses(apiKey, image, count, scene) {
  const ref = imagePart(image);
  if (!ref) throw new Error('Masukkan gambar referensi terlebih dahulu.');
  const angles = [
    'Eye-Level', 'Low Angle', 'High Angle', 'Dutch Angle', 'Over-the-Shoulder',
    'Close-Up', 'Medium Shot', 'Full Body', 'Three-Quarter View', 'Side Profile',
  ];
  const schema = {
    type: 'OBJECT',
    properties: {
      poses: {
        type: 'ARRAY',
        minItems: count,
        maxItems: count,
        items: {
          type: 'OBJECT',
          properties: {
            angle: { type: 'STRING', enum: angles },
            title: { type: 'STRING' },
            prompt: { type: 'STRING' },
          },
          required: ['angle', 'title', 'prompt'],
        },
      },
    },
    required: ['poses'],
  };
  const prompt = `Buat tepat ${count} rencana prompt gambar yang berbeda untuk menghasilkan variasi pose dan kamera dari subjek pada gambar referensi.\n\nDaftar angle kamera yang harus dipakai, usahakan tidak mengulang sebelum semua terpakai: ${angles.join(', ')}.\n\nInstruksi scene tambahan: ${scene?.trim() || 'Pertahankan suasana dan lingkungan yang serasi dengan gambar referensi.'}\n\nSetiap prompt wajib: (a) menjaga subjek yang sama dan konsistensi pakaian, aksesori, warna, bahan, dan detail identitas visual; (b) mengubah pose/gestur dan framing sesuai angle dengan bahasa yang netral; (c) menyebut instruksi kamera dengan jelas; (d) mempertahankan latar dan pencahayaan kecuali instruksi scene meminta perubahan; (e) tidak menyebut atau mengubah etnis/ras, gaya atau warna rambut, bentuk kepala, maupun struktur wajah; ekspresi wajah boleh dijelaskan secara netral; (f) tidak menambahkan objek yang tidak diminta; (g) mempertahankan pakaian tetap sopan dan tidak mengubahnya menjadi terbuka atau transparan; (h) menghindari deskripsi sensual, seksual, sugestif, atau pose yang menonjolkan bagian tubuh; gunakan gaya editorial/katalog yang profesional dan wajar.\n\nKembalikan JSON sesuai schema. Jangan sertakan markdown atau teks di luar JSON.`;
  const result = await generateContent({
    apiKey,
    model: 'gemini-3.1-flash-lite',
    parts: [ref, { text: prompt }],
    generationConfig: {
      temperature: 0.7,
      responseMimeType: 'application/json',
      responseSchema: schema,
    },
  });
  const raw = extractText(result);
  if (!raw) throw new Error('Gemini tidak mengembalikan rencana pose.');
  let parsed;
  try {
    parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
  } catch {
    throw new Error('Format rencana pose dari Gemini tidak valid. Silakan ulangi.');
  }
  if (!Array.isArray(parsed.poses) || parsed.poses.length !== count) {
    throw new Error(`Gemini hanya menghasilkan ${parsed.poses?.length || 0} dari ${count} rencana pose. Silakan ulangi.`);
  }
  return parsed.poses.map((pose, index) => ({
    ...pose,
    angle: angles.includes(pose.angle) ? pose.angle : angles[index % angles.length],
    title: pose.title || `Pose ${index + 1}`,
    prompt: pose.prompt || `Variasikan pose subjek menggunakan sudut kamera ${angles[index % angles.length]}. Pertahankan pakaian dan identitas visual subjek.`,
  }));
}

export async function generateGeminiSpeech(apiKey, text, voiceName, style) {
  const result = await generateContent({
    apiKey,
    model: 'gemini-3.1-flash-tts-preview',
    parts: [{ text: `${style?.trim() ? `Instruksi gaya bicara: ${style.trim()}\n\n` : ''}Bacakan teks berikut secara alami dalam bahasa Indonesia. Jangan menambahkan kata atau kalimat lain:\n${text}` }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName } },
      },
    },
  });
  const parts = result?.candidates?.[0]?.content?.parts || [];
  const audio = parts.find((part) => part.inlineData?.data && part.inlineData?.mimeType?.startsWith('audio/'));
  if (!audio) throw new Error('Gemini tidak mengembalikan audio. Pastikan model TTS tersedia untuk API Key ini.');
  return { base64: audio.inlineData.data, mimeType: audio.inlineData.mimeType };
}

export async function generateAutoScript(apiKey, topic) {
  const result = await generateContent({
    apiKey,
    model: 'gemini-3.1-flash-lite',
    parts: [{ text: `Tulis naskah voice-over bahasa Indonesia yang natural, enak didengar, dan siap dibacakan. Topik/kata kunci: ${topic}. Buat alur pembuka, isi, dan penutup yang mengalir. Jangan menambahkan judul atau penjelasan tentang proses penulisan. Panjang sekitar 100–160 kata, kecuali topik sangat sederhana.` }],
    generationConfig: { temperature: 0.8, maxOutputTokens: 650 },
  });
  const text = extractText(result);
  if (!text) throw new Error('Gemini tidak menghasilkan naskah.');
  return text;
}

export async function testGeminiKey(apiKey) {
  if (!apiKey.trim()) throw new Error('API Key belum diisi.');
  const response = await fetchWithRetry(`${API_ROOT}/models`, { method: 'GET', headers: { 'x-goog-api-key': apiKey.trim() } }, 2);
  return response.ok;
}

export async function testElevenLabsKey(apiKey) {
  if (!apiKey.trim()) throw new Error('API Key belum diisi.');
  const response = await fetchWithRetry('https://api.elevenlabs.io/v1/voices?page_size=1', {
    method: 'GET',
    headers: { 'xi-api-key': apiKey.trim() },
  }, 2);
  return response.ok;
}

export async function generateElevenLabsSpeech(apiKey, voiceId, text) {
  if (!apiKey) throw new Error('Masukkan ElevenLabs API Key melalui API Settings terlebih dahulu.');
  if (!voiceId) throw new Error('Pilih voice ElevenLabs terlebih dahulu.');
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=mp3_44100_128`;
  const response = await fetchWithRetry(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'xi-api-key': apiKey },
    body: JSON.stringify({ text, model_id: 'eleven_multilingual_v2' }),
  });
  return response.blob();
}

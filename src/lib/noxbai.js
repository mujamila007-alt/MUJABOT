async function requestNoxbai(apiKey, payload) {
  const response = await fetch('/api/noxbai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, apiKey }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Noxbai API merespons HTTP ${response.status}.`);
  return data;
}

export async function testNoxbaiKey(apiKey) {
  if (!apiKey?.trim()) throw new Error('Noxbai API Key belum diisi.');
  const data = await requestNoxbai(apiKey, { action: 'models' });
  if (!Array.isArray(data.data)) throw new Error('Noxbai tidak mengembalikan katalog model yang valid.');
  return data.data;
}

async function chat(apiKey, model, messages, options = {}) {
  if (!apiKey?.trim()) throw new Error('Masukkan Noxbai API Key melalui API Settings.');
  if (!model?.trim()) throw new Error('Pilih Model ID Noxbai terlebih dahulu.');
  const data = await requestNoxbai(apiKey, { action: 'chat', model, messages, ...options });
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === 'string' && content.trim()) return content.trim();
  if (Array.isArray(content)) {
    const text = content.filter((part) => typeof part?.text === 'string').map((part) => part.text).join('\n').trim();
    if (text) return text;
  }
  throw new Error('Model Noxbai tidak mengembalikan teks. Periksa model dan dukungan endpoint.');
}

function imageUrlPart(image) {
  if (!image?.dataUrl) throw new Error('Masukkan gambar referensi terlebih dahulu.');
  return { type: 'image_url', image_url: { url: image.dataUrl } };
}

export async function generateNoxbaiDescription(apiKey, model, image) {
  const content = [
    imageUrlPart(image),
    { type: 'text', text: `Analisis gambar referensi ini dan tulis satu paragraf deskripsi visual yang akurat, detail, natural, dan siap digunakan sebagai prompt generasi gambar. Jelaskan subjek/objek, pose atau susunan, pakaian atau bahan yang terlihat, benda, latar, pencahayaan, sudut kamera, dan komposisi. Jangan menebak identitas atau atribut sensitif. Jika gambar menampilkan manusia, jangan mendeskripsikan etnis, ras, rambut, atau detail anatomi wajah. Jangan mengarang detail yang tidak terlihat. Gunakan bahasa Indonesia. Keluarkan hanya paragraf deskripsi final tanpa judul atau bullet.` },
  ];
  return chat(apiKey, model, [{ role: 'user', content }], { temperature: 0.35, max_tokens: 1300 });
}

export async function planNoxbaiPoses(apiKey, model, image, count, scene) {
  const angles = ['Eye-Level', 'Low Angle', 'High Angle', 'Dutch Angle', 'Over-the-Shoulder', 'Close-Up', 'Medium Shot', 'Full Body', 'Three-Quarter View', 'Side Profile'];
  const content = [
    imageUrlPart(image),
    { type: 'text', text: `Buat tepat ${count} rencana prompt gambar berbeda berdasarkan gambar referensi. Gunakan sudut kamera dari daftar berikut tanpa mengulang jika memungkinkan: ${angles.join(', ')}. Instruksi scene: ${scene?.trim() || 'Pertahankan suasana dan lingkungan yang serasi.'}. Pertahankan konsistensi subjek, pakaian, aksesori, warna, bahan, dan latar. Ubah pose/gestur dan framing sesuai sudut kamera. Jangan menebak identitas sensitif atau menambahkan detail yang tidak terlihat. Semua pose harus profesional dan wajar. Balas HANYA JSON valid dengan struktur: {"poses":[{"angle":"salah satu angle dari daftar","title":"judul singkat","prompt":"prompt gambar lengkap"}]} dan jumlah poses harus tepat ${count}.` },
  ];
  const raw = await chat(apiKey, model, [{ role: 'user', content }], { temperature: 0.65, max_tokens: 2200 });
  let parsed;
  try { parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')); }
  catch { throw new Error('Format rencana pose dari Noxbai tidak valid. Ulangi permintaan.'); }
  if (!Array.isArray(parsed.poses) || parsed.poses.length !== count) throw new Error(`Noxbai menghasilkan ${parsed.poses?.length || 0} dari ${count} rencana pose.`);
  return parsed.poses.map((pose, index) => ({
    angle: angles.includes(pose.angle) ? pose.angle : angles[index % angles.length],
    title: String(pose.title || `Pose ${index + 1}`),
    prompt: String(pose.prompt || `Variasikan pose subjek menggunakan sudut kamera ${angles[index % angles.length]}.`),
  }));
}

export async function generateNoxbaiScript(apiKey, model, topic) {
  return chat(apiKey, model, [{ role: 'user', content: `Tulis naskah voice-over bahasa Indonesia yang natural, enak didengar, dan siap dibacakan. Topik/kata kunci: ${topic}. Buat pembuka, isi, dan penutup yang mengalir. Jangan menambahkan judul atau penjelasan proses penulisan. Panjang sekitar 100–160 kata.` }], { temperature: 0.8, max_tokens: 650 });
}

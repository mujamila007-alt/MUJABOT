import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const FORBIDDEN_OUTPUT = [
  /\betnis\b/i, /\bsuku\b/i, /\bras\b/i, /\bethnicity\b/i,
  /\brambut\b/i, /\bhair\b/i, /\bgaya rambut\b/i, /\bwarna rambut\b/i,
  /\bkumis\b/i, /\bjanggut\b/i, /\bjenggot\b/i, /\bbeard\b/i, /\bmoustache\b/i, /\bmustache\b/i,
  /\bwajah\b/i, /\bface\b/i, /\bkepala\b/i, /\bhead\b/i, /\bmata\b/i, /\beyes?\b/i,
  /\bhidung\b/i, /\bnose\b/i, /\bmulut\b/i, /\bmouth\b/i, /\bbibir\b/i, /\blips?\b/i,
  /\balis\b/i, /\beyebrows?\b/i, /\btelinga\b/i, /\bears?\b/i, /\bpipi\b/i, /\bcheeks?\b/i,
  /\bdahi\b/i, /\bforehead\b/i, /\bdagu\b/i, /\bchin\b/i, /\brahang\b/i, /\bjaw\b/i,
  /\bkulit\b/i, /\bcomplexion\b/i
];

function hasForbiddenTerms(text: string) {
  return FORBIDDEN_OUTPUT.some((pattern) => pattern.test(text));
}

function buildInstruction(retry = false) {
  return `
Tugas: tulis satu deskripsi visual yang detail, natural, dan spesifik berdasarkan gambar referensi.

ATURAN WAJIB DAN SANGAT KETAT:
1. Langsung mulai dengan subjek. DILARANG memakai kata pembuka seperti "Berikut", "Ini adalah", "Deskripsi:", atau pengantar apa pun.
2. Segera setelah penyebutan subjek utama, tulis persis frasa "(gambar referensi)". Contoh pola: "Seorang pria (gambar referensi) sedang berdiri ..."
3. Jelaskan hanya gender atau jenis objek, pose, posisi tubuh, aktivitas, pakaian yang terlihat pada bagian tubuh selain kepala, aksesori yang dikenakan pada tubuh selain kepala, benda yang dibawa, latar, suasana, pencahayaan, warna lingkungan, sudut kamera, komposisi, dan detail objek sekitar.
4. JANGAN mendeskripsikan bagian tubuh dari leher ke atas sama sekali. Satu-satunya pengecualian adalah ekspresi umum (misalnya tersenyum, tampak gembira, serius, atau terkejut). Jangan menjelaskan bagian wajah atau kepala.
5. DILARANG menyebut atau menguraikan etnis, suku, ras, asal-usul, rambut, gaya rambut, warna rambut, kumis, janggut, jenggot, bentuk wajah, mata, hidung, mulut, bibir, alis, telinga, kulit, kepala, atau ciri fisik bagian leher ke atas. Jangan membuat inferensi tentang identitas atau latar belakang orang.
6. Jika subjek manusia, sebutkan ekspresi hanya bila jelas terlihat. Fokuskan detail pada postur, gestur, pakaian tubuh, aktivitas, dan lingkungan.
7. Jangan mengarang detail yang tidak tampak. Gunakan bahasa Indonesia, satu paragraf, tanpa bullet, tanpa judul, dan tanpa penutup.
8. Pastikan frasa "(gambar referensi)" muncul tepat setelah subjek utama.

${retry ? "TULIS ULANG DARI AWAL. Periksa setiap kata agar tidak ada satu pun penyebutan bagian kepala/wajah atau atribut yang dilarang. Jika ragu, hilangkan detail tersebut." : ""}
`.trim();
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "API key belum diatur. Tambahkan GEMINI_API_KEY ke file .env.local." }, { status: 500 });
    }

    const body = await request.json();
    const imageBase64 = String(body.imageBase64 || "");
    const mimeType = String(body.mimeType || "");
    if (!imageBase64 || !["image/png", "image/jpeg", "image/webp"].includes(mimeType)) {
      return NextResponse.json({ error: "Gambar tidak valid. Gunakan PNG, JPG, atau WEBP." }, { status: 400 });
    }

    const model = process.env.GEMINI_VISION_MODEL || "gemini-3.1-flash";
    const callModel = async (retry: boolean) => {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            contents: [{
              role: "user",
              parts: [
                { text: buildInstruction(retry) },
                { inline_data: { mime_type: mimeType, data: imageBase64 } }
              ]
            }],
            generationConfig: { temperature: 0.25, maxOutputTokens: 900 }
          }),
          cache: "no-store"
        }
      );
     
const raw = await response.text();

let data: any = {};

try {
  data = raw ? JSON.parse(raw) : {};
} catch {
  throw new Error(
    `Respons Gemini bukan JSON. HTTP ${response.status}: ${raw.slice(0, 300)}`
  );
}

if (!response.ok) {
  throw new Error(
    `Gemini API HTTP ${response.status}: ${
      data?.error?.message || raw.slice(0, 300)
    }`
  );
}

if (!data?.candidates?.[0]?.content?.parts) {
  throw new Error(
    "Gemini tidak mengembalikan hasil yang valid."
  );
}

      return (data?.candidates?.[0]?.content?.parts || [])
        .map((part: { text?: string }) => part.text || "")
        .join("\n")
        .trim();
    };

    let description = await callModel(false);
    if (!description) {
      return NextResponse.json({ error: "Model tidak menghasilkan deskripsi. Coba unggah gambar lain." }, { status: 502 });
    }

    if (hasForbiddenTerms(description) || !/\(gambar referensi\)/i.test(description)) {
      description = await callModel(true);
    }

    if (!description || hasForbiddenTerms(description) || !/\(gambar referensi\)/i.test(description)) {
      return NextResponse.json({
        error: "Hasil belum memenuhi aturan deskripsi MUJABOT. Silakan coba lagi dengan gambar yang lebih jelas."
      }, { status: 422 });
    }

    return NextResponse.json({ description });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Terjadi kesalahan saat memproses gambar.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

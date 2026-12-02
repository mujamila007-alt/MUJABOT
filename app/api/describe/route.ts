import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const ALLOWED_MIME = ["image/png", "image/jpeg", "image/webp"];
const MAX_BASE64_LENGTH = 4_200_000;
const GOOGLE_INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";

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

function buildInstruction() {
  return `
Tugas: tulis satu deskripsi visual yang detail, natural, dan spesifik berdasarkan gambar referensi.

ATURAN WAJIB:
1. Langsung mulai dengan subjek. Jangan memakai pembuka seperti "Berikut", "Ini adalah", atau "Deskripsi:".
2. Tepat setelah penyebutan subjek utama, tulis frasa "(gambar referensi)". Contoh: "Seorang pria (gambar referensi) sedang berdiri ...".
3. Jelaskan jenis subjek, pose, posisi tubuh, aktivitas, pakaian pada tubuh selain kepala, aksesori selain aksesori kepala, benda yang dibawa, latar, suasana, pencahayaan, warna lingkungan, sudut kamera, komposisi, dan objek sekitar.
4. Jangan mendeskripsikan bagian tubuh dari leher ke atas. Ekspresi umum boleh disebut jika jelas terlihat, misalnya tersenyum atau tampak serius.
5. Jangan menyebut atau menyimpulkan etnis, suku, ras, asal-usul, rambut, gaya/warna rambut, kumis, janggut, bentuk wajah, mata, hidung, mulut, bibir, alis, telinga, kulit, kepala, atau ciri fisik bagian leher ke atas.
6. Jangan membuat inferensi tentang identitas atau latar belakang orang.
7. Jangan mengarang detail yang tidak tampak. Gunakan bahasa Indonesia, satu paragraf, tanpa bullet, judul, atau penutup.
8. Pastikan frasa "(gambar referensi)" muncul tepat setelah subjek utama.
`.trim();
}

async function readProviderResponse(response: Response) {
  const raw = await response.text();
  let data: any;
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    throw new Error(`Google Gemini mengirim respons yang bukan JSON (HTTP ${response.status}). ${raw.slice(0, 240)}`);
  }

  if (!response.ok) {
    const detail = data?.error?.message || data?.message || raw.slice(0, 240) || "Tidak ada detail dari Google Gemini.";
    if (response.status === 401 || response.status === 403) {
      throw new Error(`API Key tidak valid atau belum memiliki akses ke model. Detail: ${detail}`);
    }
    if (response.status === 404) {
      throw new Error(`Model Gemini tidak ditemukan atau tidak tersedia untuk API Key ini. Periksa GEMINI_VISION_MODEL. Detail: ${detail}`);
    }
    if (response.status === 429) {
      throw new Error(`Batas penggunaan atau kuota Gemini tercapai. Coba lagi nanti. Detail: ${detail}`);
    }
    throw new Error(`Google Gemini gagal memproses gambar (HTTP ${response.status}). ${detail}`);
  }

  if (data?.status === "failed") {
    throw new Error(data?.error?.message || data?.error || "Proses Gemini gagal.");
  }
  return data;
}

function extractText(data: any): string {
  if (typeof data?.output_text === "string" && data.output_text.trim()) {
    return data.output_text.trim();
  }

  const collected: string[] = [];
  if (Array.isArray(data?.steps)) {
    for (const step of data.steps) {
      if (!Array.isArray(step?.content)) continue;
      for (const item of step.content) {
        if (item?.type === "text" && typeof item.text === "string") {
          collected.push(item.text);
        }
      }
    }
  }
  return collected.join("\n").trim();
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "API Key belum diatur. Tambahkan GEMINI_API_KEY pada Environment Variables Vercel." },
        { status: 500 }
      );
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Format permintaan tidak valid." }, { status: 400 });
    }

    const imageBase64 = String(body?.imageBase64 || "");
    const mimeType = String(body?.mimeType || "").toLowerCase();
    if (!imageBase64 || !ALLOWED_MIME.includes(mimeType)) {
      return NextResponse.json({ error: "Gambar tidak valid. Gunakan PNG, JPG, atau WEBP." }, { status: 400 });
    }
    if (imageBase64.length > MAX_BASE64_LENGTH) {
      return NextResponse.json({ error: "Ukuran gambar terlalu besar. Maksimal ukuran file adalah 3 MB." }, { status: 413 });
    }

    // Gemini 3.8 Flash supports multimodal image understanding through Interactions API.
    const model = (process.env.GEMINI_VISION_MODEL || "gemini-3.8-flash").trim();
    let response: Response;
    try {
      response = await fetch(GOOGLE_INTERACTIONS_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
          "Api-Revision": "2026-05-20"
        },
        body: JSON.stringify({
          model,
          input: [
            { type: "text", text: buildInstruction() },
            { type: "image", mime_type: mimeType, data: imageBase64 }
          ]
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(50_000)
      });
    } catch (error) {
      if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        return NextResponse.json({ error: "Waktu pemrosesan deskripsi habis. Coba lagi dengan gambar yang lebih kecil atau ulangi beberapa saat lagi." }, { status: 504 });
      }
      throw error;
    }

    const data = await readProviderResponse(response);
    const description = extractText(data);

    if (!description) {
      return NextResponse.json({ error: "Gemini tidak mengembalikan teks deskripsi. Coba lagi." }, { status: 502 });
    }
    if (hasForbiddenTerms(description) || !/\(gambar referensi\)/i.test(description)) {
      return NextResponse.json({
        error: "Hasil belum memenuhi aturan deskripsi MUJABOT. Silakan coba lagi dengan gambar yang lebih jelas."
      }, { status: 422 });
    }

    return NextResponse.json({ description }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Terjadi kesalahan saat memproses gambar.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

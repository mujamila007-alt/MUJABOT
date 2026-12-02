import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const ALLOWED_MIME = ["image/png", "image/jpeg", "image/webp"];
const MAX_BASE64_LENGTH = 4_200_000;
const GOOGLE_INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";
const DEFAULT_PRIMARY_MODEL = "gemini-3.8-flash";
const DEFAULT_FALLBACK_MODEL = "gemini-3.5-flash-lite";
const MODEL_TIMEOUT_MS = 12_000;
const MAX_ATTEMPTS_PER_MODEL = 2;
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);
const FALLBACK_STATUSES = new Set([404, ...RETRYABLE_STATUSES]);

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

class GeminiRequestError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GeminiRequestError";
    this.status = status;
  }
}

function hasForbiddenTerms(text: string) {
  return FORBIDDEN_OUTPUT.some((pattern) => pattern.test(text));
}

function buildInstruction(retry = false) {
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
${retry ? "\nTULIS ULANG DARI AWAL. Periksa setiap kata agar semua aturan di atas dipatuhi. Jika ragu, hilangkan detail tersebut." : ""}
`.trim();
}

function normalizeError(error: unknown): GeminiRequestError {
  if (error instanceof GeminiRequestError) return error;

  if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
    return new GeminiRequestError("Permintaan ke Gemini melewati batas waktu.", 504);
  }

  const message = error instanceof Error ? error.message : "Koneksi ke layanan Gemini gagal.";
  return new GeminiRequestError(message, 502);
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

async function callModel(apiKey: string, model: string, mimeType: string, imageBase64: string, retry = false) {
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
        // MUJABOT tidak perlu menyimpan riwayat interaksi; stateless requests
        // juga mengurangi overhead dan membuat fallback lebih ringan.
        store: false,
        input: [
          { type: "text", text: buildInstruction(retry) },
          { type: "image", mime_type: mimeType, data: imageBase64 }
        ]
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(MODEL_TIMEOUT_MS)
    });
  } catch (error) {
    throw normalizeError(error);
  }

  const raw = await response.text();
  let data: any = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    throw new GeminiRequestError(
      `Google Gemini mengirim respons yang tidak dapat dibaca (HTTP ${response.status}).`,
      response.status || 502
    );
  }

  if (!response.ok) {
    const detail = data?.error?.message || data?.message || raw.slice(0, 240) || "Tidak ada detail dari Google Gemini.";
    throw new GeminiRequestError(detail, response.status);
  }

  if (data?.status === "failed") {
    const detail = typeof data?.error === "string"
      ? data.error
      : data?.error?.message || "Proses Gemini gagal.";
    throw new GeminiRequestError(detail, 502);
  }

  const description = extractText(data);
  if (!description) {
    throw new GeminiRequestError("Gemini tidak mengembalikan teks deskripsi.", 502);
  }

  return description;
}

async function callWithRetryAndFallback(
  apiKey: string,
  primaryModel: string,
  fallbackModel: string,
  mimeType: string,
  imageBase64: string,
  retryInstruction = false
): Promise<{ description: string; model: string }> {
  const models = [...new Set([primaryModel, fallbackModel].map((model) => model.trim()).filter(Boolean))];
  let lastError = new GeminiRequestError("Gemini belum dapat memproses gambar.", 503);

  for (let modelIndex = 0; modelIndex < models.length; modelIndex++) {
    const model = models[modelIndex];

    for (let attempt = 0; attempt < MAX_ATTEMPTS_PER_MODEL; attempt++) {
      try {
        const description = await callModel(apiKey, model, mimeType, imageBase64, retryInstruction);
        return { description, model };
      } catch (error) {
        lastError = normalizeError(error);
        const canRetry = RETRYABLE_STATUSES.has(lastError.status);
        const hasAnotherAttempt = attempt < MAX_ATTEMPTS_PER_MODEL - 1;

        if (canRetry && hasAnotherAttempt) {
          // Exponential backoff singkat + jitter untuk menghindari request serentak.
          const delay = 650 * (2 ** attempt) + Math.floor(Math.random() * 350);
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }

        const hasFallback = modelIndex < models.length - 1;
        if (hasFallback && FALLBACK_STATUSES.has(lastError.status)) {
          break;
        }

        throw lastError;
      }
    }
  }

  throw lastError;
}

function publicErrorMessage(error: GeminiRequestError) {
  if (error.status === 503) {
    return "Google Gemini sedang mengalami lonjakan permintaan (HTTP 503). MUJABOT sudah mencoba ulang dan beralih ke model cadangan, tetapi layanan masih sibuk. Silakan coba lagi dalam 30–60 detik.";
  }
  if (error.status === 429) {
    return "Batas permintaan atau kuota Gemini sedang tercapai (HTTP 429). MUJABOT sudah mencoba model cadangan. Periksa kuota API atau coba lagi nanti.";
  }
  if (error.status === 504) {
    return "Gemini terlalu lama merespons. MUJABOT sudah membatasi waktu tunggu agar proses tidak menggantung. Silakan coba lagi.";
  }
  if (error.status >= 500) {
    return `Layanan Gemini belum dapat memproses gambar (HTTP ${error.status}). MUJABOT sudah mencoba ulang dan model cadangan. Silakan coba lagi nanti.`;
  }
  if (error.status === 404) {
    return `Model Gemini tidak ditemukan atau tidak tersedia untuk API Key ini. Periksa nama model utama dan cadangan. Detail: ${error.message}`;
  }
  if (error.status === 401 || error.status === 403) {
    return `API Key tidak valid atau belum memiliki akses ke model Gemini. Detail: ${error.message}`;
  }
  return error.message;
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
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

    const primaryModel = (process.env.GEMINI_VISION_MODEL || DEFAULT_PRIMARY_MODEL).trim();
    const fallbackModel = (process.env.GEMINI_VISION_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL).trim();

    const firstResult = await callWithRetryAndFallback(
      apiKey,
      primaryModel,
      fallbackModel,
      mimeType,
      imageBase64
    );

    let description = firstResult.description;
    if (hasForbiddenTerms(description) || !/\(gambar referensi\)/i.test(description)) {
      // Jika model utama menghasilkan teks yang tidak sesuai aturan, minta model
      // cadangan menulis ulang satu kali tanpa mengulang seluruh rangkaian retry.
      if (firstResult.model === primaryModel && fallbackModel !== primaryModel) {
        description = await callModel(apiKey, fallbackModel, mimeType, imageBase64, true);
      }
    }

    if (!description || hasForbiddenTerms(description) || !/\(gambar referensi\)/i.test(description)) {
      return NextResponse.json({
        error: "Hasil belum memenuhi aturan deskripsi MUJABOT. Silakan coba lagi dengan gambar yang lebih jelas."
      }, { status: 422 });
    }

    return NextResponse.json(
      { description },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const normalized = normalizeError(error);
    return NextResponse.json(
      { error: publicErrorMessage(normalized) },
      { status: normalized.status >= 400 && normalized.status <= 599 ? normalized.status : 502 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const ALLOWED_MIME = ["image/png", "image/jpeg", "image/webp"];
const ALLOWED_RATIOS = ["1:1", "16:9", "9:16", "4:3"];
const MAX_BASE64_LENGTH = 4_200_000;
const GOOGLE_INTERACTIONS_URL = "https://generativelanguage.googleapis.com/v1beta/interactions";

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
      throw new Error(`API Key tidak valid atau belum memiliki akses ke model gambar. Detail: ${detail}`);
    }
    if (response.status === 404) {
      throw new Error(`Model Nano Banana tidak ditemukan atau tidak tersedia untuk API Key ini. Periksa GEMINI_IMAGE_MODEL. Detail: ${detail}`);
    }
    if (response.status === 429) {
      throw new Error(`Batas penggunaan atau kuota Gemini tercapai. Coba lagi nanti. Detail: ${detail}`);
    }
    throw new Error(`Nano Banana gagal menghasilkan gambar (HTTP ${response.status}). ${detail}`);
  }

  if (data?.status === "failed") {
    throw new Error(data?.error?.message || data?.error || "Proses Nano Banana gagal.");
  }
  return data;
}

function extractImage(data: any): { data: string; mimeType: string } | null {
  const direct = data?.output_image;
  if (typeof direct?.data === "string" && direct.data.length > 0) {
    return { data: direct.data, mimeType: direct.mime_type || "image/jpeg" };
  }

  if (Array.isArray(data?.steps)) {
    for (const step of data.steps) {
      if (!Array.isArray(step?.content)) continue;
      for (const item of step.content) {
        if (item?.type === "image" && typeof item.data === "string" && item.data.length > 0) {
          return { data: item.data, mimeType: item.mime_type || "image/jpeg" };
        }
      }
    }
  }
  return null;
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
    const prompt = String(body?.prompt || "").trim();
    const aspectRatio = String(body?.aspectRatio || "1:1");

    if (!imageBase64 || !ALLOWED_MIME.includes(mimeType)) {
      return NextResponse.json({ error: "Gambar referensi tidak valid. Gunakan PNG, JPG, atau WEBP." }, { status: 400 });
    }
    if (imageBase64.length > MAX_BASE64_LENGTH) {
      return NextResponse.json({ error: "Ukuran gambar terlalu besar. Maksimal ukuran file adalah 3 MB." }, { status: 413 });
    }
    if (!prompt) {
      return NextResponse.json({ error: "Prompt belum diisi." }, { status: 400 });
    }
    if (prompt.length > 1200) {
      return NextResponse.json({ error: "Prompt maksimal 1.200 karakter." }, { status: 400 });
    }

    // Nano Banana 2 is officially exposed as gemini-3.1-flash-image.
    const model = (process.env.GEMINI_IMAGE_MODEL || "gemini-3.1-flash-image").trim();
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
            {
              type: "text",
              text: `Gunakan gambar yang saya unggah sebagai gambar referensi utama. Buat hasil image-to-image berdasarkan instruksi berikut. Pertahankan elemen yang tidak diminta untuk diubah. Instruksi: ${prompt}`
            },
            { type: "image", mime_type: mimeType, data: imageBase64 }
          ],
          response_format: {
            type: "image",
            mime_type: "image/jpeg",
            aspect_ratio: ALLOWED_RATIOS.includes(aspectRatio) ? aspectRatio : "1:1",
            image_size: "1K"
          }
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(55_000)
      });
    } catch (error) {
      if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        return NextResponse.json({ error: "Waktu pembuatan gambar habis. Coba lagi atau gunakan prompt yang lebih sederhana." }, { status: 504 });
      }
      throw error;
    }

    const data = await readProviderResponse(response);
    const generated = extractImage(data);
    if (!generated) {
      const outputText = typeof data?.output_text === "string" ? data.output_text : "";
      return NextResponse.json({
        error: outputText
          ? `Nano Banana tidak mengembalikan gambar. Respons model: ${outputText.slice(0, 300)}`
          : "Respons Nano Banana tidak berisi gambar. Periksa akses model pada API Key atau coba ubah prompt."
      }, { status: 502 });
    }

    const safeMime = ["image/png", "image/jpeg", "image/webp"].includes(generated.mimeType)
      ? generated.mimeType
      : "image/jpeg";

    return NextResponse.json(
      { imageDataUrl: `data:${safeMime};base64,${generated.data}` },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Terjadi kesalahan saat menghasilkan gambar.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

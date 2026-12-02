import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const ALLOWED_MIME = ["image/png", "image/jpeg", "image/webp"];
const ALLOWED_RATIOS = ["1:1", "16:9", "9:16", "4:3"];

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "API key belum diatur. Tambahkan GEMINI_API_KEY ke file .env.local." }, { status: 500 });
    }

    const body = await request.json();
    const imageBase64 = String(body.imageBase64 || "");
    const mimeType = String(body.mimeType || "");
    const prompt = String(body.prompt || "").trim();
    const aspectRatio = String(body.aspectRatio || "1:1");

    if (!imageBase64 || !ALLOWED_MIME.includes(mimeType)) {
      return NextResponse.json({ error: "Gambar referensi tidak valid. Gunakan PNG, JPG, atau WEBP." }, { status: 400 });
    }
    if (!prompt) {
      return NextResponse.json({ error: "Prompt belum diisi." }, { status: 400 });
    }
    if (prompt.length > 1200) {
      return NextResponse.json({ error: "Prompt maksimal 1.200 karakter." }, { status: 400 });
    }

    const model = process.env.GEMINI_IMAGE_MODEL || "gemini-nano-banana-2.1";
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
        "Api-Revision": "2026-05-20"
      },
      body: JSON.stringify({
        model,
        input: [
          { type: "image", mime_type: mimeType, data: imageBase64 },
          {
            type: "text",
            text: `Gunakan gambar yang saya unggah sebagai gambar referensi utama. Buat hasil image-to-image berdasarkan instruksi berikut. Pertahankan elemen yang tidak diminta untuk diubah. Instruksi: ${prompt}`
          }
        ],
        response_format: {
          type: "image",
          aspect_ratio: ALLOWED_RATIOS.includes(aspectRatio) ? aspectRatio : "1:1",
          image_size: "1K"
        }
      }),
      cache: "no-store"
    });

    const data = await response.json();
    if (!response.ok) {
      const apiMessage = data?.error?.message || data?.message || "Nano Banana gagal menghasilkan gambar.";
      return NextResponse.json({ error: apiMessage }, { status: response.status });
    }

    let imageData = data?.output_image?.data || "";
    let outputMime = data?.output_image?.mime_type || "image/png";

    if (!imageData && Array.isArray(data?.steps)) {
      for (const step of data.steps) {
        for (const content of step.content || []) {
          if (content.type === "image" && content.data) {
            imageData = content.data;
            outputMime = content.mime_type || "image/png";
            break;
          }
        }
        if (imageData) break;
      }
    }

    if (!imageData) {
      return NextResponse.json({ error: "Respons Nano Banana tidak berisi gambar. Coba ubah prompt atau periksa akses model pada API key." }, { status: 502 });
    }

    return NextResponse.json({ imageDataUrl: `data:${outputMime};base64,${imageData}` });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Terjadi kesalahan saat menghasilkan gambar.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

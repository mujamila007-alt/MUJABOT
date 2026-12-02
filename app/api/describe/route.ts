
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;

type GeminiError = Error & { status?: number };

const FORBIDDEN_OUTPUT = [
  /\betnis\b/i, /\bsuku\b/i, /\bras\b/i,
  /\brambut\b/i, /\bhair\b/i, /\bgaya rambut\b/i,
  /\bwarna rambut\b/i, /\bkumis\b/i,
  /\bjanggut\b/i, /\bjenggot\b/i,
  /\bbeard\b/i, /\bmoustache\b/i, /\bmustache\b/i,
  /\bwajah\b/i, /\bface\b/i, /\bkepala\b/i,
  /\bhead\b/i, /\bmata\b/i, /\beyes?\b/i,
  /\bhidung\b/i, /\bnose\b/i, /\bmulut\b/i,
  /\bmouth\b/i, /\bbibir\b/i, /\blips?\b/i,
  /\balis\b/i, /\beyebrows?\b/i,
  /\btelinga\b/i, /\bears?\b/i,
  /\bpipi\b/i, /\bcheeks?\b/i,
  /\bdahi\b/i, /\bforehead\b/i,
  /\bdagu\b/i, /\bchin\b/i,
  /\brahang\b/i, /\bjaw\b/i,
  /\bkulit\b/i, /\bcomplexion\b/i
];

function hasForbiddenTerms(text: string) {
  return FORBIDDEN_OUTPUT.some(pattern => pattern.test(text));
}

function buildInstruction(retry = false) {
  return `
Kamu adalah sistem pendeskripsi gambar profesional dalam Bahasa Indonesia.

ATURAN WAJIB:
1. Langsung mulai dengan subjek. Jangan memakai kata pembuka.
2. Tepat setelah subjek utama, tulis "(gambar referensi)".
3. Jelaskan gender atau jenis objek, pose, posisi tubuh,
aktivitas, pakaian tubuh, aksesori tubuh selain kepala,
benda yang dibawa, latar, pencahayaan, dan komposisi.
4. DILARANG mendeskripsikan bagian tubuh dari leher ke atas.
5. DILARANG menyebut etnis, suku, ras, rambut,
gaya rambut, warna rambut, kumis, janggut, jenggot,
bentuk wajah, mata, hidung, mulut, bibir, alis,
telinga, kulit, dan ciri fisik kepala.
6. Pengecualian hanya ekspresi umum seperti tersenyum,
gembira, serius, atau terkejut.
7. Jangan mengarang detail yang tidak terlihat.
8. Gunakan satu paragraf Bahasa Indonesia.

${retry ? "TULIS ULANG. Periksa seluruh larangan sebelum menjawab." : ""}
`.trim();
}

const sleep = (ms: number) =>
  new Promise(resolve => setTimeout(resolve, ms));

async function callModel(
  model: string,
  imageBase64: string,
  mimeType: string,
  retry: boolean
) {
  const apiKey = process.env.GEMINI_API_KEY!;

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        contents: [{
          role: "user",
          parts: [
            { text: buildInstruction(retry) },
            {
              inline_data: {
                mime_type: mimeType,
                data: imageBase64
              }
            }
          ]
        }],
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 900
        }
      }),
      cache: "no-store"
    }
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(
      data?.error?.message || `Gemini API error ${response.status}`
    ) as GeminiError;

    error.status = response.status;
    throw error;
  }

  return (data?.candidates?.[0]?.content?.parts || [])
    .map((part: { text?: string }) => part.text || "")
    .join("\n")
    .trim();
}

async function callWithRetry(
  imageBase64: string,
  mimeType: string,
  retry: boolean
) {
  const primary =
    process.env.GEMINI_VISION_MODEL || "gemini-3.8-flash";

  const models = [...new Set([primary, "gemini-3.6-flash"])];
  let lastError: unknown;

  for (const model of models) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await callModel(
          model,
          imageBase64,
          mimeType,
          retry
        );
      } catch (error) {
        lastError = error;

        const status = (error as GeminiError).status;
        const temporary = [429, 500, 502, 503, 504]
          .includes(status || 0);

        if (!temporary) throw error;

        if (attempt < 2) {
          await sleep(1000 * Math.pow(2, attempt));
        }
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Semua model Gemini sedang tidak tersedia.");
}

export async function POST(request: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return NextResponse.json(
        { error: "GEMINI_API_KEY belum dikonfigurasi." },
        { status: 500 }
      );
    }

    const body = await request.json();

    const imageBase64 = String(body.imageBase64 || "");
    const mimeType = String(body.mimeType || "");

    if (
      !imageBase64 ||
      !["image/png", "image/jpeg", "image/webp"].includes(mimeType)
    ) {
      return NextResponse.json(
        { error: "Gambar tidak valid." },
        { status: 400 }
      );
    }

    let description = await callWithRetry(
      imageBase64,
      mimeType,
      false
    );

    if (!description) {
      return NextResponse.json(
        { error: "Model tidak menghasilkan deskripsi." },
        { status: 502 }
      );
    }

    if (
      hasForbiddenTerms(description) ||
      !/\(gambar referensi\)/i.test(description)
    ) {
      description = await callWithRetry(
        imageBase64,
        mimeType,
        true
      );
    }

    if (
      !description ||
      hasForbiddenTerms(description) ||
      !/\(gambar referensi\)/i.test(description)
    ) {
      return NextResponse.json(
        {
          error: "Hasil belum memenuhi aturan deskripsi MUJABOT."
        },
        { status: 422 }
      );
    }

    return NextResponse.json({ description });

  } catch (error) {
    const err = error as GeminiError;

    return NextResponse.json(
      {
        error: err.message || "Terjadi kesalahan saat memproses gambar."
      },
      {
        status: err.status === 503 ? 503 : 500
      }
    );
  }
}

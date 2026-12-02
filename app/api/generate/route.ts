import { NextRequest, NextResponse } from "next/server";
import sharp from "sharp";

export const runtime = "nodejs";
export const maxDuration = 60;

const ALLOWED_MIME = ["image/png", "image/jpeg", "image/webp"];
const ALLOWED_RATIOS = ["1:1", "16:9", "9:16", "4:3"];
const MAX_BASE64_LENGTH = 4_200_000;
const DEFAULT_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const LEGACY_PRIVATE_MODEL = "@cf/runwayml/stable-diffusion-v1-5-img2img";
const CLOUDFLARE_API_BASE = "https://api.cloudflare.com/client/v4/accounts";
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 5;
const requestBuckets = new Map<string, { count: number; resetAt: number }>();

// Best-effort per-instance limit to discourage accidental rapid repeat requests.
// For a public launch, combine this with Turnstile and a shared rate-limit store.
function isRateLimited(request: NextRequest) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const ip = forwardedFor?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
  const now = Date.now();
  if (requestBuckets.size > 5000) {
    for (const [key, value] of requestBuckets) {
      if (now >= value.resetAt) requestBuckets.delete(key);
    }
  }
  const bucket = requestBuckets.get(ip);

  if (!bucket || now >= bucket.resetAt) {
    requestBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }
  if (bucket.count >= RATE_LIMIT_MAX_REQUESTS) return true;
  bucket.count += 1;
  return false;
}

function dimensionsForRatio(ratio: string) {
  // FLUX.2 Klein 4B accepts output dimensions from 256 to 1920 pixels.
  switch (ratio) {
    case "16:9": return { width: 1280, height: 720 };
    case "9:16": return { width: 720, height: 1280 };
    case "4:3": return { width: 1024, height: 768 };
    default: return { width: 1024, height: 1024 };
  }
}

function detectImageMime(bytes: Buffer, fallback = "image/png") {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return "image/png";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
  return fallback;
}

function extractBase64(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const trimmed = value.trim();
  const match = trimmed.match(/^data:image\/(?:png|jpeg|jpg|webp);base64,([\s\S]+)$/i);
  const base64 = match ? match[1] : trimmed;
  return /^[A-Za-z0-9+/]+={0,2}$/.test(base64) ? base64 : null;
}

async function readCloudflareError(response: Response) {
  const raw = await response.text();
  let detail = raw.slice(0, 500);
  try {
    const payload = raw ? JSON.parse(raw) : {};
    const errors = Array.isArray(payload?.errors)
      ? payload.errors.map((item: any) => item?.message).filter(Boolean).join("; ")
      : "";
    detail = errors || payload?.error?.message || payload?.message || detail;
  } catch {
    // Keep the provider's plain-text error when it is not JSON.
  }

  if (response.status === 401) {
    return { status: 503, message: "Token Cloudflare tidak valid. Periksa CLOUDFLARE_API_TOKEN di Vercel." };
  }
  if (response.status === 403) {
    if (/not allowed to access this model/i.test(detail)) {
      return {
        status: 503,
        message: `Model gambar yang dipilih tidak diizinkan untuk akun Cloudflare ini. MUJABOT sudah disiapkan memakai model publik ${DEFAULT_MODEL}. Perbarui CLOUDFLARE_IMAGE_MODEL di Vercel dan deploy ulang. Detail: ${detail}`
      };
    }
    if (/workers paid plan/i.test(detail)) {
      return { status: 503, message: `Model Cloudflare ini membutuhkan Workers Paid. Pilih model yang didukung Free Tier. Detail: ${detail}` };
    }
    return { status: 503, message: `Cloudflare menolak akses Workers AI. Periksa izin token Workers AI Read/Write dan akses model pada akun. Detail: ${detail}` };
  }
  if (response.status === 404) {
    return { status: 503, message: `Model image-to-image tidak ditemukan. Periksa CLOUDFLARE_IMAGE_MODEL. Detail: ${detail}` };
  }
  if (response.status === 429) {
    return { status: 429, message: `Batas penggunaan Cloudflare Workers AI tercapai. Coba lagi setelah kuota harian direset atau periksa dashboard Cloudflare. Detail: ${detail}` };
  }
  if (response.status >= 500) {
    return { status: 502, message: `Layanan gambar Cloudflare sedang bermasalah. Coba lagi beberapa saat. Detail: ${detail}` };
  }
  return { status: 502, message: `Cloudflare gagal memproses gambar (HTTP ${response.status}). ${detail}` };
}

async function extractCloudflareImage(response: Response): Promise<{ data: string; mimeType: string } | null> {
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  const bytes = Buffer.from(await response.arrayBuffer());
  if (!bytes.length) return null;

  // Image models normally return raw image bytes. Detect the file signature as
  // well, in case an intermediary labels the response as application/json.
  const detectedMime = detectImageMime(bytes, "application/octet-stream");
  if (contentType.startsWith("image/") || contentType === "application/octet-stream" || detectedMime !== "application/octet-stream") {
    const mimeType = detectedMime !== "application/octet-stream"
      ? detectedMime
      : (contentType.startsWith("image/") ? contentType.split(";")[0] : "image/png");
    return { data: bytes.toString("base64"), mimeType };
  }

  // Also accept the JSON envelope used by some Cloudflare API response paths.
  let payload: any;
  try {
    payload = JSON.parse(bytes.toString("utf8"));
  } catch {
    return null;
  }

  const candidates = [
    payload?.result,
    payload?.result?.image,
    payload?.result?.output,
    payload?.image,
    payload?.output,
  ];
  for (const candidate of candidates) {
    const base64 = extractBase64(candidate);
    if (base64) {
      const imageBytes = Buffer.from(base64, "base64");
      return { data: base64, mimeType: detectImageMime(imageBytes, "image/png") };
    }
  }
  const errors = Array.isArray(payload?.errors)
    ? payload.errors.map((item: any) => item?.message).filter(Boolean).join("; ")
    : "";
  if (errors) throw new Error(errors);

  return null;
}

export async function POST(request: NextRequest) {
  try {
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
    const apiToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
    const configuredModel = process.env.CLOUDFLARE_IMAGE_MODEL?.trim();
    // Abaikan ID lama yang menyebabkan HTTP 403 (private model) agar konfigurasi
    // Vercel yang tertinggal tidak terus memanggil model yang tidak dapat diakses.
    const model = !configuredModel || configuredModel === LEGACY_PRIVATE_MODEL
      ? DEFAULT_MODEL
      : configuredModel;

    if (!accountId || !apiToken) {
      return NextResponse.json(
        { error: "Generate gambar gratis belum dikonfigurasi. Tambahkan CLOUDFLARE_ACCOUNT_ID dan CLOUDFLARE_API_TOKEN pada Environment Variables Vercel." },
        { status: 503 }
      );
    }

    if (isRateLimited(request)) {
      return NextResponse.json(
        { error: "Terlalu banyak permintaan generate dari jaringan ini. Tunggu sekitar satu menit sebelum mencoba lagi." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    let body: any;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: "Format permintaan tidak valid." }, { status: 400 });
    }

    const imageBase64 = String(body?.imageBase64 || "").replace(/^data:image\/(?:png|jpeg|jpg|webp);base64,/i, "");
    const mimeType = String(body?.mimeType || "").toLowerCase();
    const prompt = String(body?.prompt || "").trim();
    const aspectRatio = String(body?.aspectRatio || "1:1");

    if (!imageBase64 || !ALLOWED_MIME.includes(mimeType) || !/^[A-Za-z0-9+/]+={0,2}$/.test(imageBase64)) {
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

    const { width, height } = dimensionsForRatio(ALLOWED_RATIOS.includes(aspectRatio) ? aspectRatio : "1:1");
    const endpoint = `${CLOUDFLARE_API_BASE}/${encodeURIComponent(accountId)}/ai/run/${model}`;

    // FLUX.2 Klein 4B requires multipart/form-data. Reference images must be
    // smaller than 512x512, so normalize orientation and resize on the server.
    let referenceImage: Buffer;
    try {
      const sourceBytes = Buffer.from(imageBase64, "base64");
      referenceImage = await sharp(sourceBytes, { failOn: "error" })
        .rotate()
        .resize({ width: 511, height: 511, fit: "inside", withoutEnlargement: true })
        .png()
        .toBuffer();
    } catch {
      return NextResponse.json(
        { error: "Gambar referensi tidak dapat dibaca. Coba unggah ulang gambar PNG, JPG, atau WEBP." },
        { status: 400 }
      );
    }

    const form = new FormData();
    form.set(
      "prompt",
      `Use image 0 as the visual reference. Edit or recreate it according to these instructions. Preserve the main subject and important composition unless the instruction asks to change them. User instruction: ${prompt}`
    );
    form.set("input_image_0", new Blob([new Uint8Array(referenceImage)], { type: "image/png" }), "reference.png");
    form.set("width", String(width));
    form.set("height", String(height));

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${apiToken}`,
          "Accept": "application/json, image/png"
        },
        body: form,
        cache: "no-store",
        signal: AbortSignal.timeout(55_000)
      });
    } catch (error) {
      if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        return NextResponse.json({ error: "Pembuatan gambar membutuhkan waktu terlalu lama. Coba lagi dengan prompt atau gambar yang lebih sederhana." }, { status: 504 });
      }
      throw error;
    }

    if (!response.ok) {
      const providerError = await readCloudflareError(response);
      return NextResponse.json({ error: providerError.message }, { status: providerError.status });
    }

    let generated: { data: string; mimeType: string } | null;
    try {
      generated = await extractCloudflareImage(response);
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Respons tidak dapat dibaca.";
      return NextResponse.json({ error: `Cloudflare mengembalikan error saat membuat gambar. ${detail}` }, { status: 502 });
    }

    if (!generated || generated.data.length < 1000) {
      return NextResponse.json({ error: "Model gambar tidak mengembalikan file gambar yang valid. Coba ulangi dengan prompt yang lebih sederhana." }, { status: 502 });
    }

    return NextResponse.json(
      { imageDataUrl: `data:${generated.mimeType};base64,${generated.data}` },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Terjadi kesalahan saat menghasilkan gambar.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

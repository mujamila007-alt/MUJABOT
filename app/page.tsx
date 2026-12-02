"use client";

import { ChangeEvent, DragEvent, ClipboardEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine, ArrowUpRight, Check, ChevronDown, Clipboard, FileImage,
  ImagePlus, LoaderCircle, Maximize2, MessageSquareText, Sparkles, WandSparkles,
  X, Zap
} from "lucide-react";

type Tab = "describe" | "generate";
type ImageFile = { file: File; url: string; base64: string; mimeType: string };

const MAX_BYTES = 3 * 1024 * 1024;
const ALLOWED = ["image/png", "image/jpeg", "image/webp"];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      resolve(result.split(",")[1] || "");
    };
    reader.onerror = () => reject(new Error("Gagal membaca gambar."));
    reader.readAsDataURL(file);
  });
}

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type ApiPayload = {
  error?: string;
  description?: string;
  imageDataUrl?: string;
};

async function readApiResponse(response: Response): Promise<ApiPayload> {
  const raw = await response.text();
  let data: ApiPayload;

  try {
    data = raw ? (JSON.parse(raw) as ApiPayload) : {};
  } catch {
    const detail = raw.trim().slice(0, 400);
    throw new Error(detail || `Server mengirim respons tidak valid (HTTP ${response.status}).`);
  }

  if (!response.ok) {
    throw new Error(data.error || `Permintaan gagal (HTTP ${response.status}).`);
  }

  return data;
}

export default function Home() {
  const [tab, setTab] = useState<Tab>("describe");
  const [image, setImage] = useState<ImageFile | null>(null);
  const [description, setDescription] = useState("");
  const [prompt, setPrompt] = useState("");
  const [generated, setGenerated] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [ratio, setRatio] = useState("1:1");
  const fileRef = useRef<HTMLInputElement>(null);

  const setImageFromFile = useCallback(async (file?: File) => {
    if (!file) return;
    if (!ALLOWED.includes(file.type)) {
      setNotice("Format gambar harus PNG, JPG, atau WEBP.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setNotice("Ukuran gambar maksimal 3 MB agar kompatibel dengan batas upload Vercel.");
      return;
    }
    try {
      const base64 = await fileToBase64(file);
      setImage({ file, url: URL.createObjectURL(file), base64, mimeType: file.type });
      setNotice("Gambar siap digunakan.");
      setDescription("");
      setGenerated("");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Gagal memuat gambar.");
    }
  }, []);

  const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
    void setImageFromFile(event.target.files?.[0]);
    event.target.value = "";
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    void setImageFromFile(event.dataTransfer.files?.[0]);
  };

  const handlePaste = useCallback((event: ClipboardEvent | globalThis.ClipboardEvent) => {
    const items = "clipboardData" in event ? event.clipboardData?.items : undefined;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) {
          event.preventDefault();
          void setImageFromFile(file);
          setNotice("Gambar dari clipboard berhasil ditempel.");
          return;
        }
      }
    }
  }, [setImageFromFile]);

  useEffect(() => {
    const listener = (event: globalThis.ClipboardEvent) => handlePaste(event);
    window.addEventListener("paste", listener);
    return () => window.removeEventListener("paste", listener);
  }, [handlePaste]);

  useEffect(() => {
    return () => {
      if (image?.url) URL.revokeObjectURL(image.url);
    };
  }, [image]);

  const describe = async () => {
    if (!image) return setNotice("Pilih gambar terlebih dahulu.");
    setBusy(true);
    setNotice("");
    setDescription("");
    try {
      const response = await fetch("/api/describe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: image.base64, mimeType: image.mimeType })
      });
      const data = await readApiResponse(response);
      if (!data.description) throw new Error("Server tidak mengirim hasil deskripsi.");
      setDescription(data.description);
      setNotice("Deskripsi berhasil dibuat.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setBusy(false);
    }
  };

  const generate = async () => {
    if (!image) return setNotice("Tambahkan gambar referensi terlebih dahulu.");
    if (!prompt.trim()) return setNotice("Tuliskan prompt gambar terlebih dahulu.");
    setBusy(true);
    setNotice("");
    setGenerated("");
    try {
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: image.base64,
          mimeType: image.mimeType,
          prompt: prompt.trim(),
          aspectRatio: ratio
        })
      });
      const data = await readApiResponse(response);
      if (!data.imageDataUrl) throw new Error("Server tidak mengirim hasil gambar.");
      setGenerated(data.imageDataUrl);
      setNotice("Gambar berhasil dihasilkan.");
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Terjadi kesalahan.");
    } finally {
      setBusy(false);
    }
  };

  const copyDescription = async () => {
    if (!description) return;
    await navigator.clipboard.writeText(description);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const removeImage = () => {
    if (image?.url) URL.revokeObjectURL(image.url);
    setImage(null);
    setDescription("");
    setGenerated("");
    setNotice("");
  };

  const dropzone = (
    <div
      className={`dropzone ${image ? "has-image" : ""}`}
      onClick={() => fileRef.current?.click()}
      onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add("dragging"); }}
      onDragLeave={(e) => e.currentTarget.classList.remove("dragging")}
      onDrop={(e) => { e.currentTarget.classList.remove("dragging"); handleDrop(e); }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") fileRef.current?.click(); }}
    >
      {image ? (
        <>
          <img className="source-preview" src={image.url} alt="Gambar referensi" />
          <div className="image-overlay">
            <span className="file-pill"><FileImage size={13} /> {image.file.name}</span>
            <button className="remove-image" type="button" onClick={(e) => { e.stopPropagation(); removeImage(); }} aria-label="Hapus gambar"><X size={16} /></button>
          </div>
        </>
      ) : (
        <div className="drop-content">
          <div className="upload-icon"><ImagePlus size={24} /></div>
          <strong>Letakkan gambar di sini</strong>
          <span>atau klik untuk memilih file</span>
          <div className="upload-actions">
            <span><ArrowUpRight size={13} /> Upload gambar</span>
            <span><Clipboard size={13} /> Paste Ctrl + V</span>
          </div>
          <small>PNG, JPG, WEBP · Maks. 3 MB</small>
        </div>
      )}
    </div>
  );

  return (
    <main className="app-shell">
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <header className="topbar">
        <a className="brand" href="/" aria-label="MUJABOT Home">
          <span className="brand-mark"><Sparkles size={19} /></span>
          <span className="brand-word">MUJA<span>BOT</span></span>
        </a>
        <div className="topbar-right">
          <span className="system-status"><i /> SYSTEM ONLINE</span>
          <span className="topbar-divider" />
          <span className="version-label">AI IMAGE STUDIO <b>V1.0</b></span>
        </div>
      </header>

      <section className="hero">
        <div className="eyebrow"><span className="eyebrow-line" /> CREATIVE AI WORKSPACE</div>
        <h1>Bring your images<br /><span>to life.</span></h1>
        <p>Deskripsikan detail visual atau ubah gambar referensi menjadi kreasi baru.</p>
      </section>

      <section className="workspace">
        <div className="tabbar">
          <button className={`tab ${tab === "describe" ? "active" : ""}`} onClick={() => { setTab("describe"); setNotice(""); }}>
            <MessageSquareText size={16} /> Deskripsi Gambar
          </button>
          <button className={`tab ${tab === "generate" ? "active" : ""}`} onClick={() => { setTab("generate"); setNotice(""); }}>
            <WandSparkles size={16} /> Generate Gambar
            <span className="tab-new">AI</span>
          </button>
        </div>

        {tab === "describe" ? (
          <div className="panel-grid">
            <section className="panel input-panel">
              <div className="panel-heading">
                <div><span className="step-label">01 / INPUT</span><h2>Upload gambar</h2></div>
                <span className="panel-icon"><ImagePlus size={17} /></span>
              </div>
              {dropzone}
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={handleInput} />
              <div className="privacy-note"><span className="privacy-dot" /> Gambar diproses untuk permintaan ini.</div>
              <button className="primary-button" onClick={describe} disabled={busy || !image}>
                {busy ? <><LoaderCircle className="spin" size={17} /> Menganalisis...</> : <><Sparkles size={17} /> Buat Deskripsi <ArrowUpRight size={15} /></>}
              </button>
            </section>

            <section className="panel output-panel">
              <div className="panel-heading">
                <div><span className="step-label">02 / OUTPUT</span><h2>Hasil deskripsi</h2></div>
                <span className="output-state">{description ? "READY" : "WAITING"}</span>
              </div>
              <div className={`description-output ${description ? "filled" : ""}`}>
                {description ? <p>{description}</p> : <div className="empty-state"><div className="empty-orbit"><MessageSquareText size={22} /></div><strong>Deskripsi akan muncul di sini</strong><span>Unggah gambar, lalu tekan tombol Buat Deskripsi.</span></div>}
              </div>
              <div className="output-footer">
                <span className="output-hint">FORMAT: DETAIL VISUAL · TANPA DESKRIPSI KEPALA</span>
                <button className="copy-button" onClick={copyDescription} disabled={!description}>
                  {copied ? <Check size={14} /> : <Clipboard size={14} />} {copied ? "Tersalin" : "Salin"}
                </button>
              </div>
            </section>
          </div>
        ) : (
          <div className="panel-grid generate-grid">
            <section className="panel input-panel">
              <div className="panel-heading">
                <div><span className="step-label">01 / REFERENCE</span><h2>Gambar referensi</h2></div>
                <span className="panel-icon"><ImagePlus size={17} /></span>
              </div>
              {dropzone}
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={handleInput} />
              <div className="prompt-label"><label htmlFor="prompt">02 / PROMPT INSTRUKSI</label><span>{prompt.length}/1200</span></div>
              <textarea id="prompt" maxLength={1200} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Jelaskan perubahan atau gambar yang ingin dibuat...&#10;&#10;Contoh: Ubah suasana menjadi studio minimalis dengan pencahayaan sinematik, pertahankan objek utama dan komposisi gambar." />
              <div className="prompt-options">
                <label htmlFor="ratio">Rasio gambar</label>
                <div className="select-wrap">
                  <select id="ratio" value={ratio} onChange={(e) => setRatio(e.target.value)}>
                    <option value="1:1">1:1 · Square</option>
                    <option value="16:9">16:9 · Landscape</option>
                    <option value="9:16">9:16 · Portrait</option>
                    <option value="4:3">4:3 · Classic</option>
                  </select><ChevronDown size={14} />
                </div>
              </div>
              <button className="primary-button" onClick={generate} disabled={busy || !image || !prompt.trim()}>
                {busy ? <><LoaderCircle className="spin" size={17} /> Generating...</> : <><Zap size={17} /> Generate Gambar Gratis <ArrowUpRight size={15} /></>}
              </button>
              <div className="model-note"><span className="model-pulse" /> POWERED BY CLOUDFLARE WORKERS AI · FREE TIER</div>
            </section>

            <section className="panel output-panel generation-output">
              <div className="panel-heading">
                <div><span className="step-label">03 / RESULT</span><h2>Hasil gambar</h2></div>
                {generated && <div className="result-actions">
                  <button title="Preview gambar" onClick={() => setPreviewOpen(true)}><Maximize2 size={15} /></button>
                  <a title="Download gambar" href={generated} download="mujabot-generated.png"><ArrowDownToLine size={16} /></a>
                </div>}
              </div>
              <div className={`generated-canvas ${generated ? "has-result" : ""}`}>
                {generated ? <img src={generated} alt="Hasil gambar dari MUJABOT" /> : <div className="empty-state"><div className="empty-orbit"><WandSparkles size={22} /></div><strong>Hasil kreasi tampil di sini</strong><span>Masukkan gambar dan prompt untuk memulai.</span><div className="canvas-grid" /></div>}
              </div>
              <div className="output-footer">
                <span className="output-hint">IMAGE TO IMAGE · STABLE DIFFUSION 1.5</span>
                <span className="secure-label"><i /> SECURE REQUEST</span>
              </div>
            </section>
          </div>
        )}

        {notice && <div className={`notice ${notice.includes("berhasil") || notice.includes("siap") ? "success" : ""}`} role="status">{notice}</div>}
      </section>

      <footer className="footer">
        <span>© 2026 MUJABOT STUDIO</span>
        <span className="footer-center"><i /> BUILT FOR VISUAL THINKERS</span>
        <span>DESIGNED TO CREATE <Sparkles size={12} /></span>
      </footer>

      {previewOpen && generated && (
        <div className="modal-backdrop" onClick={() => setPreviewOpen(false)}>
          <div className="preview-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header"><span>PREVIEW HASIL</span><button onClick={() => setPreviewOpen(false)}><X size={18} /></button></div>
            <img src={generated} alt="Preview hasil gambar" />
            <a className="modal-download" href={generated} download="mujabot-generated.png"><ArrowDownToLine size={16} /> Download gambar</a>
          </div>
        </div>
      )}
    </main>
  );
}

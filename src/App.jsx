import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  AudioLines, ArrowDownToLine, ArrowLeft, ArrowRight, Check, CheckCircle2,
  ChevronDown, Clipboard, Copy, Download, Eye, EyeOff, FileImage, ImagePlus,
  KeyRound, Layers, LoaderCircle, Menu, MessageSquareText, Mic2, Plus, RefreshCw,
  ScanText, Settings, ShieldCheck, Sparkles, Trash2, Upload, Volume2, X,
  Zap, WandSparkles, XCircle, Video, Film,
} from 'lucide-react';
import {
  generateAutoScript, generateDescription, generateElevenLabsSpeech,
  generateGeminiSpeech, generateImage, planPoses, testElevenLabsKey, testGeminiKey,
} from './lib/gemini.js';
import { createObjectUrl, downloadBlob, pcmToWavBlob, revokeObjectUrl } from './lib/audio.js';
import { compressReferenceImage as compressReferenceImageForVideo, generateImageWithProvider } from './lib/imageProviders.js';
import { generateNoxbaiDescription, planNoxbaiPoses, generateNoxbaiScript, testNoxbaiKey } from './lib/noxbai.js';

const STORAGE = {
  gemini: 'gemini_api_key',
  noxbai: 'noxbai_api_key',
  noxbaiModel: 'noxbai_model',
  eleven: 'elevenlabs_api_key',
  voices: 'elevenlabs_custom_voices',
  prefs: 'mujabot_preferences',
};

const NAV_ITEMS = [
  { id: 'description', label: 'App Deskripsi', subtitle: 'Image to prompt', icon: ScanText },
  { id: 'generate', label: 'App Generate Gambar', subtitle: 'Image synthesis', icon: ImagePlus },
  { id: 'pose', label: 'App Studio Pose', subtitle: 'Multi-angle studio', icon: Layers },
  { id: 'tts', label: 'App TTS', subtitle: 'Voice studio', icon: AudioLines },
  { id: 'video', label: 'App Generate Video', subtitle: 'AI video studio', icon: Video },
];

const IMAGE_MODELS = {
  gemini: [
    { id: 'gemini-3.1-flash-image-preview', label: 'Gemini 3.1 Flash Image', note: 'Nano Banana 2 · cepat · sekitar $0.067/gambar 1K' },
    { id: 'gemini-3-pro-image-preview', label: 'Gemini 3 Pro Image', note: 'Nano Banana Pro · kualitas tinggi · sekitar $0.134/gambar 1K' },
  ],
  fal: [
    { id: 'blackforestlabs/flux-3/klein', label: 'FLUX.3 Klein', note: 'Text-to-image & image editing · sekitar $0.009/gambar 1K' },
  ],
  replicate: [
    { id: 'black-forest-labs/flux-schnell', label: 'FLUX Schnell', note: 'Text-to-image · sekitar $0.003/gambar' },
    { id: 'black-forest-labs/flux-kontext-pro', label: 'FLUX Kontext Pro', note: 'Image-to-image · sekitar $0.04/gambar' },
  ],
  huggingface: [
    { id: 'black-forest-labs/FLUX.1-schnell', label: 'FLUX.1 Schnell · Teks ke Gambar', note: 'Text-to-image · cepat; tidak memakai foto referensi.' },
    { id: 'black-forest-labs/FLUX.2-dev', label: 'FLUX.2 Dev · Teks + Foto Referensi', note: 'Text-to-image dan image editing · lisensi non-komersial; periksa syarat model.' },
  ],
  nexabot: [
    { id: 'nano_banana_pro_2_1', label: 'Nano Banana Pro 2.1 · Referensi', note: 'Text-to-image & image editing · hingga 10 foto referensi · proses sinkron 30–60 detik' },
    { id: 'omni_flash_img', label: 'Omni Flash 1.2 · Image (alternatif)', note: 'Text-to-image tanpa foto referensi · antrean async · hasil JPG' },
  ],
  // NexRouter model IDs are loaded from its /v1/models endpoint. The user chooses
  // an image-capable model ID from the provider's catalog.
  nexrouter: [],
};
const DEFAULT_IMAGE_MODELS = {
  gemini: 'gemini-3.1-flash-image-preview',
  fal: 'blackforestlabs/flux-3/klein',
  replicate: 'black-forest-labs/flux-schnell',
  huggingface: 'black-forest-labs/FLUX.2-dev',
  nexrouter: '',
  nexabot: 'nano_banana_pro_2_1',
};
const PROVIDER_LABELS = { fal: 'fal.ai', replicate: 'Replicate', gemini: 'Google Gemini', huggingface: 'Hugging Face', nexrouter: 'NexRouter', nexabot: 'Nexabot' };

const GEMINI_VOICES = ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Aoede', 'Leda', 'Orus', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus'];
const ELEVEN_VOICES = [
  { name: 'George', id: 'JBFqnCBsd6RMkjVDRZzb', detail: 'Natural · Multilingual' },
  { name: 'Rachel', id: '21m00Tcm4TlvDq8ikWAM', detail: 'Calm · Narration' },
  { name: 'Adam', id: 'pNInz6obpgDQGcFmaJgB', detail: 'Deep · Storytelling' },
  { name: 'Antoni', id: 'ErXwobaYiN019PkySvjV', detail: 'Warm · Conversational' },
  { name: 'Bella', id: 'EXAVITQu4vr4xnSDxMaL', detail: 'Soft · Clear' },
  { name: 'Josh', id: 'TxGEqnHWrfWFTfGW9XjX', detail: 'Bright · Energetic' },
  { name: 'Arnold', id: 'VR6AewLTigWG4xSOukaG', detail: 'Bold · Character' },
];

function readStorage(key, fallback = '') {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value;
  } catch { return fallback; }
}

function writeStorage(key, value) {
  try { localStorage.setItem(key, value); } catch { /* storage may be disabled */ }
}

function safeJson(key, fallback) {
  try { return JSON.parse(readStorage(key, JSON.stringify(fallback))); } catch { return fallback; }
}

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function imageFromFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      reject(new Error('Gunakan file PNG, JPG, atau WEBP.'));
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      reject(new Error('Ukuran gambar maksimal 20 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve({ dataUrl: reader.result, name: file.name || 'clipboard-image', size: file.size, mimeType: file.type });
    reader.onerror = () => reject(new Error('Gagal membaca gambar. Coba pilih file lain.'));
    reader.readAsDataURL(file);
  });
}


function downloadDataUrl(dataUrl, filename) {
  const [meta, base64] = dataUrl.split(',');
  const mime = meta.match(/data:([^;]+)/)?.[1] || 'image/png';
  const extension = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
  const safeFilename = filename.replace(/\.(png|jpe?g|webp)$/i, `.${extension}`);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  downloadBlob(new Blob([bytes], { type: mime }), safeFilename);
}


async function imageOutputToBlob(output) {
  if (typeof output !== 'string' || !output) throw new Error('Gambar hasil tidak tersedia.');
  if (output.startsWith('data:')) {
    const response = await fetch(output);
    return response.blob();
  }
  if (output.startsWith('/api/nexabot/image-async-download')) {
    const response = await fetch(output, { cache: 'no-store' });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new Error(payload.error || 'Gagal mengambil gambar Omni Flash.');
    }
    return response.blob();
  }
  const response = await fetch(`/api/nexabot/image-download?url=${encodeURIComponent(output)}`, { cache: 'no-store' });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new Error(payload.error || 'Gagal mengambil gambar untuk diunduh.');
  }
  return response.blob();
}

async function downloadImageOutput(output, filename) {
  const blob = await imageOutputToBlob(output);
  downloadBlob(blob, filename);
}

function GlassCard({ children, className = '', ...props }) {
  return <section className={`glass-panel rounded-[28px] ${className}`} {...props}>{children}</section>;
}

function SectionHeading({ eyebrow, title, description, action }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && <div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.22em] text-emerald-300/75"><span className="h-1.5 w-1.5 rounded-full bg-lime-300 shadow-[0_0_12px_rgba(163,230,53,.8)]" />{eyebrow}</div>}
        <h2 className="font-display text-2xl font-bold tracking-tight text-white sm:text-[28px]">{title}</h2>
        {description && <p className="mt-1.5 max-w-2xl text-sm leading-6 text-emerald-50/50">{description}</p>}
      </div>
      {action}
    </div>
  );
}

function ImageProviderSelector({ provider, setProvider, model, setModel, providerStatus = {}, nexrouterModels = [] }) {
  const options = IMAGE_MODELS[provider] || IMAGE_MODELS.fal;
  const isNexRouter = provider === 'nexrouter';
  const isNexabot = provider === 'nexabot';
  const currentModel = isNexRouter ? model : (options.some((item) => item.id === model) ? model : options[0].id);
  const statusText = provider === 'gemini' ? 'Gunakan Gemini API Key di API Settings.' : providerStatus[provider] ? 'Secret terdeteksi di server Vercel.' : 'Secret API belum dipasang di Vercel.';
  return (
    <div className="mt-4 rounded-2xl border border-white/10 bg-black/20 p-3.5 sm:p-4">
      <div className="mb-3 flex items-center justify-between gap-2"><span className="text-xs font-bold text-white/75">Penyedia AI gambar</span><span className={`rounded-full px-2 py-1 text-[9px] font-bold ${provider === 'gemini' || providerStatus[provider] ? 'bg-emerald-300/10 text-emerald-200' : 'bg-amber-300/10 text-amber-200'}`}>{provider === 'gemini' ? 'CLIENT KEY' : providerStatus[provider] ? 'KEY SET' : 'SETUP NEEDED'}</span></div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block"><span className="mb-1.5 block text-[10px] font-semibold text-white/40">Provider</span><select value={provider} onChange={(event) => { const next = event.target.value; setProvider(next); setModel(DEFAULT_IMAGE_MODELS[next] ?? ''); }} className="glass-input w-full rounded-xl px-3 py-3 text-xs"><option value="fal" className="bg-[#101a15]">fal.ai</option><option value="replicate" className="bg-[#101a15]">Replicate</option><option value="huggingface" className="bg-[#101a15]">Hugging Face</option><option value="nexrouter" className="bg-[#101a15]">NexRouter</option><option value="nexabot" className="bg-[#101a15]">Nexabot</option><option value="gemini" className="bg-[#101a15]">Google Gemini</option></select></label>
        {isNexRouter ? (
          <label className="block"><span className="mb-1.5 block text-[10px] font-semibold text-white/40">Model ID NexRouter</span><input list="mujabot-nexrouter-models" value={model} onChange={(event) => setModel(event.target.value)} placeholder="Salin ID model gambar dari katalog" className="glass-input w-full rounded-xl px-3 py-3 text-xs" autoComplete="off" /><datalist id="mujabot-nexrouter-models">{nexrouterModels.map((id) => <option key={id} value={id} />)}</datalist></label>
        ) : (
          <label className="block"><span className="mb-1.5 block text-[10px] font-semibold text-white/40">Model</span><select value={currentModel} onChange={(event) => setModel(event.target.value)} className="glass-input w-full rounded-xl px-3 py-3 text-xs">{options.map((item) => <option key={item.id} value={item.id} className="bg-[#101a15]">{item.label}</option>)}</select></label>
        )}
      </div>
      {isNexRouter ? (
        <p className="mt-2 text-[10px] leading-4 text-white/40">Masukkan ID model yang mendukung gambar dari katalog NexRouter. {nexrouterModels.length ? `${nexrouterModels.length} ID model tersedia sebagai saran.` : 'Daftar model belum berhasil dimuat; kamu tetap bisa mengisi ID model secara manual.'} · {statusText}</p>
      ) : (
        <p className="mt-2 text-[10px] leading-4 text-white/40">{options.find((item) => item.id === currentModel)?.note} · {statusText}</p>
      )}
      {isNexabot && currentModel === 'nano_banana_pro_2_1' && <p className="mt-1 text-[10px] leading-4 text-emerald-200/60">Nano Banana Pro 2.1 menerima prompt dan hingga 10 foto referensi. Proses sinkron; jika engine Nexabot sedang 503, MUJABOT akan mencoba ulang otomatis.</p>}
      {isNexabot && currentModel === 'omni_flash_img' && <p className="mt-1 text-[10px] leading-4 text-amber-200/70">Alternatif saat Nano Banana tidak tersedia. Hanya text-to-image (tanpa foto referensi), memakai antrean job_id dan hasil JPG.</p>}
      {provider === 'replicate' && currentModel.endsWith('flux-schnell') && <p className="mt-1 text-[10px] leading-4 text-amber-200/65">FLUX Schnell hanya membuat gambar dari teks. Untuk memakai foto referensi, pilih FLUX Kontext Pro.</p>}
      {provider === 'huggingface' && currentModel.endsWith('FLUX.1-schnell') && <p className="mt-1 text-[10px] leading-4 text-amber-200/65">Model ini untuk prompt teks tanpa foto referensi. Untuk Generate dengan foto referensi atau Studio Pose, pilih FLUX.2 Dev.</p>}
      {provider === 'huggingface' && currentModel.endsWith('FLUX.2-dev') && <p className="mt-1 text-[10px] leading-4 text-emerald-200/60">Mendukung prompt teks dan foto referensi. Lisensi model FLUX.2 Dev bersifat non-komersial; cek syarat sebelum penggunaan komersial.</p>}
    </div>
  );
}

function ToastStack({ toasts, removeToast }) {
  return (
    <div className="fixed bottom-4 right-4 z-[100] flex w-[min(92vw,360px)] flex-col gap-2">
      {toasts.map((toast) => (
        <div key={toast.id} className="toast glass-panel flex items-center gap-3 rounded-2xl bg-neutral-950/75 px-4 py-3 shadow-2xl">
          {toast.type === 'error' ? <XCircle size={18} className="shrink-0 text-rose-300" /> : <CheckCircle2 size={18} className="shrink-0 text-emerald-300" />}
          <p className="flex-1 text-sm text-white/90">{toast.message}</p>
          <button onClick={() => removeToast(toast.id)} className="rounded-lg p-1 text-white/40 hover:bg-white/10 hover:text-white" aria-label="Tutup notifikasi"><X size={15} /></button>
        </div>
      ))}
    </div>
  );
}

function UniversalImageInput({ image, onChange, title = 'Gambar referensi', description = 'Unggah, tarik file, atau paste gambar dari clipboard' }) {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  const loadFile = useCallback(async (file) => {
    if (!file) return;
    setBusy(true);
    try { onChange(await imageFromFile(file)); }
    catch (error) { window.dispatchEvent(new CustomEvent('mujabot-toast', { detail: { message: error.message, type: 'error' } })); }
    finally { setBusy(false); }
  }, [onChange]);

  useEffect(() => {
    const handlePaste = (event) => {
      const items = Array.from(event.clipboardData?.items || []);
      const imageItem = items.find((item) => item.kind === 'file' && item.type.startsWith('image/'));
      if (imageItem) {
        const file = imageItem.getAsFile();
        if (file) {
          event.preventDefault();
          loadFile(file);
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [loadFile]);

  const onDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    loadFile(event.dataTransfer.files?.[0]);
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <label className="text-sm font-bold text-white/85">{title}</label>
        {image && <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-200">{formatBytes(image.size)}</span>}
      </div>
      <div
        onClick={() => !image && fileRef.current?.click()}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false); }}
        onDrop={onDrop}
        className={`dropzone ${dragging ? 'dragging' : ''} relative flex min-h-[220px] items-center justify-center overflow-hidden rounded-[22px] p-4 ${image ? 'cursor-default' : 'cursor-pointer'}`}
      >
        <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(event) => { loadFile(event.target.files?.[0]); event.target.value = ''; }} />
        {image ? (
          <div className="relative flex max-h-[360px] w-full items-center justify-center">
            <img src={image.dataUrl} alt="Pratinjau gambar referensi" className="max-h-[330px] max-w-full rounded-xl object-contain shadow-2xl" />
            <button onClick={(event) => { event.stopPropagation(); onChange(null); }} className="absolute right-2 top-2 rounded-full border border-white/20 bg-black/65 p-2 text-white shadow-lg backdrop-blur-xl transition hover:bg-rose-500/80" title="Hapus gambar" aria-label="Hapus gambar"><X size={16} /></button>
            <div className="absolute bottom-2 left-2 max-w-[80%] truncate rounded-full border border-white/15 bg-black/65 px-3 py-1.5 text-[10px] text-white/75 backdrop-blur-xl">{image.name}</div>
          </div>
        ) : (
          <div className="flex max-w-sm flex-col items-center text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-300/25 bg-gradient-to-br from-emerald-400/20 to-lime-300/10 text-emerald-200 shadow-[inset_0_1px_1px_rgba(255,255,255,.2),0_0_28px_rgba(16,185,129,.12)]">
              {busy ? <LoaderCircle className="animate-spin" size={24} /> : <Upload size={23} />}
            </div>
            <p className="font-bold text-white/90">{busy ? 'Memproses gambar…' : 'Klik untuk memilih gambar'}</p>
            <p className="mt-1 text-xs leading-5 text-white/40">{description}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-white/35">
              <span className="rounded-full border border-white/10 px-2.5 py-1">PNG</span><span className="rounded-full border border-white/10 px-2.5 py-1">JPG</span><span className="rounded-full border border-white/10 px-2.5 py-1">WEBP</span><span className="rounded-full border border-white/10 px-2.5 py-1">MAX 20 MB</span>
            </div>
            <p className="mt-4 text-[11px] text-emerald-200/65">Ctrl + V / Cmd + V untuk paste gambar</p>
          </div>
        )}
      </div>
      {!image && <button onClick={() => fileRef.current?.click()} className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300/80 hover:text-emerald-200"><ImagePlus size={14} /> Pilih file dari perangkat</button>}
    </div>
  );
}

function ApiSettingsModal({ open, onClose, geminiKey, noxbaiKey, noxbaiModel, elevenKey, onSave, toast, providerStatus = {}, nexabotHealth = {} }) {
  const [gemini, setGemini] = useState(geminiKey);
  const [eleven, setEleven] = useState(elevenKey);
  const [noxbai, setNoxbai] = useState(noxbaiKey);
  const [noxbaiModelValue, setNoxbaiModelValue] = useState(noxbaiModel || 'deepseek-v4-flash-vision-exp');
  const [showNoxbai, setShowNoxbai] = useState(false);
  const [testNoxbai, setTestNoxbai] = useState('idle');
  const [noxbaiModels, setNoxbaiModels] = useState([]);
  const [showGemini, setShowGemini] = useState(false);
  const [showEleven, setShowEleven] = useState(false);
  const [testGemini, setTestGemini] = useState('idle');
  const [testEleven, setTestEleven] = useState('idle');
  const [busy, setBusy] = useState('');

  useEffect(() => {
    if (open) { setGemini(geminiKey); setEleven(elevenKey); setNoxbai(noxbaiKey); setNoxbaiModelValue(noxbaiModel || 'deepseek-v4-flash-vision-exp'); setTestGemini('idle'); setTestEleven('idle'); setTestNoxbai('idle'); }
  }, [open, geminiKey, elevenKey, noxbaiKey, noxbaiModel]);

  if (!open) return null;

  const test = async (which) => {
    const key = which === 'gemini' ? gemini : which === 'noxbai' ? noxbai : eleven;
    setBusy(which);
    if (which === 'gemini') setTestGemini('loading'); else if (which === 'noxbai') setTestNoxbai('loading'); else setTestEleven('loading');
    try {
      if (which === 'gemini') await testGeminiKey(key);
      else if (which === 'noxbai') { const models = await testNoxbaiKey(key); setNoxbaiModels(models.map((item) => item?.id).filter(Boolean)); }
      else await testElevenLabsKey(key);
      if (which === 'gemini') setTestGemini('success'); else if (which === 'noxbai') setTestNoxbai('success'); else setTestEleven('success');
      toast(`${which === 'gemini' ? 'Google Gemini' : which === 'noxbai' ? 'Noxbai' : 'ElevenLabs'} API Key berhasil diuji.`, 'success');
    } catch (error) {
      if (which === 'gemini') setTestGemini('error'); else if (which === 'noxbai') setTestNoxbai('error'); else setTestEleven('error');
      toast(error.message || 'Tes API gagal.', 'error');
    } finally { setBusy(''); }
  };

  const status = (value) => value === 'loading' ? <LoaderCircle size={14} className="animate-spin" /> : value === 'success' ? <Check size={14} className="text-emerald-300" /> : value === 'error' ? <XCircle size={14} className="text-rose-300" /> : null;

  return (
    <div className="modal-backdrop fixed inset-0 z-[80] flex items-center justify-center p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="glass-panel max-h-[92vh] w-full max-w-[620px] overflow-y-auto rounded-[30px] bg-[#08100d]/90 p-5 sm:p-7">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div><div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.22em] text-emerald-300"><KeyRound size={13} /> Connection Center</div><h2 className="font-display text-2xl font-bold">API Settings</h2><p className="mt-1 text-sm text-white/45">Simpan dan uji koneksi API milikmu.</p></div>
          <button onClick={onClose} className="rounded-xl border border-white/10 bg-white/5 p-2 text-white/60 hover:bg-white/10 hover:text-white" aria-label="Tutup"><X size={18} /></button>
        </div>

        <div className="space-y-4">
          <div className="rounded-[22px] border border-white/10 bg-black/20 p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2 font-bold"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-400/10 text-emerald-300"><Sparkles size={17} /></span> Google Gemini</div><span className="text-[10px] font-semibold uppercase tracking-wider text-white/35">AI · Image · TTS</span></div>
            <div className="relative"><input type={showGemini ? 'text' : 'password'} value={gemini} onChange={(e) => { setGemini(e.target.value); setTestGemini('idle'); }} placeholder="Masukkan Gemini API Key" className="glass-input w-full rounded-2xl py-3 pl-4 pr-12 text-sm" autoComplete="off" /><button onClick={() => setShowGemini(!showGemini)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-white/40 hover:text-white" aria-label="Tampilkan API Key">{showGemini ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
            <div className="mt-3 flex items-center justify-between gap-3"><p className="text-[11px] text-white/35">Dipakai untuk Deskripsi, Generate, Pose, dan Gemini TTS.</p><button onClick={() => test('gemini')} disabled={!gemini.trim() || busy !== ''} className="glass-button !rounded-xl !px-3 !py-2 !text-xs">{status(testGemini)} Tes koneksi</button></div>
          </div>

          <div className="rounded-[22px] border border-sky-300/20 bg-sky-300/[.045] p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2 font-bold"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-400/10 text-sky-300"><Sparkles size={17} /></span> Noxbai AI Gateway</div><span className="text-[10px] font-semibold uppercase tracking-wider text-sky-200/60">OpenAI Compatible · Vision</span></div>
            <div className="relative"><input type={showNoxbai ? 'text' : 'password'} value={noxbai} onChange={(e) => { setNoxbai(e.target.value); setTestNoxbai('idle'); }} placeholder="Masukkan Noxbai API Key" className="glass-input w-full rounded-2xl py-3 pl-4 pr-12 text-sm" autoComplete="off" /><button onClick={() => setShowNoxbai(!showNoxbai)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-white/40 hover:text-white" aria-label="Tampilkan Noxbai API Key">{showNoxbai ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
            <label className="mt-3 block"><span className="mb-1.5 block text-[10px] font-semibold text-white/40">Model ID</span><input list="mujabot-noxbai-models" value={noxbaiModelValue} onChange={(e) => setNoxbaiModelValue(e.target.value)} placeholder="deepseek-v4-flash-vision-exp" className="glass-input w-full rounded-xl px-3 py-3 text-xs" /><datalist id="mujabot-noxbai-models">{noxbaiModels.map((id) => <option key={id} value={id} />)}</datalist></label>
            <div className="mt-3 flex items-center justify-between gap-3"><p className="text-[11px] text-white/35">Model katalog: {noxbaiModels.length || 0} tersedia setelah tes koneksi. Dipakai untuk analisis gambar, perencanaan pose, dan penulisan naskah.</p><button onClick={() => test('noxbai')} disabled={!noxbai.trim() || busy !== ''} className="glass-button !rounded-xl !px-3 !py-2 !text-xs">{status(testNoxbai)} Tes koneksi</button></div>
            <p className="mt-2 text-[10px] leading-4 text-white/30">Koneksi diproksikan melalui server MUJABOT ke https://api.noxbai.xyz/v1. Key disimpan pada penyimpanan browser akun ini dan dikirim ke endpoint MUJABOT saat dipakai.</p>
          </div>

          <div className="rounded-[22px] border border-white/10 bg-black/20 p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between"><div className="flex items-center gap-2 font-bold"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-lime-400/10 text-lime-300"><AudioLines size={17} /></span> ElevenLabs</div><span className="text-[10px] font-semibold uppercase tracking-wider text-white/35">Voice · MP3</span></div>
            <div className="relative"><input type={showEleven ? 'text' : 'password'} value={eleven} onChange={(e) => { setEleven(e.target.value); setTestEleven('idle'); }} placeholder="Masukkan ElevenLabs API Key" className="glass-input w-full rounded-2xl py-3 pl-4 pr-12 text-sm" autoComplete="off" /><button onClick={() => setShowEleven(!showEleven)} className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-white/40 hover:text-white" aria-label="Tampilkan API Key">{showEleven ? <EyeOff size={16} /> : <Eye size={16} />}</button></div>
            <div className="mt-3 flex items-center justify-between gap-3"><p className="text-[11px] text-white/35">Dipakai khusus untuk mesin TTS ElevenLabs.</p><button onClick={() => test('eleven')} disabled={!eleven.trim() || busy !== ''} className="glass-button !rounded-xl !px-3 !py-2 !text-xs">{status(testEleven)} Tes koneksi</button></div>
          </div>
        </div>

        <div className="mt-4 rounded-[22px] border border-emerald-300/15 bg-emerald-300/[.045] p-4">
          <div className="mb-3 flex items-center justify-between gap-3"><div><p className="text-sm font-bold text-white/85">Image Providers · Server-side</p><p className="mt-1 text-[11px] text-white/40">fal.ai, Replicate, Hugging Face, NexRouter, dan Nexabot menggunakan secret di Vercel, bukan di browser.</p></div><span className="rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[9px] font-bold text-white/45">SECURE ENV</span></div>
          <div className="grid gap-2 sm:grid-cols-2"><div className="flex items-center justify-between rounded-xl border border-white/8 bg-black/20 px-3 py-2.5"><span className="text-xs text-white/70">fal.ai</span><span className={`text-[10px] font-bold ${providerStatus.fal ? 'text-emerald-200' : 'text-amber-200'}`}>{providerStatus.fal ? 'KEY SET' : 'NOT SET'}</span></div><div className="flex items-center justify-between rounded-xl border border-white/8 bg-black/20 px-3 py-2.5"><span className="text-xs text-white/70">Replicate</span><span className={`text-[10px] font-bold ${providerStatus.replicate ? 'text-emerald-200' : 'text-amber-200'}`}>{providerStatus.replicate ? 'KEY SET' : 'NOT SET'}</span></div><div className="flex items-center justify-between rounded-xl border border-white/8 bg-black/20 px-3 py-2.5"><span className="text-xs text-white/70">Hugging Face</span><span className={`text-[10px] font-bold ${providerStatus.huggingface ? 'text-emerald-200' : 'text-amber-200'}`}>{providerStatus.huggingface ? 'TOKEN SET' : 'NOT SET'}</span></div><div className="flex items-center justify-between rounded-xl border border-white/8 bg-black/20 px-3 py-2.5"><span className="text-xs text-white/70">NexRouter</span><span className={`text-[10px] font-bold ${providerStatus.nexrouter ? 'text-emerald-200' : 'text-amber-200'}`}>{providerStatus.nexrouter ? 'KEY SET' : 'NOT SET'}</span></div><div className="flex items-center justify-between rounded-xl border border-white/8 bg-black/20 px-3 py-2.5"><span className="text-xs text-white/70">Nexabot</span><span className={`text-[10px] font-bold ${nexabotHealth.reachable ? 'text-emerald-200' : providerStatus.nexabot ? 'text-lime-200' : 'text-amber-200'}`}>{nexabotHealth.reachable ? 'KEY VALID' : providerStatus.nexabot ? 'KEY SET' : 'NOT SET'}</span></div></div>
          <p className="mt-3 text-[11px] leading-5 text-white/45">Tambahkan <b>FAL_KEY</b>, <b>REPLICATE_API_TOKEN</b>, <b>HUGGINGFACE_API_TOKEN</b>, dan <b>NEXROUTER_API_KEY</b>, dan <b>NEXA_API_KEY</b> melalui Vercel → Project → Settings → Environment Variables, lalu redeploy. Untuk Hugging Face, gunakan token Fine-grained dengan izin Inference Providers. Jangan kirim secret melalui chat atau menyimpannya di localStorage.</p>
          <a href="https://vercel.com/mujahiid-2/mujabot/settings/environment-variables" target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-200 hover:text-emerald-100">Buka Environment Variables <ArrowRight size={13} /></a>
        </div>

        <div className="mt-4 rounded-2xl border border-amber-300/15 bg-amber-300/[.06] p-3.5 text-xs leading-5 text-amber-100/70"><div className="mb-1 flex items-center gap-2 font-bold text-amber-100/90"><ShieldCheck size={14} /> Catatan keamanan</div>Gemini dan ElevenLabs lama masih memakai key di browser sesuai versi awal. fal.ai dan Replicate memakai backend Vercel agar secret provider gambar tidak terlihat di browser. Untuk situs publik, batasi siapa yang boleh memakai aplikasi karena setiap generasi dapat mengurangi saldo API.</div>

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end"><button onClick={onClose} className="glass-button">Batal</button><button onClick={() => { onSave(gemini.trim(), noxbai.trim(), noxbaiModelValue.trim(), eleven.trim()); onClose(); }} className="primary-button"><Check size={16} /> Simpan API Key</button></div>
      </div>
    </div>
  );
}

function ModuleDescription({ image, setImage, prompt, setPrompt, apiKey, model, loading, setLoading, toast, sendToGenerate }) {
  const run = async () => {
    if (!image) return toast('Masukkan gambar referensi terlebih dahulu.', 'error');
    if (!apiKey) return toast('Masukkan Noxbai API Key melalui API Settings.', 'error');
    setLoading(true);
    try { setPrompt(await generateNoxbaiDescription(apiKey, model, image)); toast('Deskripsi visual berhasil dibuat.'); }
    catch (error) { toast(error.message || 'Gagal membuat deskripsi.', 'error'); }
    finally { setLoading(false); }
  };

  const copyPrompt = async () => {
    if (!prompt.trim()) return toast('Belum ada prompt untuk disalin.', 'error');
    try { await navigator.clipboard.writeText(prompt); toast('Prompt berhasil disalin.'); }
    catch { toast('Clipboard tidak dapat diakses oleh browser ini.', 'error'); }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[.92fr_1.08fr]">
      <GlassCard className="p-4 sm:p-6">
        <SectionHeading eyebrow="01 / Image analysis" title="Masukkan gambar" description="Unggah satu gambar, tarik ke area ini, atau paste langsung dari clipboard." />
        <UniversalImageInput image={image} onChange={setImage} title="Gambar yang akan dianalisis" />
        <div className="mt-5 rounded-2xl border border-white/8 bg-white/[.025] p-3.5"><div className="flex items-center gap-2 text-xs font-bold text-emerald-100/80"><ShieldCheck size={15} className="text-emerald-300" /> Aturan analisis aktif</div><p className="mt-1.5 text-xs leading-5 text-white/40">Deskripsi fokus pada pakaian, pose, gestur, ekspresi, kamera, pencahayaan, dan latar. Identitas etnis, rambut, serta struktur wajah tidak dijelaskan.</p></div>
        <button onClick={run} disabled={loading || !image} className="primary-button mt-5 w-full">{loading ? <LoaderCircle className="animate-spin" size={17} /> : <WandSparkles size={17} />} {loading ? 'Menganalisis gambar…' : 'Ekstrak Deskripsi Visual'}</button>
      </GlassCard>

      <GlassCard className="flex min-h-[460px] flex-col p-4 sm:p-6">
        <SectionHeading eyebrow="02 / Prompt output" title="Hasil deskripsi" description="Output siap disalin atau diteruskan ke generator gambar." />
        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Deskripsi visual dari Gemini akan muncul di sini…" className="glass-input min-h-[290px] flex-1 resize-y rounded-[20px] p-4 text-sm leading-7" />
        <div className="mt-4 flex flex-col gap-2 sm:flex-row"><button onClick={copyPrompt} disabled={!prompt.trim()} className="glass-button flex-1"><Copy size={16} /> Copy Prompt</button><button onClick={sendToGenerate} disabled={!image || !prompt.trim()} className="primary-button flex-1">Kirim ke Generate Gambar <ArrowRight size={16} /></button></div>
      </GlassCard>
    </div>
  );
}

function ModuleGenerate({ image, setImage, prompt, setPrompt, apiKey, toast, provider, setProvider, model, setModel, providerStatus, nexrouterModels }) {
  const [loading, setLoading] = useState(false);
  const [output, setOutput] = useState('');
  const [lightbox, setLightbox] = useState(false);

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') setLightbox(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const run = async () => {
    if (provider === 'gemini' && !apiKey) return toast('Masukkan Gemini API Key melalui API Settings.', 'error');
    if (provider !== 'gemini' && !providerStatus?.[provider]) return toast(`API ${PROVIDER_LABELS[provider] || provider} belum dipasang di Vercel Environment Variables.`, 'error');
    if (provider === 'replicate' && image && model === 'black-forest-labs/flux-schnell') return toast('FLUX Schnell hanya untuk prompt teks. Pilih FLUX Kontext Pro untuk memakai foto referensi.', 'error');
    if (provider === 'replicate' && !image && model === 'black-forest-labs/flux-kontext-pro') return toast('FLUX Kontext Pro membutuhkan gambar referensi.', 'error');
    if (provider === 'huggingface' && image && model === 'black-forest-labs/FLUX.1-schnell') return toast('FLUX.1 Schnell tidak menerima foto referensi. Pilih FLUX.2 Dev.', 'error');
    if (provider === 'nexrouter' && !model?.trim()) return toast('Masukkan ID model gambar NexRouter terlebih dahulu.', 'error');
    if (provider === 'nexabot' && model === 'omni_flash_img' && image) return toast('Omni Flash Image hanya mendukung prompt teks. Hapus foto referensi atau pilih Nano Banana Pro 2.1.', 'error');
    if (!prompt.trim()) return toast('Tuliskan prompt gambar terlebih dahulu.', 'error');
    setLoading(true); setOutput('');
    try { setOutput(await generateImageWithProvider({ provider, model, apiKey, prompt, image })); toast('Gambar berhasil dibuat.'); }
    catch (error) { toast(error.message || 'Gagal membuat gambar.', 'error'); }
    finally { setLoading(false); }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[.88fr_1.12fr]">
      <div className="space-y-5">
        <GlassCard className="p-4 sm:p-6">
          <SectionHeading eyebrow="01 / Reference" title="Gambar referensi" description="Opsional. Gunakan gambar untuk menjaga konsistensi subjek saat proses image editing." />
          <UniversalImageInput image={image} onChange={setImage} title="Reference image" />
        </GlassCard>
        <GlassCard className="p-4 sm:p-6">
          <SectionHeading eyebrow="02 / Prompt" title="Instruksi gambar" description="Tulis hasil visual yang ingin kamu buat." />
          <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="Contoh: Buat potret editorial sinematik dengan pencahayaan studio lembut…" className="glass-input min-h-[170px] w-full resize-y rounded-[20px] p-4 text-sm leading-7" />
          <ImageProviderSelector provider={provider} setProvider={setProvider} model={model} setModel={setModel} providerStatus={providerStatus} nexrouterModels={nexrouterModels} />
          
          <button onClick={run} disabled={loading || !prompt.trim()} className="primary-button mt-5 w-full">{loading ? <LoaderCircle size={17} className="animate-spin" /> : <Sparkles size={17} />} {loading ? 'Menghasilkan gambar…' : 'Generate Gambar'}</button>
        </GlassCard>
      </div>

      <GlassCard className="flex min-h-[600px] flex-col p-4 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3"><div><div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.22em] text-emerald-300/75"><span className="h-1.5 w-1.5 rounded-full bg-lime-300" /> 03 / Render preview</div><h2 className="font-display text-2xl font-bold">Canvas hasil</h2><p className="mt-1 text-sm text-white/45">Pratinjau gambar yang dihasilkan AI.</p></div>{output && <span className="rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1.5 text-[10px] font-bold text-emerald-200">READY</span>}</div>
        <div className="preview-frame relative flex min-h-[430px] flex-1 items-center justify-center rounded-[22px] p-3">
          {loading ? <div className="relative flex h-full min-h-[390px] w-full flex-col items-center justify-center overflow-hidden rounded-[17px]"><div className="shimmer absolute inset-0" /><div className="scan-line" /><div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-300/25 bg-emerald-300/10 text-emerald-200 shadow-glow"><WandSparkles size={28} className="animate-pulse" /></div><p className="relative z-10 mt-5 text-sm font-bold text-white/80">Sedang merender visual…</p><p className="relative z-10 mt-1 text-xs text-white/35">Proses dapat memerlukan beberapa saat</p></div> : output ? <button onClick={() => setLightbox(true)} className="group relative flex h-full w-full items-center justify-center"><img src={output} alt="Hasil generate" className="max-h-[560px] max-w-full rounded-xl object-contain" /><span className="absolute bottom-3 right-3 rounded-full border border-white/20 bg-black/65 px-3 py-2 text-[11px] font-semibold text-white/80 opacity-0 backdrop-blur-xl transition group-hover:opacity-100"><Eye size={13} className="mr-1 inline" /> Perbesar</span></button> : <div className="flex max-w-xs flex-col items-center text-center"><div className="mb-4 flex h-16 w-16 items-center justify-center rounded-[22px] border border-white/10 bg-white/[.04] text-white/25"><FileImage size={28} /></div><p className="font-bold text-white/55">Belum ada hasil gambar</p><p className="mt-1 text-xs leading-5 text-white/30">Gambar yang berhasil dibuat akan tampil di area ini.</p></div>}
        </div>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row"><button onClick={() => output && downloadImageOutput(output, 'mujabot-generated.png').catch((error) => toast(error.message || 'Gagal mengunduh gambar.', 'error'))} disabled={!output} className="glass-button flex-1"><Download size={16} /> Download Gambar</button><button onClick={() => output && setLightbox(true)} disabled={!output} className="glass-button flex-1"><Eye size={16} /> Full Screen</button></div>
      </GlassCard>

      {lightbox && output && <div className="modal-backdrop fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-8" onMouseDown={(event) => { if (event.target === event.currentTarget) setLightbox(false); }}><div className="relative flex h-full max-h-[94vh] w-full max-w-6xl items-center justify-center rounded-[28px] border border-white/15 bg-neutral-950/55 p-3 shadow-2xl backdrop-blur-3xl sm:p-6"><button onClick={() => setLightbox(false)} className="absolute right-4 top-4 z-10 rounded-full border border-white/20 bg-black/55 p-2 text-white/80 hover:bg-white/15" aria-label="Tutup lightbox"><X size={18} /></button><img src={output} alt="Hasil gambar layar penuh" className="max-h-full max-w-full rounded-xl object-contain" /><button onClick={() => downloadImageOutput(output, 'mujabot-generated.png').catch((error) => toast(error.message || 'Gagal mengunduh gambar.', 'error'))} className="absolute bottom-4 right-4 glass-button !bg-black/55"><Download size={15} /> Download</button></div></div>}
    </div>
  );
}

function ModulePose({ image, setImage, apiKey, noxbaiKey, noxbaiModel, toast, provider, setProvider, model, setModel, providerStatus, nexrouterModels }) {
  const [count, setCount] = useState(4);
  const [scene, setScene] = useState('');
  const [planning, setPlanning] = useState(false);
  const [poses, setPoses] = useState([]);
  const [lightboxIndex, setLightboxIndex] = useState(-1);
  const [batchRunning, setBatchRunning] = useState(false);

  const generated = poses.filter((pose) => pose.status === 'done' && pose.image).length;
  const isBusy = planning || batchRunning || poses.some((pose) => pose.status === 'generating');

  useEffect(() => {
    const onKey = (event) => {
      if (lightboxIndex < 0) return;
      if (event.key === 'Escape') setLightboxIndex(-1);
      if (event.key === 'ArrowRight') setLightboxIndex((value) => (value + 1) % poses.length);
      if (event.key === 'ArrowLeft') setLightboxIndex((value) => (value - 1 + poses.length) % poses.length);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxIndex, poses.length]);

  const updatePose = (id, patch) => setPoses((current) => current.map((pose) => pose.id === id ? { ...pose, ...patch } : pose));

  const generatePose = async (pose, refImage = image) => {
    updatePose(pose.id, { status: 'generating', error: '' });
    try {
      const result = await generateImageWithProvider({ provider, model, apiKey, prompt: pose.prompt, image: refImage });
      updatePose(pose.id, { status: 'done', image: result, error: '' });
    } catch (error) {
      updatePose(pose.id, { status: 'error', error: error.message || 'Gagal menghasilkan pose.' });
    }
  };

  const startStudio = async () => {
    if (!image) return toast('Masukkan gambar referensi terlebih dahulu.', 'error');
    if (!noxbaiKey) return toast('Noxbai API Key diperlukan untuk merencanakan variasi pose. Isi melalui API Settings.', 'error');
    if (provider !== 'gemini' && !providerStatus?.[provider]) return toast(`${PROVIDER_LABELS[provider] || provider} belum dipasang di Vercel Environment Variables.`, 'error');
    if (provider === 'nexrouter' && !model?.trim()) return toast('Masukkan ID model gambar NexRouter terlebih dahulu.', 'error');
    if (provider === 'replicate' && model !== 'black-forest-labs/flux-kontext-pro') return toast('Studio Pose membutuhkan model image-to-image. Pilih FLUX Kontext Pro di Replicate.', 'error');
    if (provider === 'huggingface' && model !== 'black-forest-labs/FLUX.2-dev') return toast('Studio Pose membutuhkan model image-to-image. Pilih FLUX.2 Dev di Hugging Face.', 'error');
    if (provider === 'nexabot' && model !== 'nano_banana_pro_2_1') return toast('Studio Pose membutuhkan foto referensi. Pilih Nano Banana Pro 2.1, bukan Omni Flash Image.', 'error');
    setPlanning(true); setBatchRunning(false); setPoses([]);
    try {
      const planned = await planNoxbaiPoses(noxbaiKey, noxbaiModel, image, count, scene);
      const next = planned.map((pose, index) => ({ ...pose, id: makeId(), index, status: 'queued', image: '', error: '' }));
      setPoses(next); setPlanning(false); setBatchRunning(true);
      // Nexabot's synchronous image endpoint is deliberately serialized to avoid
      // flooding its image engine with simultaneous requests from a pose batch.
      if (provider === 'nexabot') {
        for (const pose of next) await generatePose(pose, image);
      } else {
        await Promise.all(next.map((pose) => generatePose(pose, image)));
      }
      toast('Studio Pose selesai diproses.');
    } catch (error) {
      toast(error.message || 'Gagal merencanakan pose.', 'error');
    } finally { setPlanning(false); setBatchRunning(false); }
  };

  const regenerate = async (pose) => {
    if (!noxbaiKey) return toast('Noxbai API Key tetap diperlukan untuk perencanaan pose.', 'error');
    if (provider !== 'gemini' && !providerStatus?.[provider]) return toast(`${PROVIDER_LABELS[provider] || provider} belum dipasang di Vercel Environment Variables.`, 'error');
    if (provider === 'nexrouter' && !model?.trim()) return toast('Masukkan ID model gambar NexRouter terlebih dahulu.', 'error');
    if (provider === 'replicate' && model !== 'black-forest-labs/flux-kontext-pro') return toast('Studio Pose membutuhkan FLUX Kontext Pro untuk memakai foto referensi.', 'error');
    if (provider === 'huggingface' && model !== 'black-forest-labs/FLUX.2-dev') return toast('Studio Pose membutuhkan FLUX.2 Dev untuk memakai foto referensi.', 'error');
    if (provider === 'nexabot' && model !== 'nano_banana_pro_2_1') return toast('Studio Pose membutuhkan Nano Banana Pro 2.1 untuk memakai foto referensi.', 'error');
    if (pose.status === 'generating') return;
    await generatePose(pose, image);
    toast('Regenerasi pose selesai.');
  };

  const downloadZip = async () => {
    const items = poses.filter((pose) => pose.image);
    if (!items.length) return toast('Belum ada gambar pose yang bisa diunduh.', 'error');
    try {
      const zip = new JSZip();
      await Promise.all(items.map(async (pose, index) => {
        const blob = await imageOutputToBlob(pose.image);
        const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
        zip.file(`mujabot-pose-${String(index + 1).padStart(2, '0')}-${pose.angle.toLowerCase().replaceAll(' ', '-')}.${extension}`, blob);
      }));
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(blob, 'mujabot-studio-pose.zip');
      toast(`${items.length} gambar pose dimasukkan ke ZIP.`);
    } catch (error) { toast(error.message || 'Gagal membuat ZIP.', 'error'); }
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-[.82fr_1.18fr]">
        <GlassCard className="p-4 sm:p-6">
          <SectionHeading eyebrow="01 / Pose setup" title="Studio multi-angle" description="Buat beberapa variasi pose dengan subjek dan pakaian yang tetap konsisten." />
          <UniversalImageInput image={image} onChange={setImage} title="Subjek referensi" />
          <ImageProviderSelector provider={provider} setProvider={setProvider} model={model} setModel={setModel} providerStatus={providerStatus} nexrouterModels={nexrouterModels} />
          <div className="mt-5 rounded-[22px] border border-white/10 bg-black/20 p-4">
            <div className="mb-3 flex items-center justify-between"><label className="text-sm font-bold text-white/85">Jumlah pose</label><span className="flex h-9 min-w-10 items-center justify-center rounded-xl border border-lime-300/25 bg-lime-300/10 px-3 font-display text-lg font-bold text-lime-200 shadow-[0_0_20px_rgba(132,204,22,.12)]">{count}</span></div>
            <input type="range" min="1" max="10" step="1" value={count} onChange={(e) => setCount(Number(e.target.value))} className="range-slider w-full cursor-pointer" />
            <div className="mt-1 flex justify-between text-[10px] text-white/35"><span>1 pose</span><span>10 pose</span></div>
          </div>
          <div className="mt-4"><label className="mb-2 block text-sm font-bold text-white/85">Instruksi scene / style <span className="font-normal text-white/35">(opsional)</span></label><textarea value={scene} onChange={(e) => setScene(e.target.value)} placeholder="Contoh: editorial fashion di studio minimalis, pencahayaan softbox…" className="glass-input min-h-[105px] w-full resize-y rounded-2xl p-3.5 text-sm leading-6" /></div>
          <button onClick={startStudio} disabled={isBusy || !image} className="primary-button mt-5 w-full">{isBusy ? <LoaderCircle size={17} className="animate-spin" /> : <Layers size={17} />} {planning ? 'Merencanakan pose…' : batchRunning ? 'Menghasilkan pose…' : 'Mulai Studio Pose'}</button>
          <p className="mt-3 text-center text-[10px] leading-4 text-white/35">Perencanaan pose memakai Gemini; gambar dibuat dengan provider dan model yang kamu pilih.</p>
        </GlassCard>

        <GlassCard className="p-4 sm:p-6">
          <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.22em] text-emerald-300/75"><span className="h-1.5 w-1.5 rounded-full bg-lime-300" /> 02 / Generation status</div><h2 className="font-display text-2xl font-bold">Pose gallery</h2><p className="mt-1 text-sm text-white/45">Setiap kartu dapat dibuat ulang secara terpisah.</p></div><div className="flex items-center gap-2"><span className="rounded-full border border-white/10 bg-black/20 px-3 py-2 text-xs text-white/60"><span className="font-bold text-emerald-200">{generated}</span> / {poses.length || count} selesai</span><button onClick={downloadZip} disabled={!generated} className="glass-button !rounded-xl !px-3 !py-2 !text-xs"><Download size={14} /> Semua ZIP</button></div></div>
          {poses.length === 0 ? <div className="flex min-h-[360px] flex-col items-center justify-center rounded-[22px] border border-dashed border-white/10 bg-black/15 px-6 text-center"><div className="mb-4 flex h-16 w-16 items-center justify-center rounded-[22px] border border-white/10 bg-white/[.04] text-white/25"><Layers size={28} /></div><p className="font-bold text-white/55">Galeri masih kosong</p><p className="mt-1 max-w-xs text-xs leading-5 text-white/30">Setelah proses dimulai, rencana dan hasil setiap pose akan tampil di sini.</p></div> : <div className="grid gap-3 sm:grid-cols-2">
            {poses.map((pose, index) => <div key={pose.id} className="group overflow-hidden rounded-[21px] border border-white/10 bg-black/20 transition hover:border-emerald-300/25 hover:bg-white/[.035]">
              <div className="relative flex aspect-[4/4.4] items-center justify-center overflow-hidden bg-black/25">
                {pose.image ? <button onClick={() => setLightboxIndex(index)} className="h-full w-full"><img src={pose.image} alt={pose.title} className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.025]" /></button> : pose.status === 'generating' || pose.status === 'queued' ? <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden"><div className="shimmer absolute inset-0" />{pose.status === 'generating' ? <LoaderCircle size={25} className="relative z-10 animate-spin text-emerald-200" /> : <Sparkles size={25} className="relative z-10 text-white/30" />}<span className="relative z-10 mt-3 text-[11px] font-semibold text-white/55">{pose.status === 'generating' ? 'Generating…' : 'Dalam antrean…'}</span></div> : <div className="flex h-full flex-col items-center justify-center px-4 text-center"><XCircle size={24} className="text-rose-300/70" /><span className="mt-2 text-[11px] font-semibold text-rose-100/70">Gagal dibuat</span><span className="mt-1 line-clamp-3 text-[10px] text-white/35">{pose.error}</span></div>}
                <div className="absolute left-3 top-3 rounded-full border border-white/15 bg-black/65 px-2.5 py-1 text-[10px] font-bold text-white/85 backdrop-blur-xl">POSE {String(index + 1).padStart(2, '0')}</div>
                <button onClick={() => regenerate(pose)} disabled={pose.status === 'generating' || !image} className="absolute right-3 top-3 rounded-xl border border-white/20 bg-black/65 p-2 text-white/75 opacity-100 backdrop-blur-xl transition hover:border-emerald-300/40 hover:text-emerald-200 disabled:opacity-40 sm:opacity-0 sm:group-hover:opacity-100" title="Regenerate pose"><RefreshCw size={14} className={pose.status === 'generating' ? 'animate-spin' : ''} /></button>
              </div>
              <div className="p-3.5"><div className="flex items-start justify-between gap-2"><div><h3 className="text-xs font-bold text-white/90">{pose.title}</h3><p className="mt-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-200/65">{pose.angle}</p></div><span className={`rounded-full px-2 py-1 text-[9px] font-bold uppercase tracking-wider ${pose.status === 'done' ? 'bg-emerald-300/10 text-emerald-200' : pose.status === 'error' ? 'bg-rose-300/10 text-rose-200' : 'bg-white/5 text-white/40'}`}>{pose.status}</span></div>
                <div className="mt-3 flex gap-2"><button onClick={() => pose.image && downloadImageOutput(pose.image, `mujabot-pose-${index + 1}.png`).catch((error) => toast(error.message || 'Gagal mengunduh pose.', 'error'))} disabled={!pose.image} className="glass-button flex-1 !rounded-xl !px-2 !py-2 !text-[10px]"><Download size={13} /> Gambar</button><button onClick={() => setLightboxIndex(index)} disabled={!pose.image} className="glass-button flex-1 !rounded-xl !px-2 !py-2 !text-[10px]"><Eye size={13} /> Preview</button></div></div>
            </div>)}
          </div>}
        </GlassCard>
      </div>

      {lightboxIndex >= 0 && poses[lightboxIndex]?.image && <div className="modal-backdrop fixed inset-0 z-[90] flex items-center justify-center p-3 sm:p-7" onMouseDown={(event) => { if (event.target === event.currentTarget) setLightboxIndex(-1); }}><div className="glass-panel relative flex h-full max-h-[94vh] w-full max-w-6xl flex-col items-center justify-center rounded-[28px] bg-neutral-950/60 p-3 sm:p-6"><button onClick={() => setLightboxIndex(-1)} className="absolute right-4 top-4 z-20 rounded-full border border-white/20 bg-black/55 p-2 text-white/80 hover:bg-white/15"><X size={18} /></button><button onClick={() => setLightboxIndex((lightboxIndex - 1 + poses.length) % poses.length)} className="absolute left-3 top-1/2 z-20 -translate-y-1/2 rounded-full border border-white/20 bg-black/60 p-3 text-white/80 hover:bg-emerald-500/25 sm:left-5"><ArrowLeft size={19} /></button><img src={poses[lightboxIndex].image} alt={poses[lightboxIndex].title} className="max-h-[calc(100%-70px)] max-w-full rounded-xl object-contain" /><button onClick={() => setLightboxIndex((lightboxIndex + 1) % poses.length)} className="absolute right-3 top-1/2 z-20 -translate-y-1/2 rounded-full border border-white/20 bg-black/60 p-3 text-white/80 hover:bg-emerald-500/25 sm:right-5"><ArrowRight size={19} /></button><div className="mt-4 flex items-center gap-3"><span className="text-xs font-bold text-white">{poses[lightboxIndex].title}</span><span className="text-[10px] uppercase tracking-wider text-emerald-200/70">{poses[lightboxIndex].angle}</span><button onClick={() => downloadImageOutput(poses[lightboxIndex].image, `mujabot-pose-${lightboxIndex + 1}.png`).catch((error) => toast(error.message || 'Gagal mengunduh pose.', 'error'))} className="glass-button !rounded-xl !px-3 !py-2 !text-xs"><Download size={14} /> Download</button></div><p className="mt-2 text-[10px] text-white/30">Gunakan tombol panah kiri/kanan untuk berpindah · Esc untuk menutup</p></div></div>}
    </div>
  );
}


function ModuleGenerateVideo({ providerStatus = {}, health = {}, setHealth, toast }) {
  const [mode, setMode] = useState('t2v');
  const [reference, setReference] = useState(null);
  const [prompt, setPrompt] = useState('');
  const [ratio, setRatio] = useState(1);
  const [resolution, setResolution] = useState(720);
  const [duration, setDuration] = useState(8);
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [jobId, setJobId] = useState('');
  const [job, setJob] = useState(null);
  const [jobError, setJobError] = useState('');

  const refreshStatus = useCallback(async () => {
    setChecking(true);
    try {
      const response = await fetch('/api/nexabot/status', { cache: 'no-store' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Gagal memeriksa status Nexabot.');
      setHealth(data);
      return data;
    } catch (error) {
      toast(error.message || 'Gagal memeriksa status Nexabot.', 'error');
      return null;
    } finally {
      setChecking(false);
    }
  }, [setHealth, toast]);

  useEffect(() => {
    if (!jobId) return undefined;
    let active = true;
    let timer;
    const startedAt = Date.now();

    const poll = async () => {
      if (!active) return;
      if (Date.now() - startedAt > 12 * 60 * 1000) {
        setJobError('Pemantauan melewati 12 menit. Periksa kembali Job ID melalui Nexabot.');
        setJob((current) => current ? { ...current, status: 'timeout' } : current);
        return;
      }
      try {
        const response = await fetch(`/api/nexabot/video-status?id=${encodeURIComponent(jobId)}`, { cache: 'no-store' });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || `Pemeriksaan job gagal (HTTP ${response.status}).`);
        const nextJob = data.job;
        if (!nextJob) throw new Error('Respons Nexabot tidak berisi status pekerjaan.');
        if (!active) return;
        setJob(nextJob);
        if (nextJob.status === 'done') {
          setJobError('');
          toast('Video Nexabot selesai dan siap dipreview.', 'success');
          fetch('/api/nexabot/status', { cache: 'no-store' }).then((r) => r.json()).then((status) => { if (active) setHealth(status); }).catch(() => {});
          return;
        }
        if (nextJob.status === 'failed') {
          const message = nextJob.error || 'Nexabot gagal membuat video. Kredit akan dikembalikan otomatis sesuai dokumentasi.';
          setJobError(message);
          toast(message, 'error');
          fetch('/api/nexabot/status', { cache: 'no-store' }).then((r) => r.json()).then((status) => { if (active) setHealth(status); }).catch(() => {});
          return;
        }
      } catch (error) {
        if (active) setJobError(error.message || 'Koneksi pemantauan terputus; MUJABOT akan mencoba lagi.');
      }
      if (active) timer = window.setTimeout(poll, 3000);
    };

    poll();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [jobId, setHealth, toast]);

  const generate = async () => {
    if (!providerStatus.nexabot && !health.configured) {
      return toast('NEXA_API_KEY belum dipasang di Vercel Environment Variables.', 'error');
    }
    if (health.status === 'invalid_key') return toast('API Key Nexabot ditolak. Periksa NEXA_API_KEY di Vercel.', 'error');
    if (!prompt.trim()) return toast('Tuliskan prompt video terlebih dahulu.', 'error');
    if (mode !== 't2v' && !reference) return toast('Mode ini membutuhkan satu gambar referensi.', 'error');

    setSubmitting(true);
    setJob(null);
    setJobId('');
    setJobError('');
    try {
      const imageDataUrl = mode === 't2v' ? null : await compressReferenceImageForVideo(reference);
      const response = await fetch('/api/nexabot/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          prompt: prompt.trim(),
          ratio,
          resolution,
          duration,
          imageDataUrl,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || `Server MUJABOT merespons HTTP ${response.status}.`);
      if (!payload.jobId) throw new Error('Nexabot tidak mengembalikan Job ID.');
      setJobId(payload.jobId);
      setJob({
        id: payload.jobId,
        status: payload.status || 'queued',
        mode: payload.mode || mode,
        model_label: payload.modelLabel || 'Omni Flash 1.2',
        progress: 'Menunggu antrean Nexabot…',
        credit_cost: payload.creditCost,
        credit_balance: payload.creditBalance,
        est_seconds: payload.estimatedSeconds,
      });
      toast(`Video masuk antrean. Job ID: ${payload.jobId}`, 'success');
    } catch (error) {
      toast(error.message || 'Gagal mengirim permintaan video.', 'error');
      setJobError(error.message || 'Gagal mengirim permintaan video.');
    } finally {
      setSubmitting(false);
    }
  };

  const busy = submitting || (jobId && job && !['done', 'failed', 'timeout'].includes(job.status));
  const statusLabel = job?.status === 'done' ? 'SELESAI' : job?.status === 'failed' ? 'GAGAL' : job?.status === 'timeout' ? 'TIMEOUT' : job ? String(job.status || 'QUEUED').toUpperCase() : 'BELUM ADA JOB';
  const videoPreviewUrl = jobId && job?.status === 'done'
    ? `/api/nexabot/video-download?id=${encodeURIComponent(jobId)}&inline=1`
    : '';

  return (
    <div className="grid gap-5 xl:grid-cols-[.88fr_1.12fr]">
      <div className="space-y-5">
        <GlassCard className="p-4 sm:p-6">
          <SectionHeading eyebrow="01 / Nexabot connection" title="Koneksi Nexabot" description="Status KEY VALID memeriksa autentikasi dan saldo; ketersediaan mesin gambar/video tetap mengikuti kondisi layanan Nexabot." />
          <div className="rounded-2xl border border-white/10 bg-black/20 p-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${health.reachable ? 'bg-emerald-300 shadow-[0_0_10px_rgba(52,211,153,.8)]' : health.configured ? 'bg-amber-300' : 'bg-rose-300'}`} /><span className="text-sm font-bold text-white/85">Nexabot API</span></div>
              <span className={`rounded-full px-2.5 py-1 text-[9px] font-extrabold ${health.reachable ? 'bg-emerald-300/10 text-emerald-200' : health.configured ? 'bg-amber-300/10 text-amber-200' : 'bg-rose-300/10 text-rose-200'}`}>{health.reachable ? 'KEY VALID' : health.configured ? 'KEY SET · CHECK' : 'NOT SET'}</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-white/8 bg-white/[.025] p-3"><p className="text-[10px] text-white/35">Saldo kredit</p><p className="mt-1 font-display text-xl font-bold text-white">{typeof health.credit === 'number' ? health.credit.toFixed(2) : '—'}</p></div>
              <div className="rounded-xl border border-white/8 bg-white/[.025] p-3"><p className="text-[10px] text-white/35">Biaya gambar</p><p className="mt-1 font-display text-xl font-bold text-white">{typeof health.imageCreditCost === 'number' ? `${health.imageCreditCost} kredit` : '—'}</p></div>
            </div>
            {health.error && <p className="mt-3 text-[11px] leading-5 text-amber-200/75">{health.error}</p>}{health.note && <p className="mt-2 text-[10px] leading-4 text-white/35">{health.note}</p>}
            <button onClick={refreshStatus} disabled={checking} className="glass-button mt-3 w-full !rounded-xl !py-2.5 !text-xs">{checking ? <LoaderCircle size={14} className="animate-spin" /> : <RefreshCw size={14} />} Periksa koneksi dan saldo</button>
          </div>
        </GlassCard>

        <GlassCard className="p-4 sm:p-6">
          <SectionHeading eyebrow="02 / Video setup" title="Buat video AI" description="Menggunakan Omni Flash 1.2 melalui Nexabot." />
          <label className="block"><span className="mb-1.5 block text-[10px] font-semibold text-white/45">Mode video</span><select value={mode} onChange={(event) => setMode(event.target.value)} className="glass-input w-full rounded-xl px-3 py-3 text-xs"><option value="t2v" className="bg-[#101a15]">Text to Video · dari prompt</option><option value="sfv" className="bg-[#101a15]">Start Frame to Video · animasikan 1 gambar</option><option value="i2v" className="bg-[#101a15]">Ingredients to Video · 1 gambar referensi</option></select></label>
          {mode !== 't2v' && <div className="mt-4"><UniversalImageInput image={reference} onChange={setReference} title="Gambar referensi video" description="Untuk mode Start Frame atau Ingredients to Video." /></div>}
          <div className="mt-4"><label className="mb-2 block text-sm font-bold text-white/85">Prompt video</label><textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} maxLength={4000} placeholder="Contoh: cinematic camera push-in, soft morning light, natural movement, realistic details..." className="glass-input min-h-[145px] w-full resize-y rounded-[20px] p-4 text-sm leading-7" /><div className="mt-1 text-right text-[10px] text-white/30">{prompt.length}/4000 karakter</div></div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="mb-1.5 block text-[10px] font-semibold text-white/45">Orientasi</span><select value={ratio} onChange={(event) => setRatio(Number(event.target.value))} className="glass-input w-full rounded-xl px-3 py-3 text-xs"><option value={1} className="bg-[#101a15]">Landscape · 16:9</option><option value={2} className="bg-[#101a15]">Portrait · 9:16</option></select></label>
            <label className="block"><span className="mb-1.5 block text-[10px] font-semibold text-white/45">Resolusi</span><select value={resolution} onChange={(event) => setResolution(Number(event.target.value))} className="glass-input w-full rounded-xl px-3 py-3 text-xs"><option value={720} className="bg-[#101a15]">720p</option><option value={1080} className="bg-[#101a15]">1080p</option></select></label>
          </div>
          <div className="mt-4 rounded-2xl border border-white/10 bg-black/20 p-4">
            <div className="mb-3 flex items-center justify-between"><label className="text-sm font-bold text-white/85">Durasi video</label><span className="rounded-xl border border-lime-300/25 bg-lime-300/10 px-3 py-1.5 font-display text-lg font-bold text-lime-200">{duration} detik</span></div>
            <input type="range" min="3" max="15" step="1" value={duration} onChange={(event) => setDuration(Number(event.target.value))} className="range-slider w-full cursor-pointer" />
            <div className="mt-1 flex justify-between text-[10px] text-white/35"><span>3 detik</span><span>15 detik</span></div>
          </div>
          <button onClick={generate} disabled={busy || !prompt.trim()} className="primary-button mt-5 w-full">{submitting ? <LoaderCircle size={17} className="animate-spin" /> : <Video size={17} />} {submitting ? 'Mengirim ke Nexabot…' : busy ? 'Video sedang diproses…' : 'Mulai Generate Video'}</button>
          <p className="mt-3 text-center text-[10px] leading-4 text-white/35">Video dibuat secara asynchronous. MUJABOT memantau Job ID setiap 3 detik sampai selesai atau gagal.</p>
        </GlassCard>
      </div>

      <GlassCard className="flex min-h-[620px] flex-col p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div><div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.22em] text-emerald-300/75"><span className="h-1.5 w-1.5 rounded-full bg-lime-300" /> 03 / Render status</div><h2 className="font-display text-2xl font-bold">Video preview</h2><p className="mt-1 text-sm text-white/45">Pantau antrean, lihat hasil, dan unduh video MP4.</p></div>
          {job && <span className={`rounded-full border px-3 py-1.5 text-[10px] font-bold ${job.status === 'done' ? 'border-emerald-300/25 bg-emerald-300/10 text-emerald-200' : job.status === 'failed' ? 'border-rose-300/25 bg-rose-300/10 text-rose-200' : 'border-white/10 bg-black/20 text-white/55'}`}>{statusLabel}</span>}
        </div>
        <div className="preview-frame relative flex min-h-[420px] flex-1 items-center justify-center overflow-hidden rounded-[22px] p-3">
          {submitting || (job && !['done', 'failed', 'timeout'].includes(job.status)) ? (
            <div className="relative flex min-h-[390px] w-full flex-col items-center justify-center overflow-hidden rounded-[17px]"><div className="shimmer absolute inset-0" /><div className="scan-line" /><div className="relative z-10 flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-300/25 bg-emerald-300/10 text-emerald-200 shadow-glow"><LoaderCircle size={28} className="animate-spin" /></div><p className="relative z-10 mt-5 text-sm font-bold text-white/80">{job?.status === 'processing' ? 'Nexabot sedang membuat video…' : 'Menunggu antrean Nexabot…'}</p><p className="relative z-10 mt-2 max-w-sm text-center text-xs text-white/40">{job?.progress || 'Status diperiksa otomatis setiap 3 detik.'}</p>{jobId && <p className="relative z-10 mt-3 rounded-full border border-white/10 bg-black/35 px-3 py-1.5 text-[10px] text-white/45">Job ID: {jobId}</p>}</div>
          ) : videoPreviewUrl ? (
            <video src={videoPreviewUrl} controls playsInline preload="metadata" className="max-h-[560px] w-full rounded-xl bg-black object-contain" />
          ) : job?.status === 'failed' || job?.status === 'timeout' ? (
            <div className="max-w-md px-5 text-center"><XCircle size={30} className="mx-auto text-rose-300" /><p className="mt-3 font-bold text-white/80">Video gagal dibuat</p><p className="mt-2 text-xs leading-5 text-rose-100/65">{jobError || job?.error || 'Periksa kembali API Key, izin model, dan saldo Nexabot.'}</p>{jobId && <p className="mt-3 text-[10px] text-white/35">Job ID: {jobId}</p>}</div>
          ) : (
            <div className="max-w-xs text-center"><div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-[22px] border border-white/10 bg-white/[.04] text-white/25"><Film size={28} /></div><p className="font-bold text-white/55">Belum ada video</p><p className="mt-1 text-xs leading-5 text-white/30">Video yang selesai dibuat akan tampil di sini.</p></div>
          )}
        </div>
        {job && <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <div className="rounded-xl border border-white/10 bg-black/20 p-3"><p className="text-[10px] text-white/35">Job ID</p><p className="mt-1 break-all text-xs font-semibold text-white/75">{jobId}</p></div>
          <div className="rounded-xl border border-white/10 bg-black/20 p-3"><p className="text-[10px] text-white/35">Model / mode</p><p className="mt-1 text-xs font-semibold text-white/75">{job.model_label || 'Omni Flash 1.2'} · {job.mode || mode}</p></div>
        </div>}
        {jobError && job?.status !== 'failed' && job?.status !== 'timeout' && <p className="mt-3 text-xs text-amber-200/75">{jobError}</p>}
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <button onClick={() => refreshStatus()} disabled={checking} className="glass-button flex-1">{checking ? <LoaderCircle size={15} className="animate-spin" /> : <RefreshCw size={15} />} Perbarui status API</button>
          <button onClick={() => { if (jobId && job?.status === 'done') window.location.assign(`/api/nexabot/video-download?id=${encodeURIComponent(jobId)}`); }} disabled={!jobId || job?.status !== 'done'} className="glass-button flex-1"><Download size={15} /> Download MP4</button>
        </div>
        {job?.status === 'done' && <div className="mt-3 rounded-xl border border-amber-300/15 bg-amber-300/[.045] p-3"><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-bold text-white/75">Remove Watermark</p><p className="mt-1 text-[10px] leading-4 text-amber-100/60">Belum tersedia melalui API publik Nexabot yang terdokumentasi. MUJABOT tidak menjalankan penghapusan palsu atau mengubah video tanpa endpoint resmi.</p></div><button type="button" disabled title="Belum tersedia di API publik Nexabot" className="glass-button cursor-not-allowed shrink-0 opacity-45"><ShieldCheck size={14} /> Belum tersedia</button></div></div>}
        <p className="mt-3 text-[10px] leading-4 text-white/30">Catatan: file hasil di server Nexabot memiliki masa simpan sekitar 30 menit setelah selesai. Unduh dan simpan video ke perangkat setelah proses selesai.</p>
      </GlassCard>
    </div>
  );
}

function ModuleTTS({ apiKey, noxbaiKey, noxbaiModel, elevenKey, toast }) {
  const savedTtsPrefs = safeJson('mujabot_tts_preferences', {});
  const [engine, setEngine] = useState(savedTtsPrefs.engine || 'gemini');
  const [script, setScript] = useState('Selamat datang di MUJABOT. Ruang kreatif untuk mengubah ide, gambar, dan kata menjadi karya yang lebih hidup.');
  const [topic, setTopic] = useState('');
  const [style, setStyle] = useState(savedTtsPrefs.style || 'Suara natural, artikulasi jelas, tempo sedang, hangat dan percaya diri.');
  const [geminiVoice, setGeminiVoice] = useState(savedTtsPrefs.geminiVoice || 'Kore');
  const [elevenVoice, setElevenVoice] = useState(savedTtsPrefs.elevenVoice || ELEVEN_VOICES[0].id);
  const [customVoices, setCustomVoices] = useState(() => safeJson(STORAGE.voices, []));
  const [newVoiceName, setNewVoiceName] = useState('');
  const [newVoiceId, setNewVoiceId] = useState('');
  const [showManager, setShowManager] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [writing, setWriting] = useState(false);
  const [audioUrl, setAudioUrl] = useState('');
  const [audioBlob, setAudioBlob] = useState(null);
  const [audioFormat, setAudioFormat] = useState('WAV');

  const words = script.trim() ? script.trim().split(/\s+/).length : 0;
  const seconds = Math.max(0, Math.round(words / 145 * 60));
  const duration = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const allVoices = [...ELEVEN_VOICES, ...customVoices];

  useEffect(() => () => revokeObjectUrl(audioUrl), [audioUrl]);
  useEffect(() => { writeStorage('mujabot_tts_preferences', JSON.stringify({ engine, style, geminiVoice, elevenVoice })); }, [engine, style, geminiVoice, elevenVoice]);

  const saveCustom = (next) => { setCustomVoices(next); writeStorage(STORAGE.voices, JSON.stringify(next)); };
  const addVoice = () => {
    if (!newVoiceName.trim() || !newVoiceId.trim()) return toast('Isi nama voice dan Voice ID terlebih dahulu.', 'error');
    if (allVoices.some((voice) => voice.id === newVoiceId.trim())) return toast('Voice ID tersebut sudah ada.', 'error');
    const next = [...customVoices, { name: newVoiceName.trim(), id: newVoiceId.trim(), custom: true }];
    saveCustom(next); setElevenVoice(newVoiceId.trim()); setNewVoiceName(''); setNewVoiceId(''); toast('Custom voice berhasil ditambahkan.');
  };

  const removeVoice = (id) => {
    saveCustom(customVoices.filter((voice) => voice.id !== id));
    if (elevenVoice === id) setElevenVoice(ELEVEN_VOICES[0].id);
    toast('Custom voice dihapus.');
  };

  const autoWrite = async () => {
    if (!noxbaiKey) return toast('Masukkan Noxbai API Key melalui API Settings.', 'error');
    if (!topic.trim()) return toast('Masukkan topik atau kata kunci untuk naskah.', 'error');
    setWriting(true);
    try { setScript(await generateNoxbaiScript(noxbaiKey, noxbaiModel, topic)); toast('Naskah voice-over berhasil dibuat.'); }
    catch (error) { toast(error.message || 'Gagal menulis naskah.', 'error'); }
    finally { setWriting(false); }
  };

  const generate = async () => {
    if (!script.trim()) return toast('Tulis naskah terlebih dahulu.', 'error');
    setGenerating(true); setAudioUrl(''); setAudioBlob(null);
    try {
      let blob;
      if (engine === 'gemini') {
        if (!apiKey) throw new Error('Masukkan Gemini API Key melalui API Settings.');
        const audio = await generateGeminiSpeech(apiKey, script, geminiVoice, style);
        blob = pcmToWavBlob(audio.base64, audio.mimeType);
        setAudioFormat('WAV');
      } else {
        if (!elevenKey) throw new Error('Masukkan ElevenLabs API Key melalui API Settings.');
        blob = await generateElevenLabsSpeech(elevenKey, elevenVoice, script);
        setAudioFormat('MP3');
      }
      const url = createObjectUrl(blob);
      setAudioBlob(blob); setAudioUrl(url); toast(`Audio ${engine === 'gemini' ? 'WAV' : 'MP3'} berhasil dibuat.`);
    } catch (error) { toast(error.message || 'Gagal membuat audio.', 'error'); }
    finally { setGenerating(false); }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[.9fr_1.1fr]">
      <div className="space-y-5">
        <GlassCard className="p-4 sm:p-6">
          <SectionHeading eyebrow="01 / Voice engine" title="Pilih mesin suara" description="Pilih engine sesuai kebutuhan voice-over yang ingin dibuat." />
          <div className="grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-black/20 p-1.5">
            <button onClick={() => setEngine('gemini')} className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-xs font-bold transition ${engine === 'gemini' ? 'border border-emerald-300/25 bg-gradient-to-r from-emerald-500/20 to-lime-400/10 text-white shadow-glow' : 'text-white/45 hover:bg-white/5'}`}><Sparkles size={15} /> Gemini Flash</button>
            <button onClick={() => setEngine('elevenlabs')} className={`flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-xs font-bold transition ${engine === 'elevenlabs' ? 'border border-emerald-300/25 bg-gradient-to-r from-emerald-500/20 to-lime-400/10 text-white shadow-glow' : 'text-white/45 hover:bg-white/5'}`}><AudioLines size={15} /> ElevenLabs</button>
          </div>
          {engine === 'gemini' ? <div className="mt-4 rounded-2xl border border-white/10 bg-black/15 p-4"><div className="flex items-center justify-between gap-3"><div><p className="text-sm font-bold text-white/85">Gemini Flash TTS</p><p className="mt-1 text-[11px] text-white/40">Output WAV · PCM to WAV converter</p></div><span className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${apiKey ? 'bg-emerald-300/10 text-emerald-200' : 'bg-amber-300/10 text-amber-200'}`}>{apiKey ? 'API READY' : 'KEY NEEDED'}</span></div><label className="mb-2 mt-4 block text-xs font-bold text-white/65">Voice preset</label><div className="relative"><select value={geminiVoice} onChange={(e) => setGeminiVoice(e.target.value)} className="glass-input w-full appearance-none rounded-xl px-3 py-3 text-sm">{GEMINI_VOICES.map((voice) => <option key={voice} value={voice} className="bg-[#101a15]">{voice}</option>)}</select><ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-white/40" /></div></div> : <div className="mt-4 rounded-2xl border border-white/10 bg-black/15 p-4"><div className="flex items-center justify-between gap-3"><div><p className="text-sm font-bold text-white/85">ElevenLabs Text-to-Speech</p><p className="mt-1 text-[11px] text-white/40">Output MP3 · multilingual v2</p></div><span className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${elevenKey ? 'bg-emerald-300/10 text-emerald-200' : 'bg-amber-300/10 text-amber-200'}`}>{elevenKey ? 'API READY' : 'KEY NEEDED'}</span></div><label className="mb-2 mt-4 block text-xs font-bold text-white/65">Voice preset / custom voice</label><div className="relative"><select value={elevenVoice} onChange={(e) => setElevenVoice(e.target.value)} className="glass-input w-full appearance-none rounded-xl px-3 py-3 text-sm">{allVoices.map((voice) => <option key={voice.id} value={voice.id} className="bg-[#101a15]">{voice.name}{voice.custom ? ' · Custom' : ''}</option>)}</select><ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-white/40" /></div><button onClick={() => setShowManager(!showManager)} className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-emerald-200/80 hover:text-emerald-100"><Settings size={13} /> {showManager ? 'Tutup Voice Manager' : 'Kelola Custom Voice'} <ChevronDown size={13} className={showManager ? 'rotate-180' : ''} /></button>
            {showManager && <div className="mt-3 rounded-xl border border-white/10 bg-black/25 p-3"><p className="mb-3 text-xs font-bold text-white/75">Tambah custom voice</p><div className="grid gap-2 sm:grid-cols-2"><input value={newVoiceName} onChange={(e) => setNewVoiceName(e.target.value)} placeholder="Nama voice" className="glass-input rounded-xl px-3 py-2.5 text-xs" /><input value={newVoiceId} onChange={(e) => setNewVoiceId(e.target.value)} placeholder="Voice ID" className="glass-input rounded-xl px-3 py-2.5 text-xs" /></div><button onClick={addVoice} className="glass-button mt-2 w-full !rounded-xl !py-2 !text-xs"><Plus size={13} /> Tambahkan Voice</button>{customVoices.length > 0 && <div className="mt-3 space-y-2">{customVoices.map((voice) => <div key={voice.id} className="flex items-center justify-between gap-2 rounded-lg bg-white/[.035] px-3 py-2"><div className="min-w-0"><p className="truncate text-xs font-bold text-white/80">{voice.name}</p><p className="truncate text-[10px] text-white/35">{voice.id}</p></div><button onClick={() => removeVoice(voice.id)} className="rounded-lg p-1.5 text-white/35 hover:bg-rose-400/10 hover:text-rose-200" aria-label="Hapus voice"><Trash2 size={14} /></button></div>)}</div>}</div>}
          </div>}
        </GlassCard>

        <GlassCard className="p-4 sm:p-6">
          <SectionHeading eyebrow="02 / Script writer" title="AI Auto-Write" description="Buat atau rapikan naskah voice-over dari ide singkat." />
          <div className="flex flex-col gap-2 sm:flex-row"><input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Topik / kata kunci naskah…" className="glass-input min-w-0 flex-1 rounded-2xl px-4 py-3 text-sm" /><button onClick={autoWrite} disabled={writing || !topic.trim()} className="glass-button !border-emerald-300/20 !bg-emerald-400/10 !text-emerald-100">{writing ? <LoaderCircle size={15} className="animate-spin" /> : <WandSparkles size={15} />} Auto-Write</button></div>
          <label className="mb-2 mt-4 block text-xs font-bold text-white/65">Tone / style instruction</label><textarea value={style} onChange={(e) => setStyle(e.target.value)} placeholder="Contoh: suara ramah, tenang, tempo sedang…" className="glass-input min-h-[86px] w-full resize-y rounded-2xl p-3 text-xs leading-5" />
        </GlassCard>
      </div>

      <div className="space-y-5">
        <GlassCard className="p-4 sm:p-6">
          <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.22em] text-emerald-300/75"><span className="h-1.5 w-1.5 rounded-full bg-lime-300" /> 03 / Voice script</div><h2 className="font-display text-2xl font-bold">Naskah suara</h2><p className="mt-1 text-sm text-white/45">Tulis teks yang ingin diubah menjadi audio.</p></div><div className="flex flex-wrap gap-2"><span className="rounded-full border border-white/10 bg-black/20 px-3 py-1.5 text-[10px] text-white/55"><b className="text-emerald-200">{script.length}</b> karakter</span><span className="rounded-full border border-white/10 bg-black/20 px-3 py-1.5 text-[10px] text-white/55"><b className="text-emerald-200">{words}</b> kata</span><span className="rounded-full border border-white/10 bg-black/20 px-3 py-1.5 text-[10px] text-white/55">± <b className="text-emerald-200">{duration}</b></span></div></div>
          <textarea value={script} onChange={(e) => setScript(e.target.value)} placeholder="Masukkan naskah di sini…" className="glass-input min-h-[230px] w-full resize-y rounded-[20px] p-4 text-sm leading-7" />
          <button onClick={generate} disabled={generating || !script.trim()} className="primary-button mt-4 w-full">{generating ? <LoaderCircle size={17} className="animate-spin" /> : <Mic2 size={17} />} {generating ? 'Membuat audio…' : `Generate Audio ${engine === 'gemini' ? 'WAV' : 'MP3'}`}</button>
        </GlassCard>

        <GlassCard className="p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between"><div><div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.22em] text-emerald-300/75"><span className="h-1.5 w-1.5 rounded-full bg-lime-300" /> 04 / Audio output</div><h2 className="font-display text-2xl font-bold">Audio player</h2></div>{audioUrl && <span className="rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1.5 text-[10px] font-bold text-emerald-200">{audioFormat} READY</span>}</div>
          {audioUrl ? <div className="rounded-[22px] border border-emerald-300/15 bg-gradient-to-br from-emerald-400/[.08] to-lime-300/[.035] p-4"><div className="mb-4 flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-emerald-300/25 bg-emerald-300/10 text-emerald-200"><Volume2 size={20} /></div><div><p className="text-sm font-bold text-white/90">MUJABOT Voice Output</p><p className="mt-0.5 text-[10px] text-white/40">{engine === 'gemini' ? `Gemini · ${geminiVoice}` : `ElevenLabs · ${allVoices.find((voice) => voice.id === elevenVoice)?.name || 'Custom voice'}`}</p></div></div><audio controls src={audioUrl} className="audio-player">Browser tidak mendukung pemutar audio.</audio><button onClick={() => downloadBlob(audioBlob, `mujabot-voice.${audioFormat.toLowerCase()}`)} className="primary-button mt-4 w-full"><ArrowDownToLine size={16} /> Download Audio ({audioFormat})</button></div> : <div className="flex min-h-[170px] flex-col items-center justify-center rounded-[22px] border border-dashed border-white/10 bg-black/15 px-5 text-center"><div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[.04] text-white/25"><Volume2 size={22} /></div><p className="text-sm font-bold text-white/50">Belum ada audio</p><p className="mt-1 max-w-xs text-xs leading-5 text-white/30">Audio hasil generasi akan muncul di sini dan bisa diputar atau diunduh.</p></div>}
        </GlassCard>
      </div>
    </div>
  );
}

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const embedMode = params.get('embed') === '1';
  const requestedTab = params.get('tab');
  const initialTab = NAV_ITEMS.some((item) => item.id === requestedTab) ? requestedTab : 'description';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [geminiKey, setGeminiKey] = useState(() => readStorage(STORAGE.gemini));
  const [noxbaiKey, setNoxbaiKey] = useState(() => readStorage(STORAGE.noxbai));
  const [noxbaiModel, setNoxbaiModel] = useState(() => readStorage(STORAGE.noxbaiModel, 'deepseek-v4-flash-vision-exp'));
  const [elevenKey, setElevenKey] = useState(() => readStorage(STORAGE.eleven));
  const [toasts, setToasts] = useState([]);
  const [preferences, setPreferences] = useState(() => safeJson(STORAGE.prefs, { imageProvider: 'fal', imageModel: 'blackforestlabs/flux-3/klein' }));
  const [providerStatus, setProviderStatus] = useState({ fal: false, replicate: false, huggingface: false, nexrouter: false, nexabot: false, gemini: false });
  const [nexrouterModels, setNexrouterModels] = useState([]);
  const [nexabotHealth, setNexabotHealth] = useState({ configured: false, reachable: false, status: 'not_set', credit: null, error: null });

  const [descriptionImage, setDescriptionImage] = useState(null);
  const [descriptionPrompt, setDescriptionPrompt] = useState('');
  const [descriptionLoading, setDescriptionLoading] = useState(false);
  const [generateImageRef, setGenerateImageRef] = useState(null);
  const [generatePrompt, setGeneratePrompt] = useState('');
  const [imageProvider, setImageProvider] = useState(preferences.imageProvider || (String(preferences.imageModel || '').startsWith('gemini') ? 'gemini' : 'fal'));
  const [imageModel, setImageModel] = useState(() => { const provider = preferences.imageProvider || (String(preferences.imageModel || '').startsWith('gemini') ? 'gemini' : 'fal'); const safeProvider = Object.prototype.hasOwnProperty.call(DEFAULT_IMAGE_MODELS, provider) ? provider : 'gemini'; const saved = preferences.imageModel; if (safeProvider === 'nexrouter') return typeof saved === 'string' ? saved : ''; return IMAGE_MODELS[safeProvider].some((item) => item.id === saved) ? saved : DEFAULT_IMAGE_MODELS[safeProvider]; });
  const [poseImage, setPoseImage] = useState(null);

  const addToast = useCallback((message, type = 'success') => {
    const id = makeId();
    setToasts((current) => [...current, { id, message, type }]);
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 4200);
  }, []);

  useEffect(() => {
    const listener = (event) => addToast(event.detail?.message || 'Terjadi kesalahan.', event.detail?.type || 'error');
    window.addEventListener('mujabot-toast', listener);
    return () => window.removeEventListener('mujabot-toast', listener);
  }, [addToast]);

  useEffect(() => { writeStorage(STORAGE.prefs, JSON.stringify({ ...preferences, imageProvider, imageModel })); }, [preferences, imageProvider, imageModel]);

  useEffect(() => {
    let active = true;
    fetch('/api/image/providers', { cache: 'no-store' }).then((response) => response.json()).then((data) => { if (active && data.providers) setProviderStatus(data.providers); if (active && Array.isArray(data.nexrouterModels)) setNexrouterModels(data.nexrouterModels); }).catch(() => {});
    fetch('/api/nexabot/status', { cache: 'no-store' }).then((response) => response.json()).then((data) => { if (active) { setNexabotHealth(data); if (data.configured) setProviderStatus((current) => ({ ...current, nexabot: true })); } }).catch(() => {});
    return () => { active = false; };
  }, []);

  const saveKeys = (gemini, noxbai, model, eleven) => {
    setGeminiKey(gemini); setNoxbaiKey(noxbai); setNoxbaiModel(model || 'deepseek-v4-flash-vision-exp'); setElevenKey(eleven);
    writeStorage(STORAGE.gemini, gemini); writeStorage(STORAGE.noxbai, noxbai); writeStorage(STORAGE.noxbaiModel, model || 'deepseek-v4-flash-vision-exp'); writeStorage(STORAGE.eleven, eleven);
    addToast('Pengaturan API berhasil disimpan.');
  };

  const switchTab = (tab) => { setActiveTab(tab); setSidebarOpen(false); };

  const sendToGenerate = () => {
    setGenerateImageRef(descriptionImage);
    setGeneratePrompt(descriptionPrompt);
    switchTab('generate');
    addToast('Gambar dan deskripsi dikirim ke Generate Gambar.');
  };

  const activeItem = NAV_ITEMS.find((item) => item.id === activeTab) || NAV_ITEMS[0];
  const geminiReady = Boolean(geminiKey);
  const elevenReady = Boolean(elevenKey);

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      <div className="ambient-bg"><div className="ambient-orb" /></div>

      {!embedMode && <div className="sticky top-0 z-40 flex items-center justify-between border-b border-white/10 bg-[#050807]/75 px-4 py-3 backdrop-blur-2xl md:hidden"><div className="flex items-center gap-3"><div className="brand-mark flex h-9 w-9 items-center justify-center rounded-xl text-white"><Volume2 size={19} /></div><div><div className="font-display text-base font-bold tracking-tight">MUJA<span className="text-lime-300">BOT</span></div><div className="-mt-0.5 text-[9px] tracking-wide text-white/40">Mujahiid | MujaBot</div></div></div><button onClick={() => setSidebarOpen(true)} className="rounded-xl border border-white/15 bg-white/5 p-2.5 text-white/75"><Menu size={19} /></button></div>}

      <div className={`mx-auto flex w-full max-w-[1800px] ${embedMode ? 'min-h-screen' : 'min-h-screen md:gap-0'}`}>
        {!embedMode && <>
          <div className={`fixed inset-0 z-50 bg-black/65 backdrop-blur-sm transition-opacity md:hidden ${sidebarOpen ? 'visible opacity-100' : 'invisible opacity-0'}`} onClick={() => setSidebarOpen(false)} />
          <aside className={`glass-sidebar fixed inset-y-3 left-3 z-[60] flex w-[min(300px,calc(100vw-24px))] flex-col rounded-[28px] p-5 transition-transform duration-300 md:sticky md:top-4 md:mx-4 md:my-4 md:h-[calc(100vh-32px)] md:w-72 md:shrink-0 md:translate-x-0 ${sidebarOpen ? 'translate-x-0' : '-translate-x-[120%]'}`}>
            <div className="flex items-center justify-between"><div className="flex items-center gap-3"><div className="brand-mark flex h-12 w-12 items-center justify-center rounded-[17px] text-white"><Volume2 size={23} /></div><div><div className="font-display text-[22px] font-extrabold tracking-tight text-white">MUJA<span className="text-lime-300">BOT</span></div><div className="text-[10px] tracking-[.11em] text-white/40">Mujahiid | MujaBot</div></div></div><button onClick={() => setSidebarOpen(false)} className="rounded-xl p-2 text-white/40 hover:bg-white/10 md:hidden"><X size={18} /></button></div>
            <div className="mt-10"><div className="mb-3 px-2 text-[9px] font-extrabold uppercase tracking-[.22em] text-white/30">Workspace</div><nav className="flex flex-col gap-2">{NAV_ITEMS.map((item) => { const Icon = item.icon; return <button key={item.id} onClick={() => switchTab(item.id)} className={`nav-item ${activeTab === item.id ? 'active' : ''}`}><Icon size={19} className={activeTab === item.id ? 'text-emerald-200' : 'text-white/45'} /><span className="flex-1"><span className="block">{item.label}</span><span className={`mt-0.5 block text-[10px] font-normal ${activeTab === item.id ? 'text-emerald-100/55' : 'text-white/30'}`}>{item.subtitle}</span></span><span className="nav-dot" /></button>; })}</nav></div>
            <div className="mt-auto space-y-3 pt-8"><div className="rounded-[20px] border border-white/10 bg-black/20 p-3.5"><div className="mb-3 flex items-center justify-between"><span className="text-[10px] font-bold uppercase tracking-[.15em] text-white/40">API Status</span><span className="flex items-center gap-1.5 text-[9px] font-bold text-white/35"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300" /> CLIENT + SERVER</span></div><div className="space-y-2"><div className="flex items-center justify-between"><span className="flex items-center gap-2 text-xs text-white/65"><Sparkles size={13} /> Gemini</span><span className={`flex items-center gap-1 text-[10px] font-bold ${geminiReady ? 'text-emerald-200' : 'text-amber-200/75'}`}><span className={`h-1.5 w-1.5 rounded-full ${geminiReady ? 'bg-emerald-300' : 'bg-amber-300'}`} />{geminiReady ? 'ACTIVE' : 'NOT SET'}</span></div><div className="flex items-center justify-between"><span className="flex items-center gap-2 text-xs text-white/65"><AudioLines size={13} /> ElevenLabs</span><span className={`flex items-center gap-1 text-[10px] font-bold ${elevenReady ? 'text-emerald-200' : 'text-amber-200/75'}`}><span className={`h-1.5 w-1.5 rounded-full ${elevenReady ? 'bg-emerald-300' : 'bg-amber-300'}`} />{elevenReady ? 'ACTIVE' : 'NOT SET'}</span></div><div className="flex items-center justify-between"><span className="flex items-center gap-2 text-xs text-white/65"><ImagePlus size={13} /> fal.ai</span><span className={`text-[10px] font-bold ${providerStatus.fal ? 'text-emerald-200' : 'text-amber-200/75'}`}>{providerStatus.fal ? 'KEY SET' : 'NOT SET'}</span></div><div className="flex items-center justify-between"><span className="flex items-center gap-2 text-xs text-white/65"><ImagePlus size={13} /> Replicate</span><span className={`text-[10px] font-bold ${providerStatus.replicate ? 'text-emerald-200' : 'text-amber-200/75'}`}>{providerStatus.replicate ? 'KEY SET' : 'NOT SET'}</span></div><div className="flex items-center justify-between"><span className="flex items-center gap-2 text-xs text-white/65"><ImagePlus size={13} /> Hugging Face</span><span className={`text-[10px] font-bold ${providerStatus.huggingface ? 'text-emerald-200' : 'text-amber-200/75'}`}>{providerStatus.huggingface ? 'TOKEN SET' : 'NOT SET'}</span></div><div className="flex items-center justify-between"><span className="flex items-center gap-2 text-xs text-white/65"><Zap size={13} /> NexRouter</span><span className={`text-[10px] font-bold ${providerStatus.nexrouter ? 'text-emerald-200' : 'text-amber-200/75'}`}>{providerStatus.nexrouter ? 'KEY SET' : 'NOT SET'}</span></div><div className="flex items-center justify-between"><span className="flex items-center gap-2 text-xs text-white/65"><Video size={13} /> Nexabot</span><span className={`text-[10px] font-bold ${nexabotHealth.reachable ? 'text-emerald-200' : providerStatus.nexabot ? 'text-lime-200' : 'text-amber-200/75'}`}>{nexabotHealth.reachable ? 'KEY VALID' : providerStatus.nexabot ? 'KEY SET' : 'NOT SET'}</span></div></div></div><button onClick={() => setSettingsOpen(true)} className="glass-button w-full justify-start !rounded-2xl !py-3"><Settings size={16} /> API Settings <KeyRound size={14} className="ml-auto text-white/35" /></button><div className="px-2 pt-1 text-center text-[9px] text-white/25">MUJABOT STUDIO · v1.4.4</div></div>
          </aside>
        </>}

        <main className={`min-w-0 flex-1 ${embedMode ? 'px-3 py-4 sm:px-6 sm:py-6' : 'px-4 pb-10 pt-5 sm:px-6 md:py-8 md:pr-8 lg:px-8'}`}>
          {embedMode && <div className="glass-panel mb-5 flex flex-col gap-4 rounded-[24px] p-4 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-center gap-3"><div className="brand-mark flex h-10 w-10 items-center justify-center rounded-xl text-white"><Volume2 size={19} /></div><div><div className="font-display text-lg font-extrabold">MUJA<span className="text-lime-300">BOT</span></div><p className="text-[9px] tracking-[.1em] text-white/40">Mujahiid | MujaBot</p></div></div><div className="flex flex-wrap gap-1.5">{NAV_ITEMS.map((item) => <button key={item.id} onClick={() => switchTab(item.id)} className={`rounded-xl border px-3 py-2 text-[10px] font-bold transition ${activeTab === item.id ? 'border-emerald-300/30 bg-emerald-400/15 text-emerald-100' : 'border-white/10 bg-white/[.03] text-white/45 hover:bg-white/[.07]'}`}>{item.label.replace('App ', '')}</button>)}</div><button onClick={() => setSettingsOpen(true)} className="glass-button !rounded-xl !px-3 !py-2 !text-xs"><Settings size={14} /> API</button></div>}

          <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"><div><div className="mb-2 flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-[.24em] text-emerald-300/75"><span className="h-1.5 w-1.5 rounded-full bg-lime-300 shadow-[0_0_12px_rgba(163,230,53,.8)]" /> MUJABOT CREATIVE WORKSPACE</div><h1 className="font-display text-3xl font-bold tracking-tight text-white sm:text-[38px]">{activeItem.label}</h1><p className="mt-1.5 text-sm text-white/45">{activeTab === 'description' ? 'Ubah gambar referensi menjadi deskripsi visual yang detail.' : activeTab === 'generate' ? 'Pilih fal.ai, Replicate, Hugging Face, NexRouter, Nexabot, atau Gemini untuk membuat visual.' : activeTab === 'pose' ? 'Eksplorasi pose dan sudut kamera dalam satu sesi.' : activeTab === 'tts' ? 'Bangun voice-over dari teks dengan dua mesin suara AI.' : 'Buat video AI dengan Nexabot, pantau job ID, preview, dan unduh hasil.'}</p></div><div className="flex items-center gap-2 self-start rounded-full border border-white/10 bg-white/[.035] px-3 py-2 text-[10px] font-semibold text-white/45 sm:self-auto"><span className="h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_9px_rgba(52,211,153,.9)]" /> WORKSPACE READY <span className="mx-1 text-white/15">/</span> <span className="text-emerald-100/70">{activeTab.toUpperCase()}</span></div></header>

          {activeTab === 'description' && <ModuleDescription image={descriptionImage} setImage={setDescriptionImage} prompt={descriptionPrompt} setPrompt={setDescriptionPrompt} apiKey={noxbaiKey} model={noxbaiModel} loading={descriptionLoading} setLoading={setDescriptionLoading} toast={addToast} sendToGenerate={sendToGenerate} />}
          {activeTab === 'generate' && <ModuleGenerate image={generateImageRef} setImage={setGenerateImageRef} prompt={generatePrompt} setPrompt={setGeneratePrompt} apiKey={geminiKey} toast={addToast} provider={imageProvider} setProvider={setImageProvider} model={imageModel} setModel={setImageModel} providerStatus={providerStatus} nexrouterModels={nexrouterModels} />}
          {activeTab === 'pose' && <ModulePose image={poseImage} setImage={setPoseImage} apiKey={geminiKey} noxbaiKey={noxbaiKey} noxbaiModel={noxbaiModel} toast={addToast} provider={imageProvider} setProvider={setImageProvider} model={imageModel} setModel={setImageModel} providerStatus={providerStatus} nexrouterModels={nexrouterModels} />}
          {activeTab === 'tts' && <ModuleTTS apiKey={geminiKey} noxbaiKey={noxbaiKey} noxbaiModel={noxbaiModel} elevenKey={elevenKey} toast={addToast} />}
          {activeTab === 'video' && <ModuleGenerateVideo providerStatus={providerStatus} health={nexabotHealth} setHealth={setNexabotHealth} toast={addToast} />}

          <footer className="mt-8 flex flex-col gap-2 border-t border-white/[.07] pt-4 text-[10px] text-white/25 sm:flex-row sm:items-center sm:justify-between"><span>© {new Date().getFullYear()} MUJABOT · Mujahiid | MujaBot</span><span>Multi-provider image · NexRouter · Nexabot · Secure Vercel API</span></footer>
        </main>
      </div>

      <ApiSettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} geminiKey={geminiKey} noxbaiKey={noxbaiKey} noxbaiModel={noxbaiModel} elevenKey={elevenKey} onSave={saveKeys} toast={addToast} providerStatus={providerStatus} nexabotHealth={nexabotHealth} />
      <ToastStack toasts={toasts} removeToast={(id) => setToasts((current) => current.filter((toast) => toast.id !== id))} />
    </div>
  );
}

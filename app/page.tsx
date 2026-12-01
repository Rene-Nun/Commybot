'use client';
/* eslint-disable @next/next/no-img-element */

import {
  useState,
  useRef,
  useEffect,
  DragEvent,
  ChangeEvent,
} from 'react';
import { motion, AnimatePresence } from 'framer-motion';

type View = 'onboarding' | 'dashboard' | 'loading' | 'result';
type Step = 1 | 2 | 3;

type UploadedImage = { id: string; file: File; preview: string };

const MAX_CONTEXT_CHARS = 300;
const MAX_FILE_MB = 5;
const MAX_PALETTE = 6;

const fade = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -12 },
};

const randomHex = () =>
  '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0');

const generatePalette = (n = 3) => Array.from({ length: n }, randomHex);

function buildBannerDataUrl({
  context,
  logoDataUrl,
  productDataUrl,
}: {
  context: string;
  logoDataUrl: string | null;
  productDataUrl: string | null;
}): string {
  const escape = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const words = context.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  const maxPerLine = 22;
  for (const w of words) {
    const c = current ? `${current} ${w}` : w;
    if (c.length <= maxPerLine) current = c;
    else {
      if (current) lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);

  const startY = 400;
  const lineHeight = 72;
  const textLines = lines
    .slice(0, 4)
    .map(
      (line, i) =>
        `<text x="80" y="${startY + i * lineHeight}" fill="#ffffff" font-family="Georgia, 'Times New Roman', serif" font-size="56">${escape(line)}</text>`
    )
    .join('');

  const logoPart = logoDataUrl
    ? `<image href="${logoDataUrl}" x="80" y="80" height="100" preserveAspectRatio="xMinYMin meet"/>`
    : '';

  const bgPart = productDataUrl
    ? `<image href="${productDataUrl}" x="0" y="0" width="1200" height="630" preserveAspectRatio="xMidYMid slice" opacity="0.35"/>`
    : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <rect width="1200" height="630" fill="#0a0a0a"/>
    ${bgPart}
    ${logoPart}
    ${textLines}
    <line x1="80" y1="560" x2="240" y2="560" stroke="#ffffff" stroke-width="2"/>
    <text x="80" y="600" fill="#888888" font-family="Helvetica, Arial, sans-serif" font-size="18" letter-spacing="6">PROMOCIÓN</text>
  </svg>`;

  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export default function HomePage() {
  const [view, setView] = useState<View>('onboarding');
  const [step, setStep] = useState<Step>(1);

  const [logos, setLogos] = useState<UploadedImage[]>([]);

  const [context, setContext] = useState('');
  const [productImages, setProductImages] = useState<UploadedImage[]>([]);
  const [generateFromScratch, setGenerateFromScratch] = useState(false);

  // Paleta de colores (simulada a partir del logo)
  const [palette, setPalette] = useState<string[]>(() => generatePalette(3));
  const [editingPalette, setEditingPalette] = useState(false);
  const prevLogoCount = useRef(0);

  const [resultImage, setResultImage] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);
  const [logoDragging, setLogoDragging] = useState(false);
  const [productDragging, setProductDragging] = useState(false);

  const logoInputRef = useRef<HTMLInputElement>(null);
  const productInputRef = useRef<HTMLInputElement>(null);

  // Regenerar paleta al subir el primer logo (simula "extraer del logo")
  useEffect(() => {
    if (prevLogoCount.current === 0 && logos.length > 0) {
      setPalette(generatePalette(3));
    }
    prevLogoCount.current = logos.length;
  }, [logos.length]);

  const updateColor = (index: number, color: string) =>
    setPalette((prev) => prev.map((c, i) => (i === index ? color : c)));

  const removeColor = (index: number) => {
    if (palette.length <= 1) return;
    setPalette((prev) => prev.filter((_, i) => i !== index));
  };

  const addColor = () => {
    if (palette.length >= MAX_PALETTE) return;
    setPalette((prev) => [...prev, randomHex()]);
  };

  const readFiles = (files: File[]): Promise<UploadedImage[]> =>
    Promise.all(
      files.map(
        (file) =>
          new Promise<UploadedImage>((resolve) => {
            const reader = new FileReader();
            reader.onload = (e) =>
              resolve({
                id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
                file,
                preview: e.target?.result as string,
              });
            reader.readAsDataURL(file);
          })
      )
    );

  const filterValid = (files: File[]) =>
    files.filter(
      (f) => f.type.startsWith('image/') && f.size <= MAX_FILE_MB * 1024 * 1024
    );

  const addLogos = async (files: File[]) => {
    setError(null);
    const valid = filterValid(files);
    if (valid.length < files.length)
      setError('Algunos archivos fueron ignorados (formato no válido o > 5MB).');
    if (valid.length === 0) return;
    const newLogos = await readFiles(valid);
    setLogos((prev) => [...prev, ...newLogos]);
  };

  const addProductImages = async (files: File[]) => {
    setError(null);
    const valid = filterValid(files);
    if (valid.length < files.length)
      setError('Algunos archivos fueron ignorados (formato no válido o > 5MB).');
    if (valid.length === 0) return;
    const newImages = await readFiles(valid);
    setProductImages((prev) => [...prev, ...newImages]);
  };

  const handleGenerate = () => {
    setView('loading');
    setTimeout(() => {
      const dataUrl = buildBannerDataUrl({
        context: context || 'Tu promoción',
        logoDataUrl: logos[0]?.preview ?? null,
        productDataUrl: productImages[0]?.preview ?? null,
      });
      setResultImage(dataUrl);
      setView('result');
    }, 3000);
  };

  const handleReset = () => {
    setView('onboarding');
    setStep(1);
    setLogos([]);
    setContext('');
    setProductImages([]);
    setGenerateFromScratch(false);
    setPalette(generatePalette(3));
    setEditingPalette(false);
    setResultImage(null);
    setError(null);
  };

  const handleDownload = () => {
    if (!resultImage) return;
    const link = document.createElement('a');
    link.href = resultImage;
    link.download = `banner-${Date.now()}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <main className="min-h-screen bg-white text-black antialiased">
      <div className="mx-auto flex min-h-screen max-w-2xl flex-col px-6 py-6 sm:px-8">
        {/* Header */}
        <header className="mb-6 flex items-center justify-between">
          {logoError ? (
            <span className="font-serif text-xl tracking-tight">
              Rio Bravo Labs
            </span>
          ) : (
            <img
              src="/Logo.jpg"
              alt="Rio Bravo Labs"
              className="h-10 w-auto object-contain"
              onError={() => setLogoError(true)}
            />
          )}
          <span className="text-[10px] uppercase tracking-[0.2em] text-neutral-500">
            MVP · v0.4
          </span>
        </header>

        <AnimatePresence mode="wait">
          {/* ==================== ONBOARDING ==================== */}
          {view === 'onboarding' && (
            <motion.div
              key="onboarding"
              {...fade}
              className="flex flex-1 flex-col"
            >
              <h2 className="mb-2 font-serif text-3xl leading-tight">
                Primero, sube tu logo
              </h2>
              <p className="mb-6 text-sm text-neutral-500">
                Si tienes más de una versión, sube todos. Formatos: PNG, JPG,
                SVG · Máx {MAX_FILE_MB}MB c/u.
              </p>

              <div
                onClick={() => logoInputRef.current?.click()}
                onDrop={(e: DragEvent<HTMLDivElement>) => {
                  e.preventDefault();
                  setLogoDragging(false);
                  if (e.dataTransfer.files)
                    addLogos(Array.from(e.dataTransfer.files));
                }}
                onDragOver={(e: DragEvent<HTMLDivElement>) => {
                  e.preventDefault();
                  setLogoDragging(true);
                }}
                onDragLeave={() => setLogoDragging(false)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    logoInputRef.current?.click();
                  }
                }}
                className={`flex aspect-video cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed transition-colors ${
                  logoDragging
                    ? 'border-black bg-neutral-50'
                    : 'border-neutral-300 hover:border-neutral-500'
                }`}
              >
                <div className="px-6 text-center">
                  <p className="mb-1 text-sm font-medium">
                    Arrastra tus logos aquí
                  </p>
                  <p className="text-xs text-neutral-500">
                    o haz clic para seleccionar (puedes elegir varios)
                  </p>
                </div>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    if (e.target.files) addLogos(Array.from(e.target.files));
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </div>

              {error && <p className="mt-3 text-xs text-red-600">{error}</p>}

              {logos.length > 0 && (
                <div className="mt-4">
                  <p className="mb-2 text-[10px] uppercase tracking-[0.2em] text-neutral-400">
                    {logos.length} logo{logos.length > 1 ? 's' : ''} cargado
                    {logos.length > 1 ? 's' : ''}
                  </p>
                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                    {logos.map((logo) => (
                      <div
                        key={logo.id}
                        className="group relative aspect-square overflow-hidden rounded-lg border border-neutral-200 bg-neutral-50 p-2"
                      >
                        <img
                          src={logo.preview}
                          alt={logo.file.name}
                          className="h-full w-full object-contain"
                        />
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setLogos((prev) =>
                              prev.filter((l) => l.id !== logo.id)
                            );
                          }}
                          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black text-xs text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                          aria-label="Eliminar logo"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-6">
                <button
                  onClick={() => setView('dashboard')}
                  disabled={logos.length === 0}
                  className="w-full rounded-full bg-black py-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  Continuar
                </button>
              </div>
            </motion.div>
          )}

          {/* ==================== DASHBOARD ==================== */}
          {view === 'dashboard' && (
            <motion.div
              key="dashboard"
              {...fade}
              className="flex flex-1 flex-col"
            >
              {/* ========== PALETA DE COLORES ========== */}
              <div className="mb-6">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-[0.2em] text-neutral-400">
                    Paleta de colores
                  </span>
                  <button
                    onClick={() => setEditingPalette((v) => !v)}
                    className="text-xs text-neutral-500 underline-offset-2 transition-colors hover:text-black hover:underline"
                  >
                    {editingPalette ? 'Listo' : 'Editar'}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {palette.map((color, index) => (
                    <div key={index} className="relative">
                      <label
                        className={`block h-10 w-10 rounded-full ring-1 ring-black/10 transition-transform ${
                          editingPalette
                            ? 'cursor-pointer hover:scale-105'
                            : 'cursor-default'
                        }`}
                        style={{ backgroundColor: color }}
                        aria-label={`Color ${index + 1}`}
                      >
                        <input
                          type="color"
                          value={color}
                          onChange={(e) => updateColor(index, e.target.value)}
                          disabled={!editingPalette}
                          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-default"
                        />
                      </label>
                      {editingPalette && palette.length > 1 && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeColor(index);
                          }}
                          className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black text-[10px] leading-none text-white shadow-sm transition-colors hover:bg-neutral-700"
                          aria-label="Eliminar color"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}

                  {editingPalette && palette.length < MAX_PALETTE && (
                    <button
                      onClick={addColor}
                      className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-dashed border-neutral-300 text-neutral-400 transition-colors hover:border-black hover:text-black"
                      aria-label="Agregar color"
                    >
                      +
                    </button>
                  )}
                </div>
              </div>

              {/* ========== STEP INDICATOR ========== */}
              <div className="mb-8 flex items-center gap-3">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="flex items-center gap-3">
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-full border text-xs font-medium transition-colors ${
                        step >= n
                          ? 'border-black bg-black text-white'
                          : 'border-neutral-300 text-neutral-400'
                      }`}
                    >
                      {n}
                    </div>
                    {n < 3 && (
                      <div
                        className={`h-px w-6 transition-colors ${
                          step > n ? 'bg-black' : 'bg-neutral-300'
                        }`}
                      />
                    )}
                  </div>
                ))}
              </div>

              <div className="flex-1">
                <AnimatePresence mode="wait">
                  {/* ---- PASO 1: CONTEXTO ---- */}
                  {step === 1 && (
                    <motion.div key="d1" {...fade}>
                      <h2 className="mb-2 font-serif text-3xl">
                        Contexto de la promoción
                      </h2>
                      <p className="mb-8 text-sm text-neutral-500">
                        Cuéntanos qué quieres comunicar. Máximo{' '}
                        {MAX_CONTEXT_CHARS} caracteres.
                      </p>

                      <div className="border-b-2 border-black pb-2">
                        <textarea
                          value={context}
                          onChange={(e) =>
                            setContext(
                              e.target.value.slice(0, MAX_CONTEXT_CHARS)
                            )
                          }
                          placeholder="Ej. Promoción de verano: 2x1 en tacos al pastor todos los martes…"
                          rows={4}
                          autoFocus
                          className="w-full resize-none bg-transparent font-serif text-xl leading-relaxed outline-none placeholder:text-neutral-300"
                        />
                      </div>
                      <div className="mt-2 flex justify-between text-xs text-neutral-500">
                        <span>Detalles, oferta, público objetivo…</span>
                        <span>
                          {context.length}/{MAX_CONTEXT_CHARS}
                        </span>
                      </div>

                      <div className="mt-8 flex gap-3">
                        <button
                          onClick={() => setView('onboarding')}
                          className="rounded-full border border-neutral-300 px-6 py-4 text-sm font-medium transition-colors hover:border-black"
                        >
                          Atrás
                        </button>
                        <button
                          onClick={() => setStep(2)}
                          disabled={!context.trim()}
                          className="flex-1 rounded-full bg-black py-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          Continuar
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {/* ---- PASO 2: IMÁGENES ---- */}
                  {step === 2 && (
                    <motion.div key="d2" {...fade}>
                      <h2 className="mb-2 font-serif text-3xl">
                        Imágenes del producto
                      </h2>
                      <p className="mb-6 text-sm text-neutral-500">
                        Sube fotos reales o deja que generemos una desde cero.
                      </p>

                      <button
                        onClick={() => setGenerateFromScratch((v) => !v)}
                        className={`mb-6 inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition-colors ${
                          generateFromScratch
                            ? 'border-black bg-black text-white'
                            : 'border-neutral-300 text-neutral-700 hover:border-black'
                        }`}
                      >
                        {generateFromScratch && <span>✓</span>}
                        Generar imagen desde cero
                      </button>

                      <div
                        className={`transition-opacity ${
                          generateFromScratch
                            ? 'pointer-events-none opacity-40'
                            : ''
                        }`}
                      >
                        <div
                          onClick={() =>
                            !generateFromScratch &&
                            productInputRef.current?.click()
                          }
                          onDrop={(e: DragEvent<HTMLDivElement>) => {
                            e.preventDefault();
                            setProductDragging(false);
                            if (!generateFromScratch && e.dataTransfer.files)
                              addProductImages(
                                Array.from(e.dataTransfer.files)
                              );
                          }}
                          onDragOver={(e: DragEvent<HTMLDivElement>) => {
                            e.preventDefault();
                            if (!generateFromScratch)
                              setProductDragging(true);
                          }}
                          onDragLeave={() => setProductDragging(false)}
                          role="button"
                          tabIndex={generateFromScratch ? -1 : 0}
                          onKeyDown={(e) => {
                            if (
                              (e.key === 'Enter' || e.key === ' ') &&
                              !generateFromScratch
                            ) {
                              e.preventDefault();
                              productInputRef.current?.click();
                            }
                          }}
                          className={`flex aspect-video cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed transition-colors ${
                            productDragging
                              ? 'border-black bg-neutral-50'
                              : 'border-neutral-300 hover:border-neutral-500'
                          }`}
                        >
                          <div className="px-6 text-center">
                            <p className="mb-1 text-sm font-medium">
                              Arrastra tus imágenes aquí
                            </p>
                            <p className="text-xs text-neutral-500">
                              o haz clic para seleccionar
                            </p>
                          </div>
                          <input
                            ref={productInputRef}
                            type="file"
                            accept="image/*"
                            multiple
                            disabled={generateFromScratch}
                            onChange={(e: ChangeEvent<HTMLInputElement>) => {
                              if (e.target.files)
                                addProductImages(Array.from(e.target.files));
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </div>

                        {productImages.length > 0 && (
                          <div className="mt-4">
                            <p className="mb-2 text-[10px] uppercase tracking-[0.2em] text-neutral-400">
                              {productImages.length} imagen
                              {productImages.length > 1 ? 'es' : ''}
                            </p>
                            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                              {productImages.map((img) => (
                                <div
                                  key={img.id}
                                  className="group relative aspect-square overflow-hidden rounded-lg border border-neutral-200 bg-neutral-50"
                                >
                                  <img
                                    src={img.preview}
                                    alt={img.file.name}
                                    className="h-full w-full object-cover"
                                  />
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setProductImages((prev) =>
                                        prev.filter((p) => p.id !== img.id)
                                      );
                                    }}
                                    className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black text-xs text-white opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                                    aria-label="Eliminar imagen"
                                  >
                                    ×
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {generateFromScratch && (
                        <p className="mt-4 text-xs text-neutral-500">
                          Se generará una imagen con IA a partir del contexto.
                          Desactiva esta opción para subir fotos reales.
                        </p>
                      )}

                      {error && (
                        <p className="mt-3 text-xs text-red-600">{error}</p>
                      )}

                      <div className="mt-8 flex gap-3">
                        <button
                          onClick={() => setStep(1)}
                          className="rounded-full border border-neutral-300 px-6 py-4 text-sm font-medium transition-colors hover:border-black"
                        >
                          Atrás
                        </button>
                        <button
                          onClick={() => setStep(3)}
                          disabled={
                            !generateFromScratch && productImages.length === 0
                          }
                          className="flex-1 rounded-full bg-black py-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-30"
                        >
                          Continuar
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {/* ---- PASO 3: CONFIRMACIÓN ---- */}
                  {step === 3 && (
                    <motion.div key="d3" {...fade}>
                      <h2 className="mb-2 font-serif text-3xl">Confirmación</h2>
                      <p className="mb-8 text-sm text-neutral-500">
                        Revisa los datos antes de generar tu diseño.
                      </p>

                      <div className="mb-8 space-y-5 rounded-lg border border-neutral-200 p-6">
                        <div>
                          <p className="mb-2 text-[10px] uppercase tracking-widest text-neutral-400">
                            Logos ({logos.length})
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {logos.map((l) => (
                              <div
                                key={l.id}
                                className="h-10 w-10 rounded border border-neutral-100 bg-neutral-50 p-1"
                              >
                                <img
                                  src={l.preview}
                                  alt=""
                                  className="h-full w-full object-contain"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                        <div className="border-t border-neutral-100 pt-4">
                          <p className="mb-2 text-[10px] uppercase tracking-widest text-neutral-400">
                            Paleta ({palette.length})
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {palette.map((c, i) => (
                              <div
                                key={i}
                                className="h-6 w-6 rounded-full ring-1 ring-black/10"
                                style={{ backgroundColor: c }}
                              />
                            ))}
                          </div>
                        </div>
                        <div className="border-t border-neutral-100 pt-4">
                          <p className="mb-1 text-[10px] uppercase tracking-widest text-neutral-400">
                            Contexto
                          </p>
                          <p className="text-sm leading-relaxed">
                            “{context}”
                          </p>
                        </div>
                        <div className="border-t border-neutral-100 pt-4">
                          <p className="mb-1 text-[10px] uppercase tracking-widest text-neutral-400">
                            Imágenes
                          </p>
                          <p className="text-sm">
                            {generateFromScratch
                              ? 'Generar imagen desde cero con IA'
                              : `${productImages.length} imagen${
                                  productImages.length > 1 ? 'es' : ''
                                } subida${productImages.length > 1 ? 's' : ''}`}
                          </p>
                        </div>
                      </div>

                      <div className="flex gap-3">
                        <button
                          onClick={() => setStep(2)}
                          className="rounded-full border border-neutral-300 px-6 py-4 text-sm font-medium transition-colors hover:border-black"
                        >
                          Atrás
                        </button>
                        <button
                          onClick={handleGenerate}
                          className="flex-1 rounded-full bg-black py-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
                        >
                          Generar Diseño
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          )}

          {/* ==================== LOADING ==================== */}
          {view === 'loading' && (
            <motion.div
              key="loading"
              {...fade}
              className="flex flex-1 flex-col items-center justify-center"
            >
              <div className="w-full max-w-sm">
                <div className="relative aspect-[1200/630] w-full overflow-hidden rounded-lg bg-neutral-100">
                  <motion.div
                    initial={{ x: '-100%' }}
                    animate={{ x: '100%' }}
                    transition={{
                      duration: 1.4,
                      repeat: Infinity,
                      ease: 'linear',
                    }}
                    className="absolute inset-0 bg-gradient-to-r from-transparent via-neutral-200 to-transparent"
                  />
                </div>
                <div className="mt-6 space-y-3">
                  <div className="h-3 w-2/3 animate-pulse rounded bg-neutral-100" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-neutral-100" />
                </div>
                <p className="mt-10 text-center text-sm text-neutral-500">
                  Generando tu diseño…
                </p>
              </div>
            </motion.div>
          )}

          {/* ==================== RESULT ==================== */}
          {view === 'result' && resultImage && (
            <motion.div key="result" {...fade} className="flex flex-1 flex-col">
              <div className="mb-6 flex items-end justify-between">
                <div>
                  <p className="mb-1 text-[10px] uppercase tracking-widest text-neutral-400">
                    Resultado
                  </p>
                  <h2 className="font-serif text-2xl">Tu banner está listo</h2>
                </div>
                <button
                  onClick={handleReset}
                  className="text-xs text-neutral-500 underline hover:text-black"
                >
                  Empezar de nuevo
                </button>
              </div>

              <div className="overflow-hidden rounded-lg border border-neutral-200 bg-neutral-50">
                <img
                  src={resultImage}
                  alt="Banner generado"
                  className="h-auto w-full"
                />
              </div>

              <button
                onClick={handleDownload}
                className="mt-6 w-full rounded-full bg-black py-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
              >
                Descargar
              </button>

              {/* FASE 2 · Barra de chat reservada */}
              <div
                id="chat-bar-slot"
                className="mt-8 hidden"
                aria-hidden="true"
                data-phase="2-pending"
              >
                {/* <ChatBar bannerId={...} onRefine={...} /> */}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Footer */}
        <footer className="mt-6 flex justify-between border-t border-neutral-100 pt-6 text-xs text-neutral-400">
          <span>© {new Date().getFullYear()} Rio Bravo Labs</span>
          <span>Hecho para microempresarios</span>
        </footer>
      </div>
    </main>
  );
}
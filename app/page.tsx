'use client';
/* eslint-disable @next/next/no-img-element */

import { useState, useRef, useEffect, DragEvent, ChangeEvent } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useUser, SignOutButton } from '@clerk/nextjs';
import { energiaPorBanda } from '@/lib/evaluacion';

type View = 'onboarding' | 'extracting' | 'dashboard' | 'loading' | 'result' | 'brandkit' | 'designs';
type Step = 1 | 2 | 3;

type UploadedImage = { id: string; file: File; preview: string };

const MAX_CONTEXT_CHARS = 300;
const MAX_FILE_MB = 5;
const MAX_PALETTE = 6;
const DEFAULT_PALETTE = ['#DC2626', '#FFFFFF', '#000000'];
const DEFAULT_GIRO = 'Supermercado';

const GIROS = [
  'Supermercado',
  'Restaurante',
  'Cafetería',
  'Panadería',
  'Tienda de ropa',
  'Ferretería',
  'Farmacia',
  'Papelería',
  'Florería',
  'Barbería',
  'Salón de belleza',
  'Gimnasio',
  'Otro',
];

const RESULT_IMAGE_PATH = '/Resultado.JPG';

// Duraciones de simulación (ms)
const EXTRACTING_DURATION = 5000;
const LOADING_DURATION = 7000;

const fade = {
  initial: { opacity: 0, y: 12 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -12 },
};

const randomHex = () =>
  '#' + Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0');

const blobToDataURL = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

// Copy por defecto (fijo para esta prueba)
const generateCopy = (_ctx: string) =>
  'siempre es buen momento para un snack express😎';

const NETWORKS = [
  { id: 'instagram', label: 'Instagram' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'tiktok', label: 'TikTok' },
  { id: 'twitter', label: 'X / Twitter' },
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'linkedin', label: 'LinkedIn' },
];

const FORMATS = [
  { id: 'post', label: 'Post', ratio: '1:1' },
  { id: 'story', label: 'Story', ratio: '9:16' },
  { id: 'landscape', label: 'Landscape', ratio: '16:9' },
];

export default function HomePage() {
  const [view, setView] = useState<View>('onboarding');
  const [step, setStep] = useState<Step>(1);

  const [logos, setLogos] = useState<UploadedImage[]>([]);

  const [context, setContext] = useState('');
  const [productImages, setProductImages] = useState<UploadedImage[]>([]);
  const [generateFromScratch, setGenerateFromScratch] = useState(false);

  // Paleta + Giro (extraídos simuladamente del logo)
  const [palette, setPalette] = useState<string[]>([...DEFAULT_PALETTE]);
  const [editingPalette, setEditingPalette] = useState(false);
    const [giro, setGiro] = useState<string>(DEFAULT_GIRO);
  const [editingGiro, setEditingGiro] = useState(false);
      const [name, setName] = useState<string>('');
  const [transparentLogos, setTransparentLogos] = useState<string[]>([]);
  const [toneOfVoice, setToneOfVoice] = useState<string | null>(null);
  const [fontFamily, setFontFamily] = useState<string | null>(null);
    const [extractError, setExtractError] = useState<string | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [designs, setDesigns] = useState<{ id: string; image_url: string; copy: string[]; created_at: string }[]>([]);

  const [logoMeta, setLogoMeta] = useState<{ w: number; h: number }[]>([]);
  const [logoVariants, setLogoVariants] = useState<
    { color: string; white: string; ink: string }[]
  >([]);
  const [resultImage, setResultImage] = useState<string | null>(null);
  const [timings, setTimings] = useState<{ k: string; v: number; d?: string }[]>([]);
  const layoutTick = useRef(0);
    const [resultImageError, setResultImageError] = useState(false);
    const [imageError, setImageError] = useState<string | null>(null);
  const [paywall, setPaywall] = useState(false);
    const [copy, setCopy] = useState<string>('');
  const [copyVariants, setCopyVariants] = useState<string[]>([]);

  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [selectedNetwork, setSelectedNetwork] = useState<string | null>(null);
  const [selectedFormat, setSelectedFormat] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);
  const [logoDragging, setLogoDragging] = useState(false);
  const [productDragging, setProductDragging] = useState(false);

    const logoInputRef = useRef<HTMLInputElement>(null);
  const productInputRef = useRef<HTMLInputElement>(null);

    const { user } = useUser();
  const [profileOpen, setProfileOpen] = useState(false);
    const [showProfileHint, setShowProfileHint] = useState(false);
    const [showExtracted, setShowExtracted] = useState(true);
  const [extractingIndex, setExtractingIndex] = useState(0);

    // Rota los logos mientras se analizan
  useEffect(() => {
    if (view !== 'extracting') return;
    setExtractingIndex(0);
    const interval = setInterval(() => {
      setExtractingIndex((i) => (i + 1) % Math.max(logos.length, 1));
    }, 1200);
    return () => clearInterval(interval);
  }, [view, logos.length]);

    // Guarda los logos transparentes cuando se generan
  useEffect(() => {
    if (transparentLogos.length > 0) {
      saveBrand();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transparentLogos.length]);

  // Carga los diseños guardados al abrir "Mis diseños"
  useEffect(() => {
    if (view !== 'designs') return;
    const loadDesigns = async () => {
      try {
        const res = await fetch('/api/designs');
        if (res.ok) {
          const data = await res.json();
          setDesigns(data.designs || []);
        }
      } catch {
        // sin diseños
      }
    };
    loadDesigns();
  }, [view]);

    // Verifica el pago al volver de Stripe
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sessionId = params.get('session_id');
    if (!sessionId) return;
    fetch('/api/verify-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId }),
    })
      .then(() => window.history.replaceState({}, '', '/'))
      .catch(() => {});
  }, []);

  // Abre Stripe Checkout
  const handleSubscribe = async () => {
    try {
      const res = await fetch('/api/create-checkout-session', { method: 'POST' });
      const data = await res.json();
      if (data.url) window.location.href = data.url;
    } catch {
      // error
    }
  };

      // Compone el texto sobre la imagen con canvas (texto perfecto y con diseño)
    // Compone el texto sobre la imagen con canvas (texto perfecto y con diseño)
    const composeBanner = (bgDataUrl: string, headline: string, brandName: string, accentColor: string, logoUrl?: string): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const size = 1024;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(bgDataUrl);

        ctx.drawImage(img, 0, 0, size, size);

        const accent = accentColor || '#DC2626';
        const layout = Math.floor(Math.random() * 3);

        const wrap = (text: string, font: string, maxW: number): string[] => {
          ctx.font = font;
          const words = text.split(' ');
          const lines: string[] = [];
          let line = '';
          for (const w of words) {
            const t = line ? line + ' ' + w : w;
            if (ctx.measureText(t).width > maxW && line) {
              lines.push(line);
              line = w;
            } else {
              line = t;
            }
          }
          if (line) lines.push(line);
          return lines.slice(0, 3);
        };

        const outlined = (text: string, x: number, y: number, font: string, fill: string) => {
          ctx.font = font;
          ctx.textBaseline = 'alphabetic';
          ctx.lineJoin = 'round';
          ctx.strokeStyle = 'rgba(0,0,0,0.85)';
          ctx.lineWidth = 10;
          ctx.strokeText(text, x, y);
          ctx.fillStyle = fill;
          ctx.fillText(text, x, y);
        };

                // Nombre simple (solo si no hay logo)
        if (brandName && !logoUrl) {
          ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
          ctx.fillStyle = 'white';
          ctx.shadowColor = 'rgba(0,0,0,0.6)';
          ctx.shadowBlur = 8;
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(brandName, 40, 60);
          ctx.shadowBlur = 0;
        }

        if (layout === 0) {
          // A — inferior izquierda, titular gigante con contorno
          ctx.fillStyle = accent;
          ctx.fillRect(40, size - 250, 100, 10);
          const lines = wrap(headline.toUpperCase(), '900 60px system-ui, -apple-system, sans-serif', size - 80);
          const lh = 70;
          const y0 = size - 70 - (lines.length - 1) * lh;
          lines.forEach((l, i) => outlined(l, 40, y0 + i * lh, '900 60px system-ui, -apple-system, sans-serif', '#fff'));
        } else if (layout === 1) {
          // B — centrado con caja oscura y borde de acento
          const lines = wrap(headline, '800 54px system-ui, -apple-system, sans-serif', size - 260);
          const lh = 64;
          const totalH = lines.length * lh + 40;
          const boxY = (size - totalH) / 2;
          ctx.fillStyle = 'rgba(0,0,0,0.65)';
          ctx.fillRect(60, boxY, size - 120, totalH);
          ctx.fillStyle = accent;
          ctx.fillRect(60, boxY, 10, totalH);
          ctx.textBaseline = 'alphabetic';
          ctx.shadowColor = 'rgba(0,0,0,0.5)';
          ctx.shadowBlur = 8;
          lines.forEach((l, i) => {
            ctx.fillStyle = '#fff';
            ctx.font = '800 54px system-ui, -apple-system, sans-serif';
            ctx.fillText(l, 90, boxY + 30 + i * lh);
          });
          ctx.shadowBlur = 0;
        } else {
          // C — superior, titular en color de marca con degradado
          const g = ctx.createLinearGradient(0, 0, 0, 420);
          g.addColorStop(0, 'rgba(0,0,0,0.8)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, size, 420);
          const lines = wrap(headline.toUpperCase(), 'italic 900 58px system-ui, -apple-system, sans-serif', size - 120);
          const lh = 68;
          lines.forEach((l, i) => outlined(l, 60, 110 + i * lh, 'italic 900 58px system-ui, -apple-system, sans-serif', accent));
        }

                const finish = () => resolve(canvas.toDataURL('image/png'));
        if (logoUrl) {
          const logoImg = new Image();
                    logoImg.onload = () => {
            const maxW = 280;
            const maxH = 150;
            let w = logoImg.naturalWidth;
            let h = logoImg.naturalHeight;
            const scale = Math.min(maxW / w, maxH / h, 1);
            w = w * scale;
            h = h * scale;
            ctx.drawImage(logoImg, 40, 40, w, h);
            finish();
          };
          logoImg.onerror = finish;
          logoImg.src = logoUrl;
        } else {
          finish();
        }
      };
      img.onerror = () => resolve(bgDataUrl);
      img.src = bgDataUrl;
    });
  };

  // Copia un texto al portapapeles
  const copyToClipboard = async (text: string, index: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIndex(index);
      setTimeout(() => setCopiedIndex(null), 1500);
    } catch {
      // portapapeles no disponible
    }
  };

  // Crea un nuevo diseño manteniendo la marca
  const handleNewDesign = () => {
    setContext('');
    setProductImages([]);
    setGenerateFromScratch(false);
    setResultImage(null);
    setResultImageError(false);
    setCopy('');
    setCopyVariants([]);
    setShareMenuOpen(false);
    setSelectedNetwork(null);
    setSelectedFormat(null);
    setError(null);
    setView('dashboard');
    setStep(1);
  };

  // Carga la marca guardada al abrir la app
  useEffect(() => {
    const loadBrand = async () => {
      try {
        const res = await fetch('/api/brand');
        if (!res.ok) return;
        const data = await res.json();
        const b = data.brand;
        if (!b) return;
        if (Array.isArray(b.palette) && b.palette.length > 0) {
          setPalette(b.palette);
        }
                        if (b.giro) setGiro(b.giro);
                if (b.name) setName(b.name);
        if (Array.isArray(b.transparent_logos)) setTransparentLogos(b.transparent_logos);
        if (b.tone_of_voice) setToneOfVoice(b.tone_of_voice);
        if (b.font_family) setFontFamily(b.font_family);
                const savedLogos: string[] =
          Array.isArray(b.logos) && b.logos.length > 0
            ? b.logos
            : b.logo_url
            ? [b.logo_url]
            : [];
        if (savedLogos.length > 0) {
          setLogos(
            savedLogos.map((url: string, i: number) => ({
              id: `guardado-${i}`,
              file: new File([], `logo-${i}.png`),
              preview: url,
            }))
          );
          setView('dashboard');
          setStep(1);
          setShowExtracted(false);
        }
      } catch {
        // sin conexión: seguimos sin marca cargada
      }
    };
    loadBrand();
  }, []);

    // Guarda la marca en la base de datos
  const saveBrand = async (data?: {
    logos?: string[];
    palette?: string[];
    giro?: string;
    name?: string;
    tone_of_voice?: string | null;
    font_family?: string | null;
  }) => {
    try {
      await fetch('/api/brand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    logos: data?.logos ?? logos.map((l) => l.preview),
          transparent_logos: transparentLogos,
          palette: data?.palette ?? palette,
          giro: data?.giro ?? giro,
          name: data?.name ?? name,
          tone_of_voice: data?.tone_of_voice ?? toneOfVoice,
          font_family: data?.font_family ?? fontFamily,
        }),
      });
    } catch {
      // si falla el guardado, la app sigue funcionando
    }
  };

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
                id: `${file.name}-${Date.now()}-${Math.random()
                  .toString(36)
                  .slice(2)}`,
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

    // 1) La IA redibuja el logo en limpio (fondo magenta) 2) se recorta 3) se sacan variantes
    for (const logo of newLogos) {
      try {
        let clean = '';
        try {
          const ai = await fetch('/api/logo-master', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ logo: logo.preview }),
          });
          const aiData = await ai.json();
          if (ai.ok && aiData.image) {
            const keyed = await keyChroma(aiData.image);
            clean = keyed ? await stripPlate(keyed) : '';
          }
        } catch {
          clean = '';
        }
        if (!clean) {
          const res = await fetch('/api/remove-bg', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ logo: logo.preview }),
          });
          const data = await res.json();
          if (data.image) clean = data.image;
          else {
            setError('No se pudo preparar el logo: ' + (data.error || 'error desconocido'));
            continue;
          }
        }
        const trimmed = await trimLogo(clean);
        const white = await inkLogo(trimmed.image, '#FFFFFF');
        const ink = await inkLogo(trimmed.image, '#111111');
        setTransparentLogos((prev) => [...prev, trimmed.image]);
        setLogoMeta((prev) => [...prev, { w: trimmed.w, h: trimmed.h }]);
        setLogoVariants((prev) => [...prev, { color: trimmed.image, white, ink }]);
      } catch (e) {
        setError('No se pudo preparar el logo: ' + (e instanceof Error ? e.message : 'error'));
      }
    }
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

        const handleOnboardingContinue = async () => {
    setView('extracting');
    if (!localStorage.getItem('commy_profile_hint_seen')) {
      setShowProfileHint(true);
      localStorage.setItem('commy_profile_hint_seen', '1');
    }

    let nextPalette = [...DEFAULT_PALETTE];
    let nextGiro = DEFAULT_GIRO;
    let nextTone: string | null = null;
    let nextFont: string | null = null;

    try {
      const res = await fetch('/api/extract-brand', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ logos: logos.map((l) => l.preview) }),
      });
      const data = await res.json();
      if (res.ok) {
        if (Array.isArray(data.palette) && data.palette.length > 0) {
          nextPalette = data.palette.slice(0, MAX_PALETTE);
        }
                if (data.giro) nextGiro = data.giro;
        if (data.name) setName(data.name);
        if (data.tone_of_voice) nextTone = data.tone_of_voice;
        if (data.font_family) nextFont = data.font_family;
        setExtractError(null);
      } else {
        setExtractError(data.error || 'No se pudo analizar el logo.');
      }
    } catch {
      setExtractError('No se pudo analizar el logo. Revisa tu conexión.');
    }

    setPalette(nextPalette);
    setGiro(nextGiro);
    setToneOfVoice(nextTone);
    setFontFamily(nextFont);
        saveBrand({
      palette: nextPalette,
      giro: nextGiro,
      name,
      tone_of_voice: nextTone,
      font_family: nextFont,
    });
    setView('dashboard');
    setStep(1);
  };

  // Recorta el aire transparente del logo y devuelve su tamaño real
  const trimLogo = (src: string): Promise<{ image: string; w: number; h: number }> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const x = c.getContext('2d');
        if (!x) return resolve({ image: src, w: c.width, h: c.height });
        x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height).data;
        let minX = c.width, minY = c.height, maxX = -1, maxY = -1;
        for (let y = 0; y < c.height; y++) {
          for (let px = 0; px < c.width; px++) {
            if (d[(y * c.width + px) * 4 + 3] > 12) {
              if (px < minX) minX = px;
              if (px > maxX) maxX = px;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        if (maxX < 0) return resolve({ image: src, w: c.width, h: c.height });
        const pad = 4;
        const w = Math.min(c.width, maxX - minX + 1 + pad * 2);
        const h = Math.min(c.height, maxY - minY + 1 + pad * 2);
        const out = document.createElement('canvas');
        out.width = w;
        out.height = h;
        const ox = out.getContext('2d');
        if (!ox) return resolve({ image: src, w: c.width, h: c.height });
        ox.drawImage(c, minX - pad, minY - pad, w, h, 0, 0, w, h);
        // Un logo no tiene medios tonos: lo que queda a medias es velo del fondo.
        // Se vuelve opaco o se borra para que no aparezca el cuadro translucido.
        const od = ox.getImageData(0, 0, w, h);
        const op = od.data;
        for (let i = 0; i < op.length; i += 4) {
          const av = op[i + 3];
          if (av < 60) op[i + 3] = 0;
          else if (av < 190) op[i + 3] = Math.round(((av - 60) * 255) / 130);
          else op[i + 3] = 255;
        }
        ox.putImageData(od, 0, 0);
        resolve({ image: out.toDataURL('image/png'), w, h });
      };
      img.onerror = () => resolve({ image: src, w: 512, h: 512 });
      img.src = src;
    });
  // Quita el fondo magenta del logo que redibuja la IA y deja transparencia limpia
  const keyChroma = (src: string): Promise<string> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const x = c.getContext('2d');
        if (!x) return resolve('');
        x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height);
        const px = d.data;
        let solid = 0;
        for (let i = 0; i < px.length; i += 4) {
          const r = px[i];
          const g = px[i + 1];
          const b = px[i + 2];
          const mag = Math.max(0, Math.min(r, b) - g);
          if (mag > 150) {
            px[i + 3] = 0;
            continue;
          }
          if (mag > 0) {
            px[i] = Math.max(g, r - mag);
            px[i + 2] = Math.max(g, b - mag);
          }
          if (mag > 22) px[i + 3] = Math.round(px[i + 3] * (1 - (mag - 22) / 128));
          if (px[i + 3] > 40) solid++;
        }
        if (solid < (px.length / 4) * 0.012) return resolve('');
        x.putImageData(d, 0, 0);
        resolve(c.toDataURL('image/png'));
      };
      img.onerror = () => resolve('');
      img.src = src;
    });

  // Borra cualquier placa, tarjeta o sombra que la IA haya dejado detrás del logo:
  // solo elimina manchas de color parecido al borde, conectadas al borde del cuadro
  const stripPlate = (src: string): Promise<string> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const x = c.getContext('2d');
        if (!x) return resolve(src);
        x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, c.width, c.height);
        const px = d.data;
        const W = c.width;
        const H = c.height;
        let r0 = 0, g0 = 0, b0 = 0, n = 0;
        const sample = (i: number) => {
          if (px[i + 3] > 80) {
            r0 += px[i];
            g0 += px[i + 1];
            b0 += px[i + 2];
            n++;
          }
        };
        for (let xx = 0; xx < W; xx++) {
          sample(xx * 4);
          sample(((H - 1) * W + xx) * 4);
        }
        for (let yy = 0; yy < H; yy++) {
          sample(yy * W * 4);
          sample((yy * W + W - 1) * 4);
        }
        if (n < 8) return resolve(src);
        r0 /= n; g0 /= n; b0 /= n;
        const tol = 62;
        const seen = new Uint8Array(W * H);
        const stack: number[] = [];
        const push = (p: number) => {
          if (!seen[p]) {
            seen[p] = 1;
            stack.push(p);
          }
        };
        for (let xx = 0; xx < W; xx++) {
          push(xx);
          push((H - 1) * W + xx);
        }
        for (let yy = 0; yy < H; yy++) {
          push(yy * W);
          push(yy * W + W - 1);
        }
        let erased = 0;
        while (stack.length > 0) {
          const p = stack.pop() as number;
          const i = p * 4;
          if (px[i + 3] > 12) {
            const dr = px[i] - r0;
            const dg = px[i + 1] - g0;
            const db = px[i + 2] - b0;
            if (Math.sqrt(dr * dr + dg * dg + db * db) > tol) continue;
            px[i + 3] = 0;
            erased++;
          }
          const xx = p % W;
          const yy = (p - xx) / W;
          if (xx > 0) push(p - 1);
          if (xx < W - 1) push(p + 1);
          if (yy > 0) push(p - W);
          if (yy < H - 1) push(p + W);
        }
        if (erased < W * H * 0.03) return resolve(src);
        x.putImageData(d, 0, 0);
        resolve(c.toDataURL('image/png'));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    });

  // Brillo medio del fondo: decide si el logo va en blanco, en tinta o en su color
  const avgLum = (src: string): Promise<number> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = 48;
        c.height = 48;
        const x = c.getContext('2d');
        if (!x) return resolve(0);
        x.drawImage(img, 0, 0, 48, 48);
        const d = x.getImageData(0, 0, 48, 48).data;
        let sum = 0;
        for (let i = 0; i < d.length; i += 4)
          sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        resolve(Math.round(sum / (d.length / 4)));
      };
      img.onerror = () => resolve(0);
      img.src = src;
    });

  // Mide la energía por zona de la foto de fondo (dónde hay aire para el texto)
  const medirZonas = (src: string): Promise<{ arriba: number; abajo: number; izquierda: number; derecha: number; centro: number } | null> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const lado = 256;
          const c = document.createElement('canvas');
          c.width = lado;
          c.height = lado;
          const x = c.getContext('2d');
          if (!x) return resolve(null);
          x.drawImage(img, 0, 0, lado, lado);
          const d = x.getImageData(0, 0, lado, lado);
          resolve(energiaPorBanda({ data: d.data, width: lado, height: lado }));
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });

  // Pinta el logo de un color sin tocar su silueta
  const inkLogo = (src: string, color: string): Promise<string> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const x = c.getContext('2d');
        if (!x) return resolve(src);
        x.drawImage(img, 0, 0);
        x.globalCompositeOperation = 'source-in';
        x.fillStyle = color;
        x.fillRect(0, 0, c.width, c.height);
        resolve(c.toDataURL('image/png'));
      };
      img.onerror = () => resolve(src);
      img.src = src;
    });

  // Elimina un logo y todo lo derivado (recorte, medidas y variantes)
  const removeLogoAt = (index: number) => {
    const nextLogos = logos.filter((_, i) => i !== index);
    const nextTransparent = transparentLogos.filter((_, i) => i !== index);
    setLogos(nextLogos);
    setTransparentLogos(nextTransparent);
    setLogoMeta((prev) => prev.filter((_, i) => i !== index));
    setLogoVariants((prev) => prev.filter((_, i) => i !== index));
    fetch('/api/brand', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        logos: nextLogos.map((l) => l.preview),
        transparent_logos: nextTransparent,
        palette,
        giro,
        name,
        tone_of_voice: toneOfVoice,
        font_family: fontFamily,
      }),
    }).catch(() => {});
  };

        const handleGenerate = async () => {
        setView('loading');
    // Cronometro de la pieza: se toma el tiempo de cada etapa, no solo el total.
    const T0 = performance.now();
    const marcas: { k: string; v: number; d?: string }[] = [];
    const lap = (k: string, desde: number, d?: string) =>
      marcas.push({ k, v: Math.round(performance.now() - desde), d });
    setResultImageError(false);
    setImageError(null);
    setPaywall(false);

    // 1) Generar copy EN PARALELO con la imagen. Antes iba en fila y costaba segundos.
    const fallback = ['siempre es buen momento para un snack express😎'];
    const tCopy = performance.now();
    let variants: string[] = fallback;
    let headline = context.trim().slice(0, 40);
    const copyTask = (async () => {
      try {
        const res = await fetch('/api/generate-copy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            context: context || 'tu promoción',
            giro,
            tone_of_voice: toneOfVoice,
          }),
        });
        const data = await res.json();
        if (res.ok && Array.isArray(data.variants) && data.variants.length > 0) {
          variants = data.variants;
          if (data.headline) headline = data.headline;
        }
      } catch {
        // copy de respaldo
      }
    })();

    // 2) El brief: un modelo de vision mira las FOTOS DEL PRODUCTO y dice que es,
    // para quien es y en que lugar existe. Va en paralelo con el copy, no cuesta tiempo.
    const tBrief = performance.now();
    let brief: { cat?: string; que_es?: string; publico?: string; lugar?: string; luz?: string; detalle?: string; evitar?: string } | null = null;
    const briefTask = (async () => {
      if (generateFromScratch) return;
      const imgs = productImages.slice(0, 2).map((p) => p.preview);
      if (!imgs.length) return;
      try {
        const r = await fetch('/api/brief', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ images: imgs, context: context || '', giro }),
        });
        const d = await r.json();
        if (r.ok && d.brief) brief = d.brief;
      } catch {
        // sin brief: la escena se sortea entre todas
      }
    })();

            // 2) Generar el fondo (sin texto) y componer el texto encima
    let finalImage: string | null = null;
    let expedienteUrl: string | null = null;
    let bgUrlFinal: string | null = null;
    try {
      const imagesToSend = generateFromScratch
        ? []
        : productImages.slice(0, 3).map((p) => p.preview);
      const sizeHint = /(peque|mini|snack|individual|porci[oó]n|bolsita|chico|personal)/i.test(
        context
      )
        ? 'producto en presentación reducida: el empaque debe verse claramente más chico que el estándar, nunca del tamaño de una caja familiar; se ve individual, de una sola porción'
        : 'tamaño estándar del producto, a escala real';
      const pieceVariant = layoutTick.current++;
      await briefTask;
      const bNow = brief as unknown as { cat?: string } | null;
      lap('brief', tBrief, bNow?.cat ? `categoría: ${bNow.cat}` : 'sin brief');
      const tImg = performance.now();
      const bgRes = await fetch('/api/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          context: context || 'tu promoción',
          giro,
          palette,
          name,
          images: imagesToSend,
          size_hint: sizeHint,
          variant: pieceVariant,
          brief,
        }),
      });
      const bgData = await bgRes.json();
      lap('imagen de fondo', tImg, bgData.ms
        ? `modelo ${Math.round((bgData.ms.provider || 0) / 100) / 10}s · base ${bgData.ms.db || 0}ms · ${bgData.meta?.candidatas || '?'} escenas candidatas`
        : undefined);
      await copyTask;
      lap('copy', tCopy, `en paralelo con la imagen`);
      if (!bgRes.ok || !bgData.image) {
        setResultImageError(true);
        setImageError(bgData.error || 'No pudimos generar tu imagen.');
        if (bgRes.status === 402) setPaywall(true);
        finalImage = RESULT_IMAGE_PATH;
             } else {
        // Ya no se consulta el plan de visión: costaba segundos y además recortaba
        // el catálogo a una sola franja, que es lo que hacía repetir las piezas de cuatro en cuatro.
        const plan: { franja_libre?: string; producto?: string } | null = null;

        // Componer con Satori (texto profesional)
        const logoIdx = logos.length ? pieceVariant % logos.length : 0;
        const accentHex = palette.length ? palette[pieceVariant % palette.length] : palette[0];
        const bgLum = await avgLum(bgData.image);
        const zonas = await medirZonas(bgData.image);
        const tComp = performance.now();
        const compRes = await fetch('/api/compose-banner', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image: bgData.image,
            headline,
            name,
            accent: accentHex,
            logo: transparentLogos[logoIdx] || '',
            logo_w: logoMeta[logoIdx]?.w || 0,
            logo_h: logoMeta[logoIdx]?.h || 0,
            logo_white: logoVariants[logoIdx]?.white || '',
            logo_ink: logoVariants[logoIdx]?.ink || '',
            logo_lum: bgLum,
            zonas,
            variant: pieceVariant,
            plan,
            font_family: fontFamily,
          }),
        });
                const compData = await compRes.json();
        lap('composición', tComp, compData.ms
          ? `subida ${compData.ms.upload || 0}ms · fuentes ${compData.ms.fonts || 0}ms · render ${compData.ms.render || 0}ms`
          : undefined);
        if (compData.image) {
          finalImage = compData.image;
          expedienteUrl = typeof compData.expediente === 'string' ? compData.expediente : null;
          bgUrlFinal = typeof compData.bg_url === 'string' ? compData.bg_url : null;
        } else {
          setResultImageError(true);
          setImageError(compData.error || 'Error en la composición');
          finalImage = bgData.image;
        }
      }
    } catch {
      setResultImageError(true);
      setImageError('No pudimos generar tu imagen. Inténtalo de nuevo.');
      finalImage = RESULT_IMAGE_PATH;
    }

                setCopyVariants(variants);
    setCopy(variants[0]);
    marcas.push({ k: 'TOTAL', v: Math.round(performance.now() - T0), d: 'del clic al banner listo' });
    setTimings(marcas);
    setResultImage(finalImage);
    setView('result');

    // Guardar el diseño en el historial
    if (finalImage) {
      fetch('/api/designs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: finalImage,
          copy: variants,
          expediente_url: expedienteUrl,
          bg_url: bgUrlFinal,
        }),
      }).catch(() => {
        // si falla el guardado, no bloqueamos nada
      });
    }
  };

  const handleReset = () => {
    setView('onboarding');
    setStep(1);
    setLogos([]);
    setContext('');
    setProductImages([]);
    setGenerateFromScratch(false);
    setPalette([...DEFAULT_PALETTE]);
    setEditingPalette(false);
    setGiro(DEFAULT_GIRO);
    setEditingGiro(false);
    setResultImage(null);
    setResultImageError(false);
    setCopy('');
    setShareMenuOpen(false);
    setSelectedNetwork(null);
    setSelectedFormat(null);
    setError(null);
  };

    const handleDownload = async () => {
    if (!resultImage) return;
    fetch('/api/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'downloaded' }),
    }).catch(() => {});
    try {
      const res = await fetch(resultImage);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `banner-${Date.now()}.jpg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch {
      window.open(resultImage, '_blank');
    }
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
                              <div className="relative">
                        <button
              onClick={() => {
                setShowProfileHint(false);
                setProfileOpen((v) => !v);
              }}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-black text-sm font-medium text-white"
              aria-label="Perfil"
            >
              {user?.firstName?.charAt(0) ||
                user?.primaryEmailAddress?.emailAddress?.charAt(0) ||
                'U'}
            </button>

            {showProfileHint && (
              <div className="absolute right-0 top-11 z-20 w-64 rounded-lg border border-black bg-white p-3 text-xs shadow-lg">
                <p className="font-medium text-black">Tu marca quedó guardada 👋</p>
                <p className="mt-1 leading-relaxed text-neutral-600">
                  Aquí puedes ver y editar tus logos, colores y giro cuando quieras.
                </p>
                <button
                  onClick={() => setShowProfileHint(false)}
                  className="mt-2 rounded-full bg-black px-3 py-1.5 text-[10px] font-medium text-white"
                >
                  Entendido
                </button>
              </div>
            )}

            {profileOpen && (
              <div className="absolute right-0 top-11 z-10 w-56 rounded-lg border border-neutral-200 bg-white p-2 shadow-lg">
                <div className="border-b border-neutral-100 px-3 py-2">
                  <p className="text-[10px] uppercase tracking-[0.2em] text-neutral-400">
                    Perfil
                  </p>
                  <p className="truncate text-sm text-neutral-700">
                    {user?.primaryEmailAddress?.emailAddress}
                  </p>
                </div>
                                <button
                  onClick={() => {
                    setProfileOpen(false);
                    setView('brandkit');
                  }}
                  className="mt-1 w-full rounded-md px-3 py-2 text-left text-sm text-neutral-700 hover:bg-neutral-100"
                >
                  Mi marca
                </button>
                <button
                  onClick={() => {
                    setProfileOpen(false);
                    setView('designs');
                  }}
                  className="w-full rounded-md px-3 py-2 text-left text-sm text-neutral-700 hover:bg-neutral-100"
                >
                  Mis diseños
                </button>
                <div className="mt-1 border-t border-neutral-100 pt-1">
                  <SignOutButton>
                    <button className="w-full rounded-md px-3 py-2 text-left text-sm text-neutral-700 hover:bg-neutral-100">
                      Cerrar sesión
                    </button>
                  </SignOutButton>
                </div>
              </div>
            )}
          </div>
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
                    {logos.map((logo, i) => (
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
                            removeLogoAt(i);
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
                  onClick={handleOnboardingContinue}
                  disabled={logos.length === 0}
                  className="w-full rounded-full bg-black py-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  Continuar
                </button>
              </div>
            </motion.div>
          )}

          {/* ==================== EXTRACTING ==================== */}
          {view === 'extracting' && (
            <motion.div
              key="extracting"
              {...fade}
              className="flex flex-1 flex-col items-center justify-center"
            >
              <div className="flex flex-col items-center gap-6 text-center">
                <div className="relative">
                  <motion.div
                    animate={{
                      scale: [1, 1.15, 1],
                      opacity: [0.15, 0.3, 0.15],
                    }}
                    transition={{
                      duration: 2,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }}
                    className="absolute inset-0 rounded-full bg-neutral-300"
                  />
                  <motion.div
                    animate={{ scale: [1, 1.05, 1] }}
                    transition={{
                      duration: 1.6,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }}
                    className="relative flex h-20 w-20 items-center justify-center rounded-full border border-neutral-200 bg-white"
                  >
                                        {logos.length > 0 && (
                      <motion.img
                        key={extractingIndex}
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.3 }}
                        src={logos[extractingIndex % logos.length].preview}
                        alt=""
                        className="h-12 w-12 object-contain"
                      />
                    )}
                  </motion.div>
                </div>

                <div>
                  <p className="font-serif text-lg">Analizando tu logo…</p>
                  <p className="mt-1 text-xs text-neutral-500">
                    Extrayendo colores, giro y elementos
                  </p>
                </div>

                <div className="flex gap-1.5">
                  {[0, 1, 2].map((i) => (
                    <motion.div
                      key={i}
                      animate={{ opacity: [0.25, 1, 0.25] }}
                      transition={{
                        duration: 1.2,
                        repeat: Infinity,
                        delay: i * 0.2,
                      }}
                      className="h-1.5 w-1.5 rounded-full bg-black"
                    />
                  ))}
                </div>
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
              {extractError && (
                <p className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
                  {extractError}
                </p>
              )}

              {/* PALETA + GIRO — solo en Paso 1 */}
                            <AnimatePresence>
                {step === 1 && showExtracted && (
                  <motion.div
                    key="extracted"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="mb-6 overflow-hidden"
                  >
                                        <div className="space-y-4">
                      {/* Nombre */}
                      <div>
                        <span className="mb-2 block text-[10px] uppercase tracking-[0.2em] text-neutral-400">
                          Nombre del negocio
                        </span>
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Ej. Tacos El Güero"
                          className="w-full rounded-lg border border-neutral-200 px-4 py-3 text-sm outline-none focus:border-black"
                        />
                      </div>

                      {/* Logos sin fondo */}
                      {transparentLogos.length > 0 && (
                        <div>
                          <span className="mb-2 block text-[10px] uppercase tracking-[0.2em] text-neutral-400">
                            Logos sin fondo ({transparentLogos.length})
                          </span>
                          <div className="flex flex-wrap gap-2">
                            {transparentLogos.map((url, i) => (
                              <div
                                key={i}
                                className="group relative h-16 w-16 overflow-hidden rounded-lg border border-neutral-200"
                                style={{
                                  backgroundImage: 'repeating-conic-gradient(#eee 0 25%, #fff 0 50%)',
                                  backgroundSize: '16px 16px',
                                }}
                              >
                                <img src={url} alt="" className="h-full w-full object-contain" />
                                <button
                                  onClick={() => removeLogoAt(i)}
                                  className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black text-[10px] leading-none text-white"
                                  aria-label="Eliminar logo sin fondo"
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Paleta */}
                      <div>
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
                                className={`block h-10 w-10 rounded-full ring-1 ring-black/20 transition-transform ${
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
                                  onChange={(e) =>
                                    updateColor(index, e.target.value)
                                  }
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

                      {/* Giro */}
                      <div>
                        <div className="mb-2 flex items-center justify-between">
                          <span className="text-[10px] uppercase tracking-[0.2em] text-neutral-400">
                            Giro del negocio
                          </span>
                          <button
                            onClick={() => setEditingGiro((v) => !v)}
                            className="text-xs text-neutral-500 underline-offset-2 transition-colors hover:text-black hover:underline"
                          >
                            {editingGiro ? 'Listo' : 'Editar'}
                          </button>
                        </div>
                        {!editingGiro ? (
                          <p className="text-sm font-medium">{giro}</p>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {GIROS.map((g) => (
                              <button
                                key={g}
                                onClick={() => {
                                  setGiro(g);
                                  setEditingGiro(false);
                                }}
                                className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
                                  giro === g
                                    ? 'border-black bg-black text-white'
                                    : 'border-neutral-300 text-neutral-700 hover:border-black'
                                }`}
                              >
                                {g}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* STEP INDICATOR */}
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
                                                Nueva publicación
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
                              addProductImages(Array.from(e.dataTransfer.files)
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
                                className="h-6 w-6 rounded-full ring-1 ring-black/20"
                                style={{ backgroundColor: c }}
                                title={c}
                              />
                            ))}
                          </div>
                        </div>

                        <div className="border-t border-neutral-100 pt-4">
                          <p className="mb-1 text-[10px] uppercase tracking-widest text-neutral-400">
                            Giro
                          </p>
                          <p className="text-sm">{giro}</p>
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
                          <p className="mb-2 text-[10px] uppercase tracking-widest text-neutral-400">
                            Imágenes{' '}
                            {!generateFromScratch &&
                              `(${productImages.length})`}
                          </p>
                          {generateFromScratch ? (
                            <p className="text-sm">
                              Generar imagen desde cero con IA
                            </p>
                          ) : (
                            <div className="flex flex-wrap gap-2">
                              {productImages.map((img) => (
                                <div
                                  key={img.id}
                                  className="h-14 w-14 overflow-hidden rounded border border-neutral-100 bg-neutral-50"
                                >
                                  <img
                                    src={img.preview}
                                    alt={img.file.name}
                                    className="h-full w-full object-cover"
                                  />
                                </div>
                              ))}
                            </div>
                          )}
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
                            <div className="mb-6">
                <h2 className="font-serif text-2xl">Tu banner está listo</h2>
              </div>

              <div className="overflow-hidden rounded-lg border border-neutral-200 bg-neutral-50">
                {resultImageError ? (
                  <div className="flex aspect-[1200/630] flex-col items-center justify-center gap-3 px-6 text-center text-xs text-neutral-500">
                    <p>{imageError || 'No pudimos generar tu imagen. Inténtalo de nuevo.'}</p>
                    {paywall && (
                      <button
                        onClick={handleSubscribe}
                        className="rounded-full bg-black px-6 py-3 text-xs font-medium text-white hover:bg-neutral-800"
                      >
                        Suscríbete
                      </button>
                    )}
                  </div>
                ) : (
                  <img
                    src={resultImage}
                    alt="Banner generado"
                    className="h-auto w-full"
                    onError={() => setResultImageError(true)}
                  />
                )}
              </div>

              {timings.length > 0 && (
                <details className="mt-3 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-[11px] text-neutral-600">
                  <summary className="cursor-pointer select-none">
                    Tiempos de esta pieza
                    <span className="ml-2 font-mono text-neutral-400">
                      {Math.round((timings.find((x) => x.k === 'TOTAL')?.v || 0) / 100) / 10}s
                    </span>
                  </summary>
                  <div className="mt-2 space-y-1 font-mono">
                    {timings.map((t) => (
                      <div key={t.k} className="flex flex-wrap justify-between gap-x-3">
                        <span>{t.k}</span>
                        <span className="text-right">
                          <span className={t.k === 'TOTAL' ? 'font-bold text-neutral-900' : ''}>
                            {Math.round(t.v / 100) / 10}s
                          </span>
                          {t.d ? <span className="text-neutral-400"> · {t.d}</span> : null}
                        </span>
                      </div>
                    ))}
                  </div>
                </details>
              )}

                            {/* Acciones del banner */}
              <div className="mt-4 flex items-stretch gap-3">
                <button
                  onClick={handleDownload}
                  className="flex-1 rounded-full bg-black py-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
                >
                  Descargar
                </button>
                <button
                  onClick={() => setShareMenuOpen((v) => !v)}
                  style={{ backgroundColor: '#FBC8D6' }}
                  className="flex w-14 items-center justify-center rounded-full text-black transition-opacity hover:opacity-90"
                  aria-label="Compartir"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="18" cy="5" r="3" />
                    <circle cx="6" cy="12" r="3" />
                    <circle cx="18" cy="19" r="3" />
                    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                  </svg>
                </button>
              </div>

              <button
                onClick={handleNewDesign}
                className="mt-3 w-full rounded-full bg-black py-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
              >
                Nuevo diseño
              </button>

              {/* Copy sugerido */}
              <div className="mt-6 rounded-lg border border-neutral-200 p-4">
                <p className="mb-3 text-[10px] uppercase tracking-widest text-neutral-400">
                  Copy sugerido
                </p>
                <div className="space-y-3">
                  {copyVariants.map((v, i) => (
                    <div key={i} className="flex items-start gap-2">
                      <p className="flex-1 font-serif text-base leading-relaxed">
                        <span className="mr-1 text-neutral-400">{i + 1}.</span>
                        {v}
                      </p>
                      <button
                        onClick={() => copyToClipboard(v, i)}
                        className="shrink-0 rounded-full border border-neutral-300 px-3 py-1 text-xs text-neutral-600 transition-colors hover:border-black hover:text-black"
                      >
                        {copiedIndex === i ? '¡Copiado!' : 'Copiar'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <AnimatePresence>
                {shareMenuOpen && (
                  <motion.div
                    key="share-menu"
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="mt-3 rounded-lg border border-neutral-200 bg-white p-4">
                      <p className="mb-2 text-[10px] uppercase tracking-widest text-neutral-400">
                        Red social
                      </p>
                      <div className="mb-4 grid grid-cols-3 gap-2">
                        {NETWORKS.map((n) => (
                          <button
                            key={n.id}
                            onClick={() =>
                              setSelectedNetwork((prev) =>
                                prev === n.id ? null : n.id
                              )
                            }
                            className={`rounded-lg border px-2 py-2 text-xs transition-colors ${
                              selectedNetwork === n.id
                                ? 'border-black bg-black text-white'
                                : 'border-neutral-200 hover:border-black'
                            }`}
                          >
                            {n.label}
                          </button>
                        ))}
                      </div>

                      <p className="mb-2 text-[10px] uppercase tracking-widest text-neutral-400">
                        Formato
                      </p>
                      <div className="mb-4 grid grid-cols-3 gap-2">
                        {FORMATS.map((f) => (
                          <button
                            key={f.id}
                            onClick={() =>
                              setSelectedFormat((prev) =>
                                prev === f.id ? null : f.id
                              )
                            }
                            className={`rounded-lg border px-2 py-2 text-xs transition-colors ${
                              selectedFormat === f.id
                                ? 'border-black bg-black text-white'
                                : 'border-neutral-200 hover:border-black'
                            }`}
                          >
                            <span className="block">{f.label}</span>
                            <span className="block text-[10px] opacity-60">
                              {f.ratio}
                            </span>
                          </button>
                        ))}
                      </div>

                      <button
                        disabled={!selectedNetwork || !selectedFormat}
                        onClick={() => {
                          // Simulación de publicación
                          setShareMenuOpen(false);
                        }}
                        className="w-full rounded-full bg-black py-3 text-xs font-medium text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-30"
                      >
                        Publicar (simulado)
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* FASE 2 · Barra de chat reservada */}
              <div
                id="chat-bar-slot"
                className="mt-6 hidden"
                aria-hidden="true"
                data-phase="2-pending"
              >
                {/* <ChatBar bannerId={...} onRefine={...} /> */}
              </div>
            </motion.div>
          )}
                  {view === 'brandkit' && (
            <motion.div key="brandkit" {...fade} className="flex flex-1 flex-col">
              <div className="mb-6 flex items-center justify-between">
                                <h2 className="font-serif text-3xl">Mi marca</h2>
                <button
                  onClick={() => setView(logos.length === 0 ? 'onboarding' : 'dashboard')}
                  className="text-xs text-neutral-500 underline hover:text-black"
                >
                  Volver
                </button>
              </div>

                            <div className="mb-6">
                <span className="mb-2 block text-[10px] uppercase tracking-[0.2em] text-neutral-400">
                  Nombre del negocio
                </span>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Tacos El Güero"
                  className="w-full rounded-lg border border-neutral-200 px-4 py-3 text-sm outline-none focus:border-black"
                />
              </div>

                            {/* Logos sin fondo */}
              {transparentLogos.length > 0 && (
                <div className="mb-6">
                  <p className="mb-2 text-[10px] uppercase tracking-[0.2em] text-neutral-400">
                    Logos sin fondo ({transparentLogos.length})
                  </p>
                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                    {transparentLogos.map((url, i) => (
                      <div
                        key={i}
                        className="group relative aspect-square overflow-hidden rounded-lg border border-neutral-200"
                        style={{
                          backgroundImage: 'repeating-conic-gradient(#eee 0 25%, #fff 0 50%)',
                          backgroundSize: '16px 16px',
                        }}
                      >
                        <img src={url} alt="" className="h-full w-full object-contain" />
                        <button
                          onClick={() => removeLogoAt(i)}
                          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black text-xs text-white"
                          aria-label="Eliminar logo sin fondo"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Logos */}
              <div className="mb-6">
                <p className="mb-2 text-[10px] uppercase tracking-[0.2em] text-neutral-400">
                  Logos ({logos.length})
                </p>
                {logos.length > 0 ? (
                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
                    {logos.map((logo, i) => (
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
                          onClick={() => removeLogoAt(i)}
                          className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-black text-xs text-white"
                          aria-label="Eliminar logo"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-neutral-500">Aún no tienes logos.</p>
                )}

                <button
                  onClick={() => logoInputRef.current?.click()}
                  className="mt-3 rounded-full border border-neutral-300 px-4 py-2 text-xs font-medium transition-colors hover:border-black"
                >
                  + Agregar logo
                </button>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => {
                    if (e.target.files) addLogos(Array.from(e.target.files));
                    e.target.value = '';
                  }}
                  className="hidden"
                />
              </div>

              <div className="mb-6">
                <span className="mb-2 block text-[10px] uppercase tracking-[0.2em] text-neutral-400">
                  Paleta de colores
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {palette.map((color, index) => (
                    <div key={index} className="relative">
                      <label
                        className="block h-10 w-10 cursor-pointer rounded-full ring-1 ring-black/20 transition-transform hover:scale-105"
                        style={{ backgroundColor: color }}
                        aria-label={`Color ${index + 1}`}
                      >
                        <input
                          type="color"
                          value={color}
                          onChange={(e) => updateColor(index, e.target.value)}
                          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                        />
                      </label>
                      {palette.length > 1 && (
                        <button
                          onClick={() => removeColor(index)}
                          className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black text-[10px] leading-none text-white shadow-sm"
                          aria-label="Eliminar color"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  ))}
                  {palette.length < MAX_PALETTE && (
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

              <div className="mb-6">
                <span className="mb-2 block text-[10px] uppercase tracking-[0.2em] text-neutral-400">
                  Giro del negocio
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {GIROS.map((g) => (
                    <button
                      key={g}
                      onClick={() => setGiro(g)}
                      className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
                        giro === g
                          ? 'border-black bg-black text-white'
                          : 'border-neutral-300 text-neutral-700 hover:border-black'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-auto flex gap-3">
                <button
                  onClick={() => setView(logos.length === 0 ? 'onboarding' : 'dashboard')}
                  className="rounded-full border border-neutral-300 px-6 py-4 text-sm font-medium transition-colors hover:border-black"
                >
                  Cancelar
                </button>
                <button
                  onClick={async () => {
                    await saveBrand();
                    setView('dashboard');
                  }}
                  className="flex-1 rounded-full bg-black py-4 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
                >
                  Guardar cambios
                </button>
              </div>
            </motion.div>
          )}

                  {view === 'designs' && (
            <motion.div key="designs" {...fade} className="flex flex-1 flex-col">
              <div className="mb-6 flex items-center justify-between">
                <h2 className="font-serif text-3xl">Mis diseños</h2>
                <button
                  onClick={() => setView('dashboard')}
                  className="text-xs text-neutral-500 underline hover:text-black"
                >
                  Volver
                </button>
              </div>

              {designs.length === 0 ? (
                <p className="text-sm text-neutral-500">Aún no tienes diseños guardados.</p>
              ) : (
                <div className="grid grid-cols-2 gap-4">
                  {designs.map((d) => (
                    <a
                      key={d.id}
                      href={d.image_url}
                      target="_blank"
                      rel="noreferrer"
                      className="overflow-hidden rounded-lg border border-neutral-200 bg-neutral-50"
                    >
                      <img
                        src={d.image_url}
                        alt="Diseño"
                        className="aspect-square w-full object-cover"
                      />
                    </a>
                  ))}
                </div>
              )}
            </motion.div>
          )}

        </AnimatePresence>

        {/* Footer */}
                <footer className="mt-6 border-t border-neutral-100 pt-6 text-xs text-neutral-400">
          <div className="flex justify-between">
            <span>© {new Date().getFullYear()} Rio Bravo Labs</span>
            <span>Hecho para microempresarios</span>
          </div>
                    <div className="mt-2 flex gap-4">
            <a href="/privacidad" className="hover:text-black">Privacidad</a>
            <a href="/terminos" className="hover:text-black">Términos</a>
          </div>
          <p className="mt-1 text-[10px] uppercase tracking-[0.2em] text-neutral-400">
            MVP · v0.6
          </p>
        </footer>
      </div>
    </main>
  );
}
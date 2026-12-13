import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { createClient } from '@supabase/supabase-js';
import { createElement } from 'react';
import { ImageResponse } from 'next/og';
import { luminancia } from '@/lib/evaluacion';

export const runtime = 'edge';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const h = createElement;
const INK = '#111111';
const WHITE = '#FFFFFF';
const PAPER = '#F2EDE6';
const ONYX = '#141414';

// Recursos de texto: una gramática de piezas, no una plantilla.
// Recurso, superficie y posición se eligen según la foto (brillo y aire).
type Recurso = 'franja' | 'caja' | 'barra' | 'limpio' | 'sombra';
type Zonas = { arriba: number; abajo: number; izquierda: number; derecha: number; centro: number };

const RECURSOS: Recurso[] = ['franja', 'caja', 'barra', 'limpio', 'sombra'];

const SCRIM_BOTTOM =
  'linear-gradient(to top, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.30) 55%, rgba(0,0,0,0) 100%)';
const SCRIM_TOP =
  'linear-gradient(to bottom, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.30) 55%, rgba(0,0,0,0) 100%)';

function fontSlug(name: string) {
  return name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
}

async function fetchFace(slug: string, weight: number, italic = false): Promise<ArrayBuffer | null> {
  try {
    const style = italic ? 'italic' : 'normal';
    const res = await fetch(
      `https://cdn.jsdelivr.net/npm/@fontsource/${slug}/files/${slug}-latin-${weight}-${style}.woff`
    );
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

async function firstFace(slug: string, weights: number[], italic = false) {
  for (const w of weights) {
    const data = await fetchFace(slug, w, italic);
    if (data) return data;
  }
  return null;
}

const FACE_CACHE = new Map<string, ArrayBuffer | null>();

async function faceCached(slug: string, weight: number, italic = false) {
  const k = slug + '|' + weight + '|' + italic;
  if (FACE_CACHE.has(k)) return FACE_CACHE.get(k) as ArrayBuffer | null;
  const b = await fetchFace(slug, weight, italic);
  FACE_CACHE.set(k, b);
  return b;
}

async function loadFonts(family: string | null) {
  const name = family || 'Inter';
  const slug = fontSlug(name);
  const [d800, d400, it] = await Promise.all([
    faceCached(slug, 800),
    faceCached(slug, 400),
    faceCached(slug, 800, true),
  ]);
  let display = d800;
  let body = d400;
  if (!display) {
    const [i8, i4] = await Promise.all([faceCached('inter', 800), faceCached('inter', 400)]);
    display = i8;
    body = body || i4;
  }
  body = body || display;
  if (!display || !body) throw new Error('No se pudo cargar la tipografía');
  return { name, display, body, italic: it || null };
}

function rgb(hex: string) {
  const clean = (hex || '').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const n = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(n)) return { r: 220, g: 38, b: 38 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function brightness(hex: string) {
  const { r, g, b } = rgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function splitTitle(text: string): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean).slice(0, 9);
  if (words.length <= 2) return [words.join(' ')];
  const total = words.join(' ').length;
  let best = 1;
  let bestDiff = Number.MAX_SAFE_INTEGER;
  for (let i = 1; i < words.length; i++) {
    const left = words.slice(0, i).join(' ').length;
    const diff = Math.abs(left - (total - left));
    if (diff < bestDiff) { bestDiff = diff; best = i; }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

function base64ToBytes(base64: string): Uint8Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export async function POST(req: Request) {
  const T0 = Date.now();
  const ms: Record<string, number> = {};
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    ms.auth = Date.now() - T0;

    const body = await req.json();
    const image: string = body.image || '';
    const headline: string = (body.headline || '').trim().slice(0, 64) || 'Visítanos hoy';
    const accent: string = body.accent || '#DC2626';
    const fontFamily: string | null = body.font_family || null;
    const logoColor: string = body.logo || '';
    const logoWhite: string = body.logo_white || '';
    const logoInk: string = body.logo_ink || '';
    const logoW = Number(body.logo_w) || 0;
    const logoH = Number(body.logo_h) || 0;
    const logoLum = Number(body.logo_lum) || 0;
    const zonas: Zonas | null = body.zonas && typeof body.zonas === 'object' ? (body.zonas as Zonas) : null;

    if (!image) return NextResponse.json({ error: 'Falta la imagen de fondo' }, { status: 400 });

    const parts = image.split(';base64,');
    const base64 = parts[1] || '';
    const isJpg = (parts[0] || '').includes('jpeg') || (parts[0] || '').includes('jpg');
    const contentType = isJpg ? 'image/jpeg' : 'image/png';
    const ext = isJpg ? 'jpg' : 'png';
    const path = `banners/${userId}/${crypto.randomUUID()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('banners')
      .upload(path, base64ToBytes(base64).buffer as ArrayBuffer, { contentType });
    if (uploadError) {
      return NextResponse.json({ error: `Upload: ${uploadError.message}` }, { status: 500 });
    }
    const bgUrl = supabase.storage.from('banners').getPublicUrl(path).data.publicUrl;
    ms.upload = Date.now() - T0;

    const font = await loadFonts(fontFamily);
    ms.fonts = Date.now() - T0;

    const t = splitTitle(headline);
    // La línea que carga el dato (porcentaje, precio) es la dominante; si no hay
    // dato, la última. El tamaño se calcula sobre esa línea, no sobre el promedio.
    const tieneDato = (s?: string) => !!s && /(\d+\s*%|\$\s*\d+|\d{1,3}\s*pesos)/i.test(s);
    const iDom = tieneDato(t[1]) ? 1 : tieneDato(t[0]) ? 0 : t.length - 1;
    const dom = t[iDom] || '';
    const seg = t.length > 1 ? (iDom === 0 ? t[1] : t[0]) : '';
    const longest = Math.max(dom.length, 1);
    const bright = brightness(accent);
    const onAccent = bright > 150 ? INK : WHITE;

    // Elección adaptativa: recurso (rota para variar), superficie (por brillo de foto),
    // posición (por la zona con menos detalle, si llega medida).
    const variant = Math.abs(Number(body.variant) || 0);
    const recurso: Recurso = RECURSOS[variant % RECURSOS.length];
    // Si no sabemos la luminancia del logo, la superficie se elige por la variante
    // que de verdad vamos a dibujar: blanco pide fondo oscuro, tinta pide claro.
    const superficie: 'paper' | 'ink' | 'accent' =
      logoLum > 0
        ? logoLum < 110 ? 'paper' : logoLum > 160 ? 'ink' : 'accent'
        : logoWhite ? 'ink' : logoInk ? 'paper' : 'accent';
    const surfColor = superficie === 'paper' ? PAPER : superficie === 'ink' ? ONYX : accent;
    const textOn = superficie === 'paper' ? INK : superficie === 'ink' ? WHITE : onAccent;
    const arriba = zonas ? (zonas.arriba ?? 1) < (zonas.abajo ?? 1) : variant % 2 === 0;

    const expedienteId = crypto.randomUUID();
    const uso: Record<string, any> = { recurso, superficie, lado: arriba ? 'arriba' : 'abajo' };

    const root = {
      width: '100%',
      height: '100%',
      display: 'flex',
      position: 'relative' as const,
      backgroundImage: `url(${bgUrl})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      fontFamily: font.name,
      color: WHITE,
    };

    const logoFor = (sf: string) => {
      if (sf === 'paper') return logoInk || logoColor;
      if (sf === 'ink') return logoWhite || logoColor;
      if (sf === 'accent') return onAccent === INK ? logoInk || logoColor : logoWhite || logoColor;
      if (logoLum > 0) {
        if (logoLum < 110) return logoWhite || logoColor;
        if (logoLum > 182) return logoInk || logoColor;
        return logoColor || logoWhite;
      }
      return logoWhite || logoColor;
    };

    const logoBox = (maxH: number, maxW: number, src: string) => {
      if (!src) return null;
      if (logoW > 0 && logoH > 0) {
        const k = Math.min(maxH / logoH, maxW / logoW);
        const w = Math.max(1, Math.min(Math.round(logoW * k), maxW));
        const ht = Math.max(1, Math.min(Math.round(logoH * k), maxH));
        return h('div', { style: { display: 'flex', width: w, height: ht } },
          h('img', { src, style: { width: w, height: ht, objectFit: 'contain' as const } }));
      }
      return h('img', { src, style: { width: maxW, height: maxH, objectFit: 'contain' as const } });
    };

    const sizeFor = (available: number) =>
      Math.max(44, Math.min(118, Math.floor(available / longest / 0.52)));

    const textNodes = (size: number, c1: string, c2: string) => {
      const pares = [
        { txt: t[0], dom: iDom === 0 },
        ...(t[1] ? [{ txt: t[1], dom: iDom === 1 }] : []),
      ];
      return pares.map((p) =>
        h('div', {
          style: {
            display: 'flex',
            fontSize: Math.round(p.dom ? size : size * 0.6),
            fontWeight: p.dom ? 900 : 500,
            lineHeight: 0.98,
            letterSpacing: -Math.round((p.dom ? size : size * 0.6) * 0.02),
            color: p.dom ? c2 : c1,
          },
        }, p.txt)
      );
    };

    const scrimLocal = h('div', {
      style: {
        position: 'absolute' as const,
        left: 0,
        right: 0,
        ...(arriba ? { top: 0, height: 340 } : { bottom: 0, height: 340 }),
        backgroundImage: arriba ? SCRIM_TOP : SCRIM_BOTTOM,
      },
    });

    const bloqueFoto = (size: number, c1: string, c2: string, extra?: any) => {
      const lg = logoBox(56, 200, logoWhite || logoColor);
      return h('div', {
        style: {
          position: 'absolute' as const,
          left: 64,
          right: 64,
          ...(arriba ? { top: 56 } : { bottom: 56 }),
          display: 'flex',
          flexDirection: 'column' as const,
          gap: 12,
          alignItems: 'flex-start',
          maxWidth: 880,
        },
      }, lg, ...textNodes(size, c1, c2), extra || null);
    };

    let element: any;

    if (recurso === 'franja') {
      const BAND_H = [64, 80, 96][variant % 3];
      const bandLogoW = logoW > 0 && logoH > 0 ? Math.min(BAND_H * 3, Math.round((logoW / logoH) * BAND_H)) : 220;
      const bandCol = 1024 - 112 - bandLogoW - 28;
      const bandFont = Math.max(34, Math.min(92, Math.floor((bandCol * 2) / (0.52 * Math.max(longest, 1)))));
      const col = h('div', { style: { display: 'flex', flexDirection: 'column' as const, gap: 4, flex: 1, alignItems: 'flex-start' } },
        ...textNodes(Math.min(bandFont, sizeFor(bandCol)), textOn, textOn));
      const lg = logoBox(BAND_H, BAND_H * 3, logoFor(superficie));
      element = h('div', { style: root }, h('div', {
        style: {
          position: 'absolute' as const,
          left: 0,
          right: 0,
          ...(arriba ? { top: 0 } : { bottom: 0 }),
          display: 'flex',
          alignItems: 'center',
          gap: 28,
          padding: '26px 56px',
          backgroundColor: surfColor,
        },
      }, lg, col));
    } else if (recurso === 'caja') {
      const lg = logoBox(72, 220, logoFor(superficie));
      element = h('div', { style: root }, h('div', {
        style: {
          position: 'absolute' as const,
          left: 64,
          right: 64,
          ...(arriba ? { top: 64 } : { bottom: 64 }),
          display: 'flex',
          alignItems: 'center',
          gap: 24,
          padding: '24px 32px',
          backgroundColor: surfColor,
          borderRadius: 16,
          maxWidth: 880,
        },
      }, lg, h('div', { style: { display: 'flex', flexDirection: 'column' as const, gap: 6, flex: 1 } }, ...textNodes(sizeFor(600), textOn, textOn))));
    } else if (recurso === 'barra') {
      const barrita = h('div', { style: { width: 96, height: 10, backgroundColor: accent } });
      element = h('div', { style: root }, scrimLocal, bloqueFoto(sizeFor(880), WHITE, WHITE, barrita));
    } else if (recurso === 'sombra') {
      element = h('div', { style: root }, scrimLocal, bloqueFoto(sizeFor(880), WHITE, accent));
    } else {
      element = h('div', { style: root }, scrimLocal, bloqueFoto(sizeFor(880), WHITE, WHITE));
    }

    const fonts: any[] = [
      { name: font.name, data: font.body, weight: 400, style: 'normal' },
      { name: font.name, data: font.display, weight: 700, style: 'normal' },
      { name: font.name, data: font.display, weight: 800, style: 'normal' },
    ];
    if (font.italic) fonts.push({ name: font.name, data: font.italic, weight: 800, style: 'italic' });

    const tRender = Date.now();
    const response = new ImageResponse(element, { width: 1024, height: 1024, fonts });
    const buf = await response.arrayBuffer();
    ms.render = Date.now() - tRender;

    let expedienteUrl: string | null = null;
    try {
      const registro = {
        v: 1,
        id: expedienteId,
        creado: new Date().toISOString(),
        user: userId,
        bg_url: bgUrl,
        headline,
        lineas: t,
        acento: accent,
        texto_sobre_acento: textOn,
        uso,
        fuente: font.name,
        logo: { alto: logoH, luz: logoLum },
        ms,
      };
      const ePath = `${userId}/expedientes/${expedienteId}.json`;
      const { error: eErr } = await supabase.storage
        .from('banners')
        .upload(ePath, JSON.stringify(registro), { contentType: 'application/json' });
      if (!eErr) expedienteUrl = supabase.storage.from('banners').getPublicUrl(ePath).data.publicUrl;
    } catch {
      // si falla el registro, el banner sale igual
    }
    ms.expediente = Date.now() - T0;
    ms.total = Date.now() - T0;

    const lumTxt = luminancia(textOn);
    const lumFondo = luminancia(surfColor);
    const cTexto = Math.round(((Math.max(lumTxt, lumFondo) + 0.05) / (Math.min(lumTxt, lumFondo) + 0.05)) * 100) / 100;

    return NextResponse.json({
      image: `data:image/png;base64,${arrayBufferToBase64(buf)}`,
      diagnostico: {
        dominante_px: Math.round(sizeFor(880)),
        secundaria_px: seg ? Math.round(sizeFor(880) * 0.6) : 0,
        contraste_texto: cTexto,
        superficie,
        logo: superficie === 'paper' ? 'ink' : superficie === 'ink' ? 'white' : onAccent === INK ? 'ink' : 'white',
      },
      ms,
      expediente: expedienteUrl,
      bg_url: bgUrl,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}

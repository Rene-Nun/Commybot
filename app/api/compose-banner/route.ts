import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { createClient } from '@supabase/supabase-js';
import { createElement } from 'react';
import { ImageResponse } from 'next/og';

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

// sf = superficie: accent (color de marca) · paper (crema) · ink (negro) · none (sobre foto)
const LAYOUTS = [
  { m: 'plain', z: 'bl', s: 'bold', lg: 'br', sf: 'none' },
  { m: 'plain', z: 'br', s: 'caps', lg: 'bl', sf: 'none' },
  { m: 'plain', z: 'tl', s: 'mixed', lg: 'br', sf: 'none' },
  { m: 'band', z: 'bl', s: 'band', lg: 'band', sf: 'paper' },
  { m: 'band', z: 'br', s: 'band', lg: 'band', sf: 'ink' },
  { m: 'panel', z: 'bl', s: 'panel', lg: 'panel', sf: 'accent' },
  { m: 'panel', z: 'br', s: 'panel', lg: 'panel', sf: 'ink' },
  { m: 'box', z: 'br', s: 'box', lg: 'bl', sf: 'accent' },
  { m: 'box', z: 'tl', s: 'box', lg: 'br', sf: 'paper' },
  { m: 'wash', z: 'bl', s: 'caps', lg: 'tr', sf: 'accent' },
  { m: 'plain', z: 'br', s: 'italic', lg: 'bl', sf: 'none' },
  { m: 'panel', z: 'br', s: 'panel', lg: 'panel', sf: 'paper' },
  { m: 'band', z: 'tl', s: 'band', lg: 'band', sf: 'paper' },
  { m: 'band', z: 'tr', s: 'band', lg: 'band', sf: 'ink' },
];

// Motor combinatorio: cada variante cae en una combinacion distinta de superficie,
// posicion, trato tipografico y tamano. No es una lista de plantillas, es una mezcla.
function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GEN_Z = ['bl', 'tr', 'tl', 'br'];
const CATALOG: any[] = Array.from({ length: 72 }, (_, i) => {
  // 3 de cada 4 piezas salen del motor; la cuarta usa un formato de la tabla clasica
  if (i % 4 === 3) return LAYOUTS[Math.floor(i / 4) % LAYOUTS.length];
  return { m: 'gen', z: GEN_Z[i % 4], s: 'bold', lg: 'bl', sf: 'none', gi: i };
});

const ZONE: Record<string, Record<string, any>> = {
  bl: { left: 64, bottom: 64 },
  br: { right: 64, bottom: 64 },
  tl: { left: 64, top: 72 },
  tr: { right: 64, top: 72 },
  center: { left: 72, right: 72, top: 0, bottom: 0, justifyContent: 'center', alignItems: 'center' },
};

const SCRIM_BOTTOM =
  'linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.34) 40%, rgba(0,0,0,0) 66%)';
const SCRIM_TOP =
  'linear-gradient(to bottom, rgba(0,0,0,0.90) 0%, rgba(0,0,0,0.34) 42%, rgba(0,0,0,0) 100%)';
const VIGNETTE =
  'linear-gradient(to top, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0.10) 15%, rgba(0,0,0,0) 28%)';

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
  // las tres caras a la vez: antes se pedian en fila y cada una costaba una ida y vuelta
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
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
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
  // Cronometro: cada etapa se mide por separado para saber donde se va el tiempo.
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
    const longest = Math.max(t[0].length, (t[1] || '').length, 1);
    const bright = brightness(accent);
    const onAccent = bright > 150 ? INK : WHITE;
    const accentOnPhoto = bright < 90 ? WHITE : accent;

    // El plan de visión dice dónde quedó libre el fondo: solo se usan layouts que quepan ahí
    const rawPlan = body.plan && typeof body.plan === 'object' ? body.plan : null;
    const libre =
      rawPlan && typeof rawPlan.franja_libre === 'string' ? rawPlan.franja_libre.toLowerCase() : '';
    const cabe = (z: string) => {
      if (!libre || libre === 'ninguna') return true;
      if (libre === 'arriba') return z[0] === 't';
      if (libre === 'abajo') return z[0] === 'b';
      if (libre === 'izquierda') return z[1] === 'l';
      if (libre === 'derecha') return z[1] === 'r';
      return true;
    };
    const pool = CATALOG.map((c, i) => ({ c, i })).filter((x) => cabe(x.c.z));
    const order = pool.length > 0 ? pool : CATALOG.map((c, i) => ({ c, i }));
    const idx = order[Math.floor(Math.random() * order.length)].i;
    const cfg = CATALOG[idx];
    // Expediente: todo lo que el compositor decidio queda registrado, no se tira.
    const expedienteId = crypto.randomUUID();
    const uso: Record<string, any> = { tipo: cfg.m, zona: cfg.z, borde: 'clasico', tratamiento: cfg.s, escala: 1 };
    const align = (cfg.z === 'br' ? 'right' : cfg.z === 'center' ? 'center' : 'left') as
      | 'left'
      | 'right'
      | 'center';
    const alignItems = align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start';

    const sizeFor = (available: number) =>
      Math.max(42, Math.min(88, Math.floor(available / longest / 0.56)));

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

    const surfColor = cfg.sf === 'accent' ? accent : cfg.sf === 'paper' ? PAPER : cfg.sf === 'ink' ? ONYX : '';
    const textOn = cfg.sf === 'accent' ? onAccent : cfg.sf === 'paper' ? INK : WHITE;

    // Elige la versión del logo que contrasta con la superficie donde se va a imprimir
    const logoFor = (sf: string) => {
      if (sf === 'paper') return logoInk || logoColor;
      if (sf === 'ink') return logoWhite || logoColor;
      if (sf === 'accent') return onAccent === INK ? logoInk || logoColor : logoWhite || logoColor;
      // Sobre foto manda el brillo del area: blanco en lo oscuro, tinta en lo claro,
      // y el color original de la marca cuando el fondo admite los dos.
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
        const k = Math.min(maxH / logoH, maxW / logoW, 1.4);
        const w = Math.max(1, Math.min(Math.round(logoW * k), maxW));
        const ht = Math.max(1, Math.min(Math.round(logoH * k), maxH));
        return h(
          'div',
          { style: { display: 'flex', width: w, height: ht } },
          h('img', { src, style: { width: w, height: ht, objectFit: 'contain' as const } })
        );
      }
      return h('img', { src, style: { width: maxW, height: maxH, objectFit: 'contain' as const } });
    };

    // Tres alturas que se alternan: 148, 176 y 198 px. Ni chico ni tapando la foto.
    const LOGO_H = [148, 176, 198][Math.abs(Number(body.variant) || 0) % 3];

    // Si el logo caería en la misma hilera que el texto, se manda a la esquina opuesta en diagonal
    const safeLogoZone = (zone: string) => {
      const textRow = cfg.z === 'tl' || cfg.z === 'tr' ? 't' : cfg.z === 'center' ? 'c' : 'b';
      if (zone.charAt(0) !== textRow) return zone;
      return zone === 'bl' ? 'tl' : zone === 'br' ? 'tr' : zone === 'tl' ? 'bl' : zone === 'tr' ? 'br' : zone;
    };

    const logoCorner = (zone: string) =>
      logoColor && zone !== 'band' && zone !== 'panel'
        ? h(
            'div',
            { style: { position: 'absolute' as const, display: 'flex', ...(ZONE[safeLogoZone(zone)] || ZONE.bl) } },
            logoBox(LOGO_H, LOGO_H * 3, logoFor('none'))
          )
        : null;

    const textNodes = (style: string, size: number, c1: string, c2: string) => {
      const base = {
        display: 'flex' as const,
        fontSize: size,
        fontWeight: 800,
        lineHeight: 1.06,
        letterSpacing: -1,
        color: c1,
        textAlign: align,
      };
      if (style === 'caps') {
        return [
          h('div', { style: { ...base, letterSpacing: -2, lineHeight: 1.02, textTransform: 'uppercase' as const } }, t[0]),
          t[1]
            ? h('div', { style: { ...base, color: c2, letterSpacing: -2, lineHeight: 1.02, textTransform: 'uppercase' as const } }, t[1])
            : null,
        ];
      }
      if (style === 'mixed') {
        return [
          h('div', { style: { ...base, fontSize: Math.round(size * 0.56), fontWeight: 400, letterSpacing: 1.5, lineHeight: 1.15 } }, t[0]),
          t[1] ? h('div', { style: { ...base, color: c2, letterSpacing: -2 } }, t[1]) : null,
        ];
      }
      if (style === 'italic') {
        const it = font.italic ? ('italic' as const) : ('normal' as const);
        return [
          h('div', { style: { ...base, fontStyle: it, transform: 'rotate(-1.5deg)' } }, t[0]),
          t[1] ? h('div', { style: { ...base, color: c2, fontStyle: it, transform: 'rotate(-1.5deg)' } }, t[1]) : null,
        ];
      }
      return [
        h('div', { style: base }, t[0]),
        t[1] ? h('div', { style: { ...base, color: c2 } }, t[1]) : null,
      ];
    };

    let element: any;

    if (cfg.m === 'band') {
      const right = cfg.z === 'br' || cfg.z === 'tr';
      const BAND_H = [120, 150, 172][Math.abs(Number(body.variant) || 0) % 3];
      const bandLogoW = logoW > 0 && logoH > 0 ? Math.min(BAND_H * 3, Math.round((logoW / logoH) * BAND_H)) : 220;
      const bandCol = 1024 - 112 - bandLogoW - 28;
      const bandFont = Math.max(34, Math.min(60, Math.floor((bandCol * 2) / (0.52 * Math.max(headline.length, 1)))));
      const col = h(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column' as const,
            gap: 4,
            flex: 1,
            alignItems: right ? 'flex-end' : 'flex-start',
          },
        },
        ...textNodes('band', Math.min(bandFont, sizeFor(bandCol)), textOn, textOn)
      );
      const lg = logoBox(BAND_H, BAND_H * 3, logoFor(cfg.sf));
      const kids = right ? [col, lg] : [lg, col];
      element = h(
        'div',
        { style: root },
        h(
          'div',
          {
            style: {
              position: 'absolute' as const,
              left: 0,
              right: 0,
              ...(cfg.z === 'tl' || cfg.z === 'tr' ? { top: 0 } : { bottom: 0 }),
              display: 'flex',
              alignItems: 'center',
              gap: 28,
              padding: '26px 56px',
              backgroundColor: surfColor,
            },
          },
          ...kids
        )
      );
    } else if (cfg.m === 'panel') {
      const right = cfg.z === 'br';
      const col = h(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column' as const,
            gap: 6,
            flex: 1,
            alignItems: right ? 'flex-end' : 'flex-start',
          },
        },
        ...textNodes('panel', sizeFor(600), textOn, textOn)
      );
      const PANEL_H = [160, 190, 210][Math.abs(Number(body.variant) || 0) % 3];
      const lg = logoBox(PANEL_H, PANEL_H * 2.1, logoFor(cfg.sf));
      const kids = right ? [col, lg] : [lg, col];
      element = h(
        'div',
        { style: root },
        h(
          'div',
          {
            style: {
              position: 'absolute' as const,
              left: 0,
              right: 0,
              bottom: 0,
              height: 324,
              display: 'flex',
              alignItems: 'center',
              gap: 32,
              padding: '0 56px',
              backgroundColor: surfColor,
            },
          },
          ...kids
        )
      );
    } else if (cfg.m === 'box') {
      element = h(
        'div',
        { style: root },
        h('div', {
          style: {
            position: 'absolute' as const,
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            display: 'flex',
            backgroundImage: VIGNETTE,
          },
        }),
        logoCorner(cfg.lg),
        h(
          'div',
          { style: { position: 'absolute' as const, display: 'flex', ...ZONE[cfg.z] } },
          h(
            'div',
            {
              style: {
                display: 'flex',
                flexDirection: 'column' as const,
                gap: 8,
                backgroundColor: surfColor,
                padding: '30px 34px',
                maxWidth: 720,
              },
            },
            ...textNodes('box', sizeFor(620), textOn, textOn)
          )
        )
      );
    } else if (cfg.m === 'wash') {
      element = h(
        'div',
        { style: root },
        h('div', {
          style: {
            position: 'absolute' as const,
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            display: 'flex',
            backgroundColor: accent,
            opacity: 0.3,
          },
        }),
        h('div', {
          style: {
            position: 'absolute' as const,
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            display: 'flex',
            backgroundImage:
              'linear-gradient(to top, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.20) 42%, rgba(0,0,0,0) 72%)',
          },
        }),
        logoCorner(cfg.lg),
        h(
          'div',
          {
            style: {
              position: 'absolute' as const,
              display: 'flex',
              flexDirection: 'column' as const,
              gap: 10,
              maxWidth: 860,
              ...ZONE[cfg.z],
              alignItems,
            },
          },
          ...textNodes('caps', sizeFor(860), WHITE, accentOnPhoto)
        )
      );
    } else if (cfg.m === 'gen') {
      // Combinacion derivada de la variante: superficie, borde, trato y escala
      const R = rng(7919 * (cfg.gi + 1) + (Math.abs(Number(body.variant) || 0) + 1) * 131);
      const pick = (arr: string[]) => arr[Math.floor(R() * arr.length)];
      const sfPick = pick(['paper', 'ink', 'accent', 'paper', 'accent', 'ink', 'none']);
      const surface =
        sfPick === 'accent' ? accent : sfPick === 'paper' ? PAPER : sfPick === 'ink' ? ONYX : '';
      const onSurf = sfPick === 'accent' ? onAccent : sfPick === 'paper' ? INK : WHITE;
      const styleG = pick(['bold', 'caps', 'mixed', 'italic']);
      const edge = sfPick === 'none' ? 'none' : pick(['bleed', 'inset', 'tag']);
      const scaleG = 0.84 + R() * 0.34;
      Object.assign(uso, { superficie: sfPick, borde: edge, tratamiento: styleG, escala: Math.round(scaleG * 100) / 100 });
      const sideTop = cfg.z[0] === 't';
      const corner =
        cfg.z === 'tr'
          ? { right: 64, top: 72 }
          : cfg.z === 'tl'
          ? { left: 64, top: 72 }
          : cfg.z === 'br'
          ? { right: 64, bottom: 64 }
          : { left: 64, bottom: 64 };
      const widthG = edge === 'inset' ? 600 : 860;
      const sizeG = Math.round(sizeFor(widthG) * scaleG);

      const box: any = {
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        alignItems,
      };
      if (edge === 'bleed') {
        box.position = 'absolute';
        box.left = 0;
        box.right = 0;
        box.padding = '30px 56px';
        box.backgroundColor = surface;
        if (sideTop) box.top = 0;
        else box.bottom = 0;
      } else if (edge === 'inset') {
        box.position = 'absolute';
        box.maxWidth = 640;
        box.padding = '30px 34px';
        box.backgroundColor = surface;
        Object.assign(box, corner);
      } else if (edge === 'tag') {
        box.position = 'absolute';
        box.maxWidth = 720;
        box.paddingLeft = 26;
        box.borderLeft = '14px solid ' + accent;
        Object.assign(box, corner);
      } else {
        box.position = 'absolute';
        box.maxWidth = 860;
        Object.assign(box, ZONE[cfg.z] || ZONE.bl);
      }

      const needsScrim = edge !== 'inset' && edge !== 'bleed';
      const t1 = edge === 'tag' ? WHITE : onSurf;
      const t2 = edge === 'tag' ? accentOnPhoto : onSurf;

      element = h(
        'div',
        { style: root },
        needsScrim
          ? h('div', {
              style: {
                position: 'absolute' as const,
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                display: 'flex',
                backgroundImage: sideTop ? SCRIM_TOP : SCRIM_BOTTOM,
              },
            })
          : null,
        logoCorner(pick(['bl', 'br', 'tl', 'tr'])),
        h('div', { style: box }, ...textNodes(styleG, sizeG, t1, t2))
      );
    } else {
      const top = cfg.z === 'tl';
      element = h(
        'div',
        { style: root },
        h('div', {
          style: {
            position: 'absolute' as const,
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            display: 'flex',
            backgroundImage: top ? SCRIM_TOP : SCRIM_BOTTOM,
          },
        }),
        h('div', {
          style: {
            position: 'absolute' as const,
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            display: 'flex',
            backgroundImage: VIGNETTE,
          },
        }),
        logoCorner(cfg.lg),
        h(
          'div',
          {
            style: {
              position: 'absolute' as const,
              display: 'flex',
              flexDirection: 'column' as const,
              gap: 10,
              maxWidth: 880,
              ...ZONE[cfg.z],
              alignItems,
            },
          },
          ...textNodes(cfg.s, sizeFor(880), WHITE, accentOnPhoto)
        )
      );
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

    // Se guarda el expediente de la pieza: la foto de fondo, el diseno elegido, el texto
    // y los colores. Es la evidencia para poder medir despues. Nunca tumba el banner.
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
        texto_sobre_acento: onAccent,
        uso,
        geometria: ZONE[cfg.z] || null,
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

    return NextResponse.json({
      image: `data:image/png;base64,${arrayBufferToBase64(buf)}`,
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
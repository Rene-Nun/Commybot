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

// m = contenedor · z = zona del texto · s = estilo tipográfico · lg = zona del logo
const LAYOUTS = [
  { m: 'plain', z: 'bl', s: 'bold', lg: 'br' },
  { m: 'plain', z: 'br', s: 'caps', lg: 'bl' },
  { m: 'plain', z: 'tl', s: 'mixed', lg: 'br' },
  { m: 'band', z: 'bl', s: 'band', lg: 'band' },
  { m: 'band', z: 'br', s: 'band', lg: 'band' },
  { m: 'panel', z: 'bl', s: 'panel', lg: 'panel' },
  { m: 'panel', z: 'br', s: 'panel', lg: 'panel' },
  { m: 'box', z: 'br', s: 'box', lg: 'bl' },
  { m: 'box', z: 'center', s: 'box', lg: 'bl' },
  { m: 'wash', z: 'bl', s: 'caps', lg: 'tr' },
  { m: 'wash', z: 'center', s: 'mixed', lg: 'bl' },
  { m: 'plain', z: 'br', s: 'italic', lg: 'bl' },
];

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

/* ---------- tipografías ---------- */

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

async function loadFonts(family: string | null) {
  const name = family || 'Inter';
  const slug = fontSlug(name);
  const display =
    (await firstFace(slug, [800, 700, 600])) || (await firstFace('inter', [800, 700]));
  const body = (await firstFace(slug, [400, 500])) || display;
  const italic =
    (await firstFace(slug, [800, 700], true)) || (await firstFace('inter', [800, 700], true));
  if (!display || !body) throw new Error('No se pudo cargar la tipografía');
  return { name, display, body, italic };
}

/* ---------- utilidades ---------- */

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

/* ---------- composición ---------- */

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const body = await req.json();
    const image: string = body.image || '';
    const headline: string = (body.headline || '').trim().slice(0, 64) || 'Visítanos hoy';
    const brandName: string = (body.name || '').trim();
    const accent: string = body.accent || '#DC2626';
    const logo: string = body.logo || '';
    const fontFamily: string | null = body.font_family || null;
    const logoW = Number(body.logo_w) || 0;
    const logoH = Number(body.logo_h) || 0;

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

    const font = await loadFonts(fontFamily);

    const t = splitTitle(headline);
    const longest = Math.max(t[0].length, (t[1] || '').length, 1);
    const bright = brightness(accent);
    const onAccent = bright > 150 ? INK : WHITE;
    const accentOnPhoto = bright < 90 ? WHITE : accent;

    const idx = Math.abs(Number(body.variant) || 0) % LAYOUTS.length;
    const cfg = LAYOUTS[idx];
    const align = (cfg.z === 'br' ? 'right' : cfg.z === 'center' ? 'center' : 'left') as
      | 'left'
      | 'right'
      | 'center';
    const alignItems = align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start';

    const sizeFor = (available: number) =>
      Math.max(42, Math.min(92, Math.floor(available / longest / 0.56)));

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

    // Logo: tamaño real del archivo recortado, sin contenedor ni halo
    const logoBox = (maxH: number, maxW: number) => {
      if (!logo) return null;
      if (logoW > 0 && logoH > 0) {
        const k = Math.min(maxH / logoH, maxW / logoW, 1.2);
        return h('img', {
          src: logo,
          style: {
            width: Math.round(logoW * k),
            height: Math.round(logoH * k),
            objectFit: 'contain' as const,
          },
        });
      }
      return h('img', {
        src: logo,
        style: { width: maxW, height: maxH, objectFit: 'contain' as const },
      });
    };

    const logoCorner = (zone: string) =>
      logo && zone !== 'band' && zone !== 'panel'
        ? h(
            'div',
            { style: { position: 'absolute' as const, display: 'flex', ...(ZONE[zone] || ZONE.bl) } },
            logoBox(92, 380)
          )
        : null;

    // Estilos de texto: cambian peso, caja, tracking y caso — nunca el color de marca
    const textNodes = (style: string, size: number, c1: string, c2: string) => {
      const base = {
        display: 'flex' as const,
        fontSize: size,
        fontWeight: 800,
        lineHeight: 1.0,
        letterSpacing: -1,
        color: c1,
        textAlign: align,
      };
      if (style === 'caps') {
        return [
          h('div', { style: { ...base, letterSpacing: -3, lineHeight: 0.95, textTransform: 'uppercase' as const } }, t[0]),
          t[1]
            ? h('div', { style: { ...base, color: c2, letterSpacing: -3, lineHeight: 0.95, textTransform: 'uppercase' as const } }, t[1])
            : null,
        ];
      }
      if (style === 'mixed') {
        return [
          h('div', { style: { ...base, fontSize: Math.round(size * 0.56), fontWeight: 400, letterSpacing: 1.5, lineHeight: 1.15 } }, t[0]),
          t[1]
            ? h('div', { style: { ...base, color: c2, letterSpacing: -2 } }, t[1])
            : null,
        ];
      }
      if (style === 'italic') {
        const it = font.italic ? ('italic' as const) : ('normal' as const);
        return [
          h('div', { style: { ...base, fontStyle: it, transform: 'rotate(-1.5deg)' } }, t[0]),
          t[1]
            ? h('div', { style: { ...base, color: c2, fontStyle: it, transform: 'rotate(-1.5deg)' } }, t[1])
            : null,
        ];
      }
      return [
        h('div', { style: base }, t[0]),
        t[1] ? h('div', { style: { ...base, color: c2 } }, t[1]) : null,
      ];
    };

    const kicker = (color: string, opacity = 0.7) =>
      brandName
        ? h(
            'div',
            {
              style: {
                display: 'flex',
                fontSize: 18,
                fontWeight: 700,
                letterSpacing: 5,
                textTransform: 'uppercase' as const,
                color,
                opacity,
              },
            },
            brandName
          )
        : null;

    let element: any;

    if (cfg.m === 'band') {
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
        kicker('rgba(17,17,17,0.42)', 1),
        ...textNodes('band', sizeFor(560), INK, INK)
      );
      const kids = right ? [col, logoBox(124, 320)] : [logoBox(124, 320), col];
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
              height: 330,
              display: 'flex',
              alignItems: 'center',
              gap: 36,
              padding: '0 56px',
              backgroundColor: '#F7F5F2',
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
            gap: 8,
            flex: 1,
            alignItems: right ? 'flex-end' : 'flex-start',
          },
        },
        kicker(onAccent),
        ...textNodes('panel', sizeFor(520), onAccent, onAccent)
      );
      const kids = right ? [col, logoBox(132, 330)] : [logoBox(132, 330), col];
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
              height: 420,
              display: 'flex',
              alignItems: 'center',
              gap: 36,
              padding: '0 64px',
              backgroundColor: accent,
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
                backgroundColor: accent,
                padding: '34px 38px',
                maxWidth: 760,
              },
            },
            ...textNodes('box', sizeFor(640), onAccent, onAccent)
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
            opacity: 0.9,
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
              'linear-gradient(to top, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0.05) 42%, rgba(0,0,0,0) 70%)',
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
              gap: 12,
              maxWidth: 860,
              ...ZONE[cfg.z],
              alignItems,
            },
          },
          ...textNodes(cfg.s, sizeFor(860), onAccent, onAccent)
        )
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
              gap: 12,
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

    const response = new ImageResponse(element, { width: 1024, height: 1024, fonts });

    return NextResponse.json({
      image: `data:image/png;base64,${arrayBufferToBase64(await response.arrayBuffer())}`,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}
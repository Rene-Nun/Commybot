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
const PAPER = '#F7F5F2';

// 10 plantillas. text = dónde va el texto · mode = cómo se trata · logo = dónde va el logo
const LAYOUTS = [
  { text: 'bl', mode: 'plain', logo: 'tr' },
  { text: 'br', mode: 'plain', logo: 'bl' },
  { text: 'bl', mode: 'band', logo: 'band' },
  { text: 'br', mode: 'band', logo: 'band' },
  { text: 'br', mode: 'box', logo: 'tl' },
  { text: 'center', mode: 'box', logo: 'tl' },
  { text: 'tl', mode: 'box', logo: 'br' },
  { text: 'bl', mode: 'poster', logo: 'tr' },
  { text: 'tl', mode: 'top', logo: 'bl' },
  { text: 'center', mode: 'plain', logo: 'tl' },
];

const ZONE: Record<string, Record<string, any>> = {
  bl: { left: 64, bottom: 64 },
  br: { right: 64, bottom: 64 },
  tl: { left: 64, top: 72 },
  tr: { right: 64, top: 72 },
  center: { left: 72, right: 72, top: 0, bottom: 0, justifyContent: 'center', alignItems: 'center' },
};

/* ---------- tipografías ---------- */

function fontSlug(name: string) {
  return name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
}

async function fetchFace(slug: string, weight: number): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(
      `https://cdn.jsdelivr.net/npm/@fontsource/${slug}/files/${slug}-latin-${weight}-normal.woff`
    );
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

async function firstFace(slug: string, weights: number[]) {
  for (const w of weights) {
    const data = await fetchFace(slug, w);
    if (data) return data;
  }
  return null;
}

async function loadFont(family: string | null) {
  const name = family || 'Inter';
  const slug = fontSlug(name);
  const display =
    (await firstFace(slug, [800, 700, 600])) || (await firstFace('inter', [800, 700]));
  const body = (await firstFace(slug, [400, 500])) || display;
  if (!display || !body) throw new Error('No se pudo cargar la tipografía');
  return { name, display, body };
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

    const font = await loadFont(fontFamily);

    const t = splitTitle(headline);
    const twoLines = !!t[1];
    const longest = Math.max(t[0].length, (t[1] || '').length, 1);
    const bright = brightness(accent);
    const onAccent = bright > 150 ? INK : WHITE;
    const accentOnPhoto = bright < 90 ? WHITE : accent;

    const idx = Math.abs(Number(body.variant) || 0) % LAYOUTS.length;
    const cfg = LAYOUTS[idx];
    const align = (cfg.text === 'br' ? 'right' : cfg.text === 'center' ? 'center' : 'left') as
      | 'left'
      | 'right'
      | 'center';

    const sizeFor = (available: number) =>
      Math.max(44, Math.min(88, Math.floor(available / longest / 0.56)));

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

    const logoImg = (w: number, hh: number) =>
      h('img', { src: logo, style: { width: w, height: hh, objectFit: 'contain' as const } });

    const logoCorner = (zone: string) =>
      logo && zone !== 'band'
        ? h(
            'div',
            { style: { position: 'absolute' as const, display: 'flex', ...(ZONE[zone] || ZONE.tl) } },
            h(
              'div',
              {
                style: {
                  display: 'flex',
                  padding: 16,
                  backgroundImage:
                    'linear-gradient(135deg, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0) 72%)',
                },
              },
              logoImg(190, 58)
            )
          )
        : null;

    const kickerEl = (color: string, opacity = 0.75) =>
      brandName
        ? h(
            'div',
            {
              style: {
                display: 'flex',
                fontSize: 19,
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

    const titleEl = (size: number, c1: string, c2: string) => [
      h(
        'div',
        {
          style: {
            display: 'flex',
            fontSize: size,
            fontWeight: 800,
            lineHeight: 1.02,
            letterSpacing: -1,
            color: c1,
            textAlign: align,
          },
        },
        t[0]
      ),
      t[1]
        ? h(
            'div',
            {
              style: {
                display: 'flex',
                fontSize: size,
                fontWeight: 800,
                lineHeight: 1.02,
                letterSpacing: -1,
                color: c2,
                textAlign: align,
              },
            },
            t[1]
          )
        : null,
    ];

    const alignItems = align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start';

    let element: any;

    if (cfg.mode === 'band') {
      const col = h(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column' as const,
            gap: 8,
            flex: 1,
            alignItems,
          },
        },
        kickerEl('rgba(17,17,17,0.45)', 1),
        ...titleEl(sizeFor(640), INK, INK)
      );
      const bar = h('div', {
        style: { display: 'flex', width: 10, height: 140, backgroundColor: accent, borderRadius: 99 },
      });
      const kids = cfg.text === 'br' ? [col, logo ? logoImg(150, 110) : null, bar] : [bar, logo ? logoImg(150, 110) : null, col];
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
              height: 300,
              display: 'flex',
              alignItems: 'center',
              gap: 30,
              padding: '0 56px',
              backgroundColor: PAPER,
            },
          },
          ...kids
        )
      );
    } else if (cfg.mode === 'poster') {
      element = h(
        'div',
        { style: root },
        logoCorner(cfg.logo),
        h(
          'div',
          {
            style: {
              position: 'absolute' as const,
              left: 0,
              right: 0,
              bottom: 0,
              height: 400,
              display: 'flex',
              flexDirection: 'column' as const,
              justifyContent: 'center',
              gap: 12,
              padding: '0 64px',
              backgroundColor: accent,
            },
          },
          kickerEl(onAccent),
          ...titleEl(sizeFor(860), onAccent, onAccent)
        )
      );
    } else if (cfg.mode === 'box') {
      element = h(
        'div',
        { style: root },
        logoCorner(cfg.logo),
        h(
          'div',
          { style: { position: 'absolute' as const, display: 'flex', ...ZONE[cfg.text] } },
          h(
            'div',
            {
              style: {
                display: 'flex',
                flexDirection: 'column' as const,
                gap: 10,
                backgroundColor: accent,
                padding: '36px 40px',
                borderRadius: cfg.text === 'center' ? 26 : 2,
                maxWidth: 780,
              },
            },
            kickerEl(onAccent),
            ...titleEl(sizeFor(640), onAccent, onAccent)
          )
        )
      );
    } else if (cfg.mode === 'top') {
      element = h(
        'div',
        { style: root },
        h('div', {
          style: {
            position: 'absolute' as const,
            top: 0,
            left: 0,
            right: 0,
            height: 520,
            display: 'flex',
            backgroundImage:
              'linear-gradient(to bottom, rgba(0,0,0,0.90) 0%, rgba(0,0,0,0.40) 45%, rgba(0,0,0,0) 100%)',
          },
        }),
        h(
          'div',
          {
            style: {
              position: 'absolute' as const,
              display: 'flex',
              flexDirection: 'column' as const,
              gap: 14,
              maxWidth: 820,
              ...ZONE.tl,
            },
          },
          h('div', {
            style: { display: 'flex', width: 72, height: 6, backgroundColor: accent, borderRadius: 99 },
          }),
          ...titleEl(sizeFor(820), WHITE, accentOnPhoto)
        ),
        logoCorner('bl')
      );
    } else {
      const dir = cfg.text === 'tl' ? 'top' : cfg.text === 'center' ? 'both' : 'bottom';
      const scrim =
        dir === 'bottom'
          ? 'linear-gradient(to top, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.42) 44%, rgba(0,0,0,0) 74%)'
          : dir === 'top'
          ? 'linear-gradient(to bottom, rgba(0,0,0,0.90) 0%, rgba(0,0,0,0.35) 46%, rgba(0,0,0,0) 100%)'
          : 'linear-gradient(180deg, rgba(0,0,0,0.62) 0%, rgba(0,0,0,0.10) 45%, rgba(0,0,0,0.72) 100%)';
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
            backgroundImage: scrim,
          },
        }),
        logoCorner(cfg.logo),
        h(
          'div',
          {
            style: {
              position: 'absolute' as const,
              display: 'flex',
              flexDirection: 'column' as const,
              gap: 14,
              ...ZONE[cfg.text],
              alignItems,
            },
          },
          h('div', {
            style: { display: 'flex', width: 72, height: 6, backgroundColor: accent, borderRadius: 99 },
          }),
          ...titleEl(sizeFor(cfg.text === 'center' ? 840 : 880), WHITE, accentOnPhoto)
        )
      );
    }

    const response = new ImageResponse(element, {
      width: 1024,
      height: 1024,
      fonts: [
        { name: font.name, data: font.body, weight: 400, style: 'normal' },
        { name: font.name, data: font.display, weight: 700, style: 'normal' },
        { name: font.name, data: font.display, weight: 800, style: 'normal' },
      ],
    });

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
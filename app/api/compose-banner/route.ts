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

/* ---------- 1. Tipografías: ahora carga 400 (texto) y 800 (títulos) ---------- */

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

/* ---------- 2. Utilidades de color y de partir el titular ---------- */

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

/* ---------- 3. Composición ---------- */

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    const body = await req.json();
    const image: string = body.image || '';
    const headline: string = (body.headline || '').trim().slice(0, 64) || 'Visítanos hoy';
    const brandName: string = (body.name || '').trim();
    const accent: string = body.accent || '#DC2626';
    const logo: string = body.logo || '';
    const fontFamily: string | null = body.font_family || null;

    if (!image) {
      return NextResponse.json({ error: 'Falta la imagen de fondo' }, { status: 400 });
    }

    // Subir fondo a Storage (URL estable, compatible con Edge)
    const parts = image.split(';base64,');
    const base64 = parts[1] || '';
    const isJpg = (parts[0] || '').includes('jpeg') || (parts[0] || '').includes('jpg');
    const contentType = isJpg ? 'image/jpeg' : 'image/png';
    const ext = isJpg ? 'jpg' : 'png';
    const id = crypto.randomUUID();
    const path = `banners/${userId}/${id}.${ext}`;
    const bytes = base64ToBytes(base64);
    const buffer = bytes.buffer as ArrayBuffer;

    const { error: uploadError } = await supabase.storage
      .from('banners')
      .upload(path, buffer, { contentType });
    if (uploadError) {
      return NextResponse.json({ error: `Upload: ${uploadError.message}` }, { status: 500 });
    }
    const { data: publicData } = supabase.storage.from('banners').getPublicUrl(path);
    const bgUrl = publicData.publicUrl;

    const font = await loadFont(fontFamily);

    const lines = splitTitle(headline);
    const t0 = lines[0];
    const t1 = lines[1] || '';
    const twoLines = t1.length > 0;
    const longest = Math.max(t0.length, t1.length);

    const bright = brightness(accent);
    const onAccent = bright > 150 ? INK : WHITE;        // texto encima de la barra de color
    const accentOnPhoto = bright < 90 ? WHITE : accent; // acento legible sobre foto
    const titleSize = twoLines ? (longest > 16 ? 64 : 76) : 88;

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

    // Logo: sin tarjeta blanca. Caja con proporción fija y recorte contenido.
    const logoTop = logo
      ? h(
          'div',
          { style: { position: 'absolute' as const, top: 40, left: 56, display: 'flex' } },
          h('img', { src: logo, style: { width: 210, height: 64, objectFit: 'contain' as const } })
        )
      : null;

    const logoBottom = logo
      ? h(
          'div',
          { style: { position: 'absolute' as const, bottom: 56, left: 64, display: 'flex' } },
          h('img', { src: logo, style: { width: 210, height: 64, objectFit: 'contain' as const } })
        )
      : null;

    const kicker = brandName
      ? h(
          'div',
          {
            style: {
              display: 'flex',
              fontSize: 21,
              fontWeight: 700,
              letterSpacing: 6,
              textTransform: 'uppercase' as const,
            },
          },
          brandName
        )
      : null;

    // A — Editorial: texto abajo izquierda, degradado (no caja negra)
    const layoutA = h(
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
          backgroundImage:
            'linear-gradient(to top, rgba(0,0,0,0.92) 0%, rgba(0,0,0,0.55) 36%, rgba(0,0,0,0) 66%)',
        },
      }),
      logoTop,
      h(
        'div',
        {
          style: {
            position: 'absolute' as const,
            left: 64,
            right: 64,
            bottom: 64,
            display: 'flex',
            flexDirection: 'column' as const,
            gap: 18,
          },
        },
        h('div', {
          style: {
            display: 'flex',
            width: 72,
            height: 6,
            backgroundColor: accent,
            borderRadius: 99,
          },
        }),
        !logo && kicker
          ? h('div', { style: { display: 'flex', opacity: 0.75 } }, kicker)
          : null,
        h(
          'div',
          {
            style: {
              display: 'flex',
              fontSize: titleSize,
              fontWeight: 800,
              lineHeight: 1.02,
              letterSpacing: -1,
              color: WHITE,
            },
          },
          t0
        ),
        t1
          ? h(
              'div',
              {
                style: {
                  display: 'flex',
                  fontSize: titleSize,
                  fontWeight: 800,
                  lineHeight: 1.02,
                  letterSpacing: -1,
                  color: accentOnPhoto,
                },
              },
              t1
            )
          : null
      )
    );

    // B — Cartel: panel sólido del color de marca (no fondo oscuro)
    const layoutB = h(
      'div',
      { style: root },
      logoTop,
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
            gap: 14,
            padding: '0 64px',
            backgroundColor: accent,
          },
        },
        kicker
          ? h('div', { style: { display: 'flex', opacity: 0.7, color: onAccent } }, kicker)
          : null,
        h(
          'div',
          {
            style: {
              display: 'flex',
              fontSize: twoLines ? 66 : 78,
              fontWeight: 800,
              lineHeight: 1.02,
              letterSpacing: -1,
              color: onAccent,
            },
          },
          t0
        ),
        t1
          ? h(
              'div',
              {
                style: {
                  display: 'flex',
                  fontSize: twoLines ? 66 : 78,
                  fontWeight: 800,
                  lineHeight: 1.02,
                  letterSpacing: -1,
                  color: onAccent,
                  opacity: 0.85,
                },
              },
              t1
            )
          : null
      )
    );

    // C — Franja clara: barra de acento + logo + texto oscuro
    const layoutC = h(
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
            gap: 32,
            padding: '0 56px',
            backgroundColor: '#F7F5F2',
          },
        },
        h('div', {
          style: { display: 'flex', width: 10, height: 140, backgroundColor: accent, borderRadius: 99 },
        }),
        logo
          ? h('img', { src: logo, style: { width: 150, height: 110, objectFit: 'contain' as const } })
          : null,
        h(
          'div',
          { style: { display: 'flex', flexDirection: 'column' as const, flex: 1, gap: 8 } },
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
                    color: 'rgba(17,17,17,0.45)',
                  },
                },
                brandName
              )
            : null,
          h(
            'div',
            {
              style: {
                display: 'flex',
                fontSize: twoLines ? 50 : 60,
                fontWeight: 800,
                lineHeight: 1.05,
                letterSpacing: -1,
                color: INK,
              },
            },
            t0
          ),
          t1
            ? h(
                'div',
                {
                  style: {
                    display: 'flex',
                    fontSize: twoLines ? 50 : 60,
                    fontWeight: 800,
                    lineHeight: 1.05,
                    letterSpacing: -1,
                    color: INK,
                  },
                },
                t1
              )
            : null
        )
      )
    );

    // D — Superior: titular arriba, logo abajo
    const layoutD = h(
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
            'linear-gradient(to bottom, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.45) 45%, rgba(0,0,0,0) 100%)',
        },
      }),
      h(
        'div',
        {
          style: {
            position: 'absolute' as const,
            left: 64,
            right: 64,
            top: 76,
            display: 'flex',
            flexDirection: 'column' as const,
            gap: 16,
          },
        },
        h('div', {
          style: { display: 'flex', width: 72, height: 6, backgroundColor: accent, borderRadius: 99 },
        }),
        h(
          'div',
          {
            style: {
              display: 'flex',
              fontSize: titleSize,
              fontWeight: 800,
              lineHeight: 1.02,
              letterSpacing: -1,
              color: WHITE,
            },
          },
          t0
        ),
        t1
          ? h(
              'div',
              {
                style: {
                  display: 'flex',
                  fontSize: titleSize,
                  fontWeight: 800,
                  lineHeight: 1.02,
                  letterSpacing: -1,
                  color: accentOnPhoto,
                },
              },
              t1
            )
          : null
      ),
      logoBottom
    );

    const layout = Math.floor(Math.random() * 4);
    const element = [layoutA, layoutB, layoutC, layoutD][layout];

    const response = new ImageResponse(element, {
      width: 1024,
      height: 1024,
      fonts: [
        { name: font.name, data: font.body, weight: 400, style: 'normal' },
        { name: font.name, data: font.display, weight: 700, style: 'normal' },
        { name: font.name, data: font.display, weight: 800, style: 'normal' },
      ],
    });

    const outBase64 = arrayBufferToBase64(await response.arrayBuffer());
    return NextResponse.json({ image: `data:image/png;base64,${outBase64}` });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}
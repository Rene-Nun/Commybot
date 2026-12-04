import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { createClient } from '@supabase/supabase-js';
import { createElement } from 'react';
import { ImageResponse } from 'next/og';
import { randomUUID } from 'crypto';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

function fontSlug(name: string) {
  return name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
}

async function loadFont(fontFamily: string | null): Promise<{ name: string; data: ArrayBuffer }> {
  const slug = fontFamily ? fontSlug(fontFamily) : 'inter';
  const urls = [
    `https://cdn.jsdelivr.net/npm/@fontsource/${slug}/files/${slug}-latin-800-normal.woff2`,
    `https://cdn.jsdelivr.net/npm/@fontsource/${slug}/files/${slug}-latin-700-normal.woff2`,
    `https://cdn.jsdelivr.net/npm/@fontsource/${slug}/files/${slug}-latin-400-normal.woff2`,
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (res.ok) return { name: fontFamily || slug, data: await res.arrayBuffer() };
    } catch {
      // intentar la siguiente
    }
  }
  const res = await fetch('https://cdn.jsdelivr.net/npm/@fontsource/inter/files/inter-latin-700-normal.woff2');
  if (res.ok) return { name: 'Inter', data: await res.arrayBuffer() };
  return { name: 'Inter', data: new ArrayBuffer(0) };
}

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const image: string = body.image || '';
    const headline: string = (body.headline || '').trim().slice(0, 60) || '¡Visítanos hoy!';
    const brandName: string = body.name || '';
    const accent: string = body.accent || '#FFFFFF';
    const logo: string = body.logo || '';
    const fontFamily: string | null = body.font_family || null;

    if (!image) {
      return NextResponse.json({ error: 'Falta la imagen de fondo' }, { status: 400 });
    }

    // 1) Subir el fondo a Storage para tener URL estable
    const parts = image.split(';base64,');
    const base64 = parts[1] || '';
    const isJpg = (parts[0] || '').includes('jpeg') || (parts[0] || '').includes('jpg');
    const buffer = Buffer.from(base64, 'base64');
    const id = randomUUID();
    const ext = isJpg ? 'jpg' : 'png';
    const path = `banners/${userId}/${id}.${ext}`;
    const { error: uploadError } = await supabase.storage
      .from('banners')
      .upload(path, buffer, { contentType: isJpg ? 'image/jpeg' : 'image/png' });
    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 500 });
    }
    const { data: publicData } = supabase.storage.from('banners').getPublicUrl(path);
    const bgUrl = publicData.publicUrl;

    // 2) Cargar la tipografía de marca
    const font = await loadFont(fontFamily);
    const layout = Math.floor(Math.random() * 3);

    // 3) Componer
    const element = createElement(
      'div',
      {
        style: {
          width: '100%',
          height: '100%',
          display: 'flex',
          position: 'relative',
          backgroundImage: `url(${bgUrl})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          color: 'white',
          fontFamily: font.name,
        },
      },
      logo
        ? createElement(
            'div',
            {
              style: {
                position: 'absolute',
                top: 30,
                left: 30,
                background: 'white',
                borderRadius: 16,
                padding: 14,
                display: 'flex',
              },
            },
            createElement('img', {
              src: logo,
              style: { width: 140, height: 140, objectFit: 'contain' },
            })
          )
        : null,
      !logo && brandName
        ? createElement(
            'div',
            {
              style: {
                position: 'absolute',
                top: 40,
                left: 40,
                fontSize: 28,
                fontWeight: 700,
              },
            },
            brandName
          )
        : null,
      createElement(
        'div',
        {
          style: {
            position: 'absolute',
            bottom: 50,
            left: 50,
            right: 50,
            display: 'flex',
            flexDirection: 'column',
            background: 'rgba(0,0,0,0.6)',
            borderRadius: 24,
            padding: '28px 32px',
            fontSize: layout === 0 ? 56 : layout === 1 ? 48 : 60,
            fontWeight: 800,
            lineHeight: 1.15,
            color: layout === 2 ? accent : 'white',
          },
        },
        headline
      )
    );

    const response = new ImageResponse(element, {
      width: 1024,
      height: 1024,
      fonts: [{ name: font.name, data: font.data, weight: 700, style: 'normal' }],
    });

    const outBuffer = Buffer.from(await response.arrayBuffer());
    const outBase64 = outBuffer.toString('base64');

    return NextResponse.json({ image: `data:image/png;base64,${outBase64}` });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}
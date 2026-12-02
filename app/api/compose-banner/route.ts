import { NextResponse } from 'next/server';
import { createElement } from 'react';
import satori from 'satori';
import { Resvg } from '@resvg/resvg-js';

export const runtime = 'nodejs';

const FONT_URL = 'https://cdn.jsdelivr.net/npm/@fontsource/inter/files/inter-latin-700-normal.woff2';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const image: string = body.image || '';
    const rawHeadline: string = body.headline || '';

    if (!image) {
      return NextResponse.json({ error: 'Falta la imagen de fondo' }, { status: 400 });
    }

    const headline =
      rawHeadline
        .replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]|\u2600-\u27BF|\uFE0F|\u200D/g, '')
        .trim()
        .slice(0, 90) || '¡Visítanos hoy!';

    // Cargar tipografía (Inter Bold)
    const fontRes = await fetch(FONT_URL);
    if (!fontRes.ok) {
      return NextResponse.json({ error: 'No se pudo cargar la tipografía' }, { status: 502 });
    }
    const fontData = await fontRes.arrayBuffer();

    const element = createElement(
      'div',
      {
        style: {
          display: 'flex',
          width: '100%',
          height: '100%',
          alignItems: 'flex-end',
          justifyContent: 'flex-start',
          backgroundImage: `url(${image})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          padding: '56px',
        },
      },
      createElement(
        'div',
        {
          style: {
            display: 'flex',
            background: 'rgba(0, 0, 0, 0.62)',
            borderRadius: '24px',
            padding: '28px 34px',
            color: '#FFFFFF',
            fontSize: '54px',
            fontWeight: 700,
            fontFamily: 'Inter',
            lineHeight: 1.15,
          },
        },
        headline
      )
    );

    const svg = await satori(element, {
      width: 1200,
      height: 630,
      fonts: [{ name: 'Inter', data: fontData, weight: 700, style: 'normal' }],
    });

    const png = new Resvg(svg, {
      fitTo: { mode: 'width', value: 1200 },
    }).render().asPng();

    const base64 = Buffer.from(png).toString('base64');

    return NextResponse.json({ image: `data:image/png;base64,${base64}` });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}
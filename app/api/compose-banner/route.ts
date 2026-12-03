import { NextResponse } from 'next/server';
import { createElement } from 'react';
import { ImageResponse } from 'next/og';

const FONT_URL = 'https://cdn.jsdelivr.net/npm/@fontsource/inter/files/inter-latin-700-normal.woff2';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const image: string = body.image || '';
    const headline: string = (body.headline || '').trim().slice(0, 60) || '¡Visítanos hoy!';
    const brandName: string = body.name || '';

    if (!image) {
      return NextResponse.json({ error: 'Falta la imagen de fondo' }, { status: 400 });
    }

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
          flexDirection: 'column',
          justifyContent: 'flex-end',
          backgroundImage: `url(${image})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          padding: '40px',
        },
      },
      brandName
        ? createElement(
            'div',
            {
              style: {
                display: 'flex',
                alignSelf: 'flex-start',
                marginBottom: 'auto',
                background: 'rgba(0, 0, 0, 0.55)',
                borderRadius: '999px',
                padding: '10px 18px',
                color: 'white',
                fontSize: '22px',
                fontWeight: 700,
                fontFamily: 'Inter',
              },
            },
            brandName
          )
        : null,
      createElement(
        'div',
        {
          style: {
            display: 'flex',
            background: 'rgba(0, 0, 0, 0.6)',
            borderRadius: '20px',
            padding: '24px 28px',
            color: 'white',
            fontSize: '46px',
            fontWeight: 700,
            fontFamily: 'Inter',
            lineHeight: 1.15,
          },
        },
        headline
      )
    );

    const response = new ImageResponse(element, {
      width: 1024,
      height: 1024,
      fonts: [{ name: 'Inter', data: fontData, weight: 700, style: 'normal' }],
    });

    const buffer = Buffer.from(await response.arrayBuffer());
    const base64 = buffer.toString('base64');

    return NextResponse.json({ image: `data:image/png;base64,${base64}` });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}
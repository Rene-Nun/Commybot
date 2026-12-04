import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';

const REPLICATE_API_TOKEN = process.env.REPLICATE_API_TOKEN!;
const MODEL = 'cjwbw/rembg';

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const logo: string = body.logo || '';
    if (!logo) {
      return NextResponse.json({ error: 'Falta el logo' }, { status: 400 });
    }

    // 1) Crear la predicción
    const createRes = await fetch(
      `https://api.replicate.com/v1/models/${MODEL}/predictions`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${REPLICATE_API_TOKEN}`,
        },
        body: JSON.stringify({ input: { image: logo } }),
      }
    );

    if (!createRes.ok) {
      const errText = await createRes.text();
      return NextResponse.json(
        { error: `Replicate: ${createRes.status}: ${errText.slice(0, 300)}` },
        { status: 502 }
      );
    }

    const prediction = await createRes.json();
    const pollUrl = prediction?.urls?.get;
    let outputUrl = prediction?.output;

    // 2) Esperar a que termine (polling)
    if (!outputUrl && pollUrl) {
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const pollRes = await fetch(pollUrl, {
          headers: { Authorization: `Bearer ${REPLICATE_API_TOKEN}` },
        });
        const pollData = await pollRes.json();
        if (pollData?.status === 'succeeded') {
          outputUrl = pollData.output;
          break;
        }
        if (pollData?.status === 'failed' || pollData?.status === 'canceled') {
          return NextResponse.json({ error: 'Replicate falló' }, { status: 502 });
        }
      }
    }

    if (!outputUrl) {
      return NextResponse.json({ error: 'No se obtuvo resultado' }, { status: 502 });
    }

    const url = Array.isArray(outputUrl) ? outputUrl[0] : outputUrl;

    // 3) Descargar el PNG transparente
    const imgRes = await fetch(url);
    if (!imgRes.ok) {
      return NextResponse.json({ error: 'No se pudo descargar la imagen' }, { status: 502 });
    }
    const buffer = Buffer.from(await imgRes.arrayBuffer());
    const base64 = buffer.toString('base64');

    return NextResponse.json({ image: `data:image/png;base64,${base64}` });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}
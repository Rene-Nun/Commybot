import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';

const REPLICATE_API_TOKEN = process.env.REPLICATE_API_TOKEN!;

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

    // Crear predicción (reintenta si hay límite de peticiones)
    let res: Response = new Response(null, { status: 500 });
    let lastError = '';
    for (let intento = 0; intento < 3; intento++) {
      res = await fetch('https://api.replicate.com/v1/predictions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${REPLICATE_API_TOKEN}`,
          Prefer: 'wait',
        },
                body: JSON.stringify({
          version: 'cjwbw/rembg:fb8af171cfa1616ddcf1242c093f9c46bcada5ad4cf6f2fbe8b81b330ec5c003',
          input: {
            image: logo,
            model_name: 'isnet-general-use',
            alpha_matting: true,
            alpha_matting_foreground_threshold: 240,
            alpha_matting_background_threshold: 10,
            alpha_matting_erode_size: 12,
          },
        }),
      });
      if (res.ok) break;
      lastError = await res.text();
      if (res.status === 429) {
        await new Promise((r) => setTimeout(r, 12000));
        continue;
      }
      break;
    }

    if (!res.ok) {
      return NextResponse.json(
        { error: `Replicate: ${res.status}: ${lastError.slice(0, 300)}` },
        { status: 502 }
      );
    }

    const data = await res.json();
    let output = data?.output;

    // Si aún no terminó, hacer polling
    if (!output && data?.urls?.get) {
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const pollRes = await fetch(data.urls.get, {
          headers: { Authorization: `Bearer ${REPLICATE_API_TOKEN}` },
        });
        const pollData = await pollRes.json();
        if (pollData?.status === 'succeeded') {
          output = pollData.output;
          break;
        }
        if (pollData?.status === 'failed' || pollData?.status === 'canceled') {
          return NextResponse.json({ error: 'Replicate falló' }, { status: 502 });
        }
      }
    }

    if (!output) {
      return NextResponse.json({ error: 'Sin resultado de Replicate' }, { status: 502 });
    }

    const url = Array.isArray(output) ? output[0] : output;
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
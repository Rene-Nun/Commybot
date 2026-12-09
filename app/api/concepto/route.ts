import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { conceptos } from '@/lib/director-arte';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Ruta de prueba y de lectura: la lógica vive en lib/director-arte.ts.
export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const key = process.env.DASHSCOPE_API_KEY;
    if (!key) return NextResponse.json({ error: 'Falta DASHSCOPE_API_KEY' }, { status: 500 });

    const body = await req.json();
    const images: string[] = Array.isArray(body.images) ? body.images.filter((x: unknown) => typeof x === 'string').slice(0, 2) : [];
    if (!images.length) return NextResponse.json({ conceptos: [], error: 'Faltan las fotos' }, { status: 400 });

    const lista = await conceptos({
      key,
      images,
      contexto: typeof body.context === 'string' ? body.context : '',
      giro: typeof body.giro === 'string' ? body.giro : '',
      tono: typeof body.tone === 'string' ? body.tone : '',
      palette: Array.isArray(body.palette) ? (body.palette as unknown[]).filter((c): c is string => typeof c === 'string') : [],
      brief: body.brief,
      anteriores: Array.isArray(body.anteriores) ? (body.anteriores as unknown[]).filter((x): x is string => typeof x === 'string') : [],
    });

    return NextResponse.json({ conceptos: lista, elegido: lista[0] });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error inesperado' }, { status: 500 });
  }
}
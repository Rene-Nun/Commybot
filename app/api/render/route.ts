import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { renderBanner } from '@/lib/render';

export const runtime = 'nodejs';
export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const body = await req.json();
    const especificacion = body.especificacion;
    if (!especificacion || !Array.isArray(especificacion.titular)) {
      return NextResponse.json({ error: 'Falta especificacion válida' }, { status: 400 });
    }

    const buf = await renderBanner({
      imagen: body.imagen,
      especificacion,
      logo: body.logo,
      logo_ancho: body.logo_ancho,
      logo_alto: body.logo_alto,
      acento: body.acento,
      familia_fuente: body.familia_fuente,
      luz_zona: typeof body.luz_zona === 'number' ? body.luz_zona : undefined,
      zona: body.zona && typeof body.zona === 'object' ? body.zona : null,
    });

    return NextResponse.json({ image: 'data:image/png;base64,' + buf.toString('base64') });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}
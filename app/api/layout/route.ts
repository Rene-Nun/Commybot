import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { renderLayout, LAYOUTS, EXPECTATIVA } from '@/lib/layout';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const body = await req.json();
    const layout = LAYOUTS[String(body.layout || 'expectativa')] || EXPECTATIVA;
    if (!body.foto || typeof body.foto !== 'string') {
      return NextResponse.json({ error: 'Falta la foto' }, { status: 400 });
    }
    const textos = body.textos && typeof body.textos === 'object' ? body.textos : {};
    const out = await renderLayout({
      layout,
      foto: body.foto,
      logo: typeof body.logo === 'string' && body.logo ? body.logo : undefined,
      textos,
    });
    return NextResponse.json({
      image: 'data:image/png;base64,' + out.png.toString('base64'),
      reporte: out.reporte,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}

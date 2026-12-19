import { NextResponse } from 'next/server';
import { renderLayout, LAYOUTS, EXPECTATIVA } from '@/lib/layout';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const layouts = Object.values(LAYOUTS).map((l) => ({
    id: l.id,
    nombre: l.nombre,
    textos: Object.keys(l.zonas.textos),
    medidas: l.lienzo,
    ejemplos: l.ejemplos || {},
    variantes: (l.variantes || []).map((v) => ({ id: v.id, nombre: v.nombre || v.id })),
    prueba: l.prueba || null,
  }));
  return NextResponse.json({ layouts });
}

export async function POST(req: Request) {
  try {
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
      variante: typeof body.variante === 'string' && body.variante ? body.variante : undefined,
      paleta: Array.isArray(body.paleta) ? body.paleta.map(String) : typeof body.paleta === 'string' && body.paleta.trim() ? body.paleta : undefined,
      fuentes: body.fuentes && typeof body.fuentes === 'object' ? body.fuentes : undefined,
      tono: typeof body.tono === 'string' && body.tono ? body.tono : undefined,
      familia_marca: typeof body.familia_marca === 'string' && body.familia_marca ? body.familia_marca : undefined,
    });
    if (body.sin_imagen) return NextResponse.json({ reporte: out.reporte });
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

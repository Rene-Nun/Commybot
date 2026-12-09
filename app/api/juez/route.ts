import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { elegirTitular } from '@/lib/juez';

export const runtime = 'nodejs';
export const maxDuration = 60;

// Ruta de prueba del juez. El director no pasa por aquí: usa la librería.
export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const key = process.env.DEEPSEEK_API_KEY;
    if (!key) return NextResponse.json({ error: 'Falta DEEPSEEK_API_KEY' }, { status: 500 });

    const body = await req.json();
    const candidatos = Array.isArray(body.candidatos) ? body.candidatos.filter((c: unknown) => typeof c === 'string') : [];
    if (candidatos.length < 2) return NextResponse.json({ error: 'Se necesitan al menos 2 candidatos' }, { status: 400 });

    const v = await elegirTitular(key, String(body.promocion || ''), String(body.giro || ''), candidatos);
    return NextResponse.json({ mejor: v.mejor, titular: v.titular, candidatos, porque: v.porque });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error inesperado' }, { status: 500 });
  }
}

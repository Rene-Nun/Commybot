import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

// Dice qué versión está corriendo en este dominio. Sirve para saber si el
// navegador está viendo el último deploy o uno viejo en caché.
export async function GET() {
  return NextResponse.json(
    {
      commit: (process.env.VERCEL_GIT_COMMIT_SHA || '').slice(0, 7) || null,
      rama: process.env.VERCEL_GIT_COMMIT_REF || null,
      entorno: process.env.VERCEL_ENV || null,
      mensaje: (process.env.VERCEL_GIT_COMMIT_MESSAGE || '').slice(0, 80) || null,
    },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  );
}

import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  const admin = process.env.ADMIN_USER_ID;
  if (!admin) {
    return NextResponse.json(
      { error: 'Falta ADMIN_USER_ID en las variables de entorno de Vercel' },
      { status: 500 }
    );
  }
  if (userId !== admin) {
    return NextResponse.json({ error: 'No autorizado' }, { status: 403 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
  const { count: users } = await supabase
    .from('brand_kits')
    .select('id', { count: 'exact', head: true });

  const { count: generations } = await supabase
    .from('generations')
    .select('id', { count: 'exact', head: true });

  const { count: downloads } = await supabase
    .from('events')
    .select('id', { count: 'exact', head: true })
    .eq('event', 'downloaded');

  const { count: pro } = await supabase
    .from('brand_kits')
    .select('id', { count: 'exact', head: true })
    .eq('plan', 'pro');

  return NextResponse.json({
    users: users ?? 0,
    generations: generations ?? 0,
    downloads: downloads ?? 0,
    pro: pro ?? 0,
  });
}
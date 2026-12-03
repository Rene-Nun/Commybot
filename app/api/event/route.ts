import { auth } from '@clerk/nextjs/server';
import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
  const { userId } = await auth();
  const body = await req.json();
  const event: string = body.event || '';

  if (!event) {
    return NextResponse.json({ error: 'Falta el evento' }, { status: 400 });
  }

  const { error } = await supabase
    .from('events')
    .insert({ user_id: userId || null, event });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
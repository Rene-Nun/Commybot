import { auth } from '@clerk/nextjs/server';
import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY!;

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const sessionId: string = body.session_id || '';

    if (!sessionId) {
      return NextResponse.json({ error: 'Falta el session_id' }, { status: 400 });
    }

    const res = await fetch(
      `https://api.stripe.com/v1/checkout/sessions/${sessionId}`,
      { headers: { Authorization: `Bearer ${STRIPE_SECRET_KEY}` } }
    );

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        { error: `Stripe respondió ${res.status}: ${errText.slice(0, 300)}` },
        { status: 502 }
      );
    }

    const session = await res.json();

    if (session.payment_status !== 'paid') {
      return NextResponse.json({ error: 'El pago aún no está confirmado' }, { status: 400 });
    }

    if (session.client_reference_id !== userId) {
      return NextResponse.json({ error: 'Sesión inválida' }, { status: 403 });
    }

    const { error } = await supabase
      .from('brand_kits')
      .upsert({ user_id: userId, plan: 'pro' }, { onConflict: 'user_id' });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}
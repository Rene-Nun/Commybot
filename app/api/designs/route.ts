import { auth } from '@clerk/nextjs/server';
import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const image: string = body.image || '';
    const copy: string[] = Array.isArray(body.copy) ? body.copy : [];

    if (!image) {
      return NextResponse.json({ error: 'Falta la imagen' }, { status: 400 });
    }

    const parts = image.split(';base64,');
    if (parts.length !== 2) {
      return NextResponse.json({ error: 'Formato de imagen no válido' }, { status: 400 });
    }
    const header = parts[0];
    const base64 = parts[1];
    const isJpg = header.includes('jpeg') || header.includes('jpg');
    const ext = isJpg ? 'jpg' : 'png';
    const buffer = Buffer.from(base64, 'base64');

    const id = randomUUID();
    const path = `${userId}/${id}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from('banners')
      .upload(path, buffer, { contentType: isJpg ? 'image/jpeg' : 'image/png' });

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 500 });
    }

    const { data: publicData } = supabase.storage.from('banners').getPublicUrl(path);

    // El expediente es opcional: si la columna no existe todavia, se guarda igual sin ella.
    const expedienteUrl: string | null = typeof body.expediente_url === 'string' ? body.expediente_url : null;
    const bgUrl: string | null = typeof body.bg_url === 'string' ? body.bg_url : null;

    const completo: Record<string, unknown> = {
      id,
      user_id: userId,
      image_url: publicData.publicUrl,
      copy,
    };
    if (expedienteUrl) completo.expediente_url = expedienteUrl;
    if (bgUrl) completo.bg_url = bgUrl;

    let { data, error } = await supabase.from('generations').insert(completo).select().single();

    if (error && /column|schema cache/i.test(error.message)) {
      ({ data, error } = await supabase
        .from('generations')
        .insert({ id, user_id: userId, image_url: publicData.publicUrl, copy })
        .select()
        .single());
    }

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ design: data });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
  }

  const { data, error } = await supabase
    .from('generations')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ designs: data || [] });
}
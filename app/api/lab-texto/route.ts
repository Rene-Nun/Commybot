import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';

export const maxDuration = 60;

// Banco de pruebas: ¿el modelo de imagen escribe texto legible y correcto?
// Genera UNA pieza con el titular dibujado por el modelo y luego un modelo de
// visión transcribe lo que de verdad quedó escrito. La comparación es numérica.

const IMG_URL = 'https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1/images/generations';
const CHAT_URL = 'https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1/chat/completions';
const IMG_MODEL = 'qwen-image-3.0-pro';
const VIS_MODEL = 'qwen3-vl-plus';

function norm(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9%]+/g, ' ').trim();
}

function lev(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev: number[] = [];
  let cur: number[] = [];
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    cur[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    const tmp = prev;
    prev = cur;
    cur = tmp;
  }
  return prev[n];
}

function similitud(a: string, b: string): number {
  const x = norm(a);
  const y = norm(b);
  if (!x && !y) return 1;
  const d = lev(x, y);
  const m = Math.max(x.length, y.length) || 1;
  return Math.round((1 - d / m) * 1000) / 1000;
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const key = process.env.DASHSCOPE_API_KEY;
    if (!key) return NextResponse.json({ error: 'Falta DASHSCOPE_API_KEY' }, { status: 500 });

    const body = await req.json().catch(() => ({}));
    const texto = String(body.texto || 'Tus tenis Pirma al 30% menos').trim().slice(0, 80);
    if (!texto) return NextResponse.json({ error: 'Falta el texto' }, { status: 400 });

    // Un brief corto, no un reglamento: escena + qué dice el titular.
    const prompt = [
      'Fotografía publicitaria cuadrada 1:1.',
      'Escena: unos tenis deportivos sobre el escalón de concreto de una escalera exterior, luz de tarde lateral, fondo desenfocado.',
      'Sobre la fotografía va este titular, con tipografía gruesa en blanco, en el tercio superior, alineado a la izquierda:',
      '«' + texto + '»',
      'El titular se lee exactamente así, con esas mismas palabras, sin texto adicional ni letras inventadas.',
    ].join('\n');

    const t0 = Date.now();

    const res = await fetch(IMG_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: IMG_MODEL,
        prompt,
        size: '1024x1024',
        n: 1,
        response_format: 'b64_json',
        prompt_extend: false,
      }),
    });

    if (!res.ok) {
      const t = await res.text();
      return NextResponse.json({ error: 'Qwen-Image ' + res.status + ': ' + t.slice(0, 200) }, { status: 502 });
    }

    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;
    if (!b64) return NextResponse.json({ error: 'Qwen-Image no devolvió imagen' }, { status: 502 });

    const vis = await fetch(CHAT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: VIS_MODEL,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image_url', image_url: { url: 'data:image/png;base64,' + b64 } },
              {
                type: 'text',
                text: 'Transcribe literalmente todo el texto visible en la imagen, conservando errores y faltas de ortografía. Responde solo el texto, sin comentarios. Si no hay texto, responde: SIN TEXTO',
              },
            ],
          },
        ],
        temperature: 0,
        max_tokens: 200,
      }),
    });

    let transcrito = '';
    if (vis.ok) {
      const vd = await vis.json();
      const raw = vd?.choices?.[0]?.message?.content;
      transcrito =
        typeof raw === 'string'
          ? raw
          : Array.isArray(raw)
          ? raw.map((p: { text?: string }) => (p && p.text) || '').join(' ')
          : '';
    }

    const s = similitud(texto, transcrito);

    return NextResponse.json({
      esperado: texto,
      transcrito: transcrito.replace(/\s+/g, ' ').trim(),
      similitud: s,
      ok: s >= 0.9,
      ms: Date.now() - t0,
      imagen: 'data:image/png;base64,' + b64,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}
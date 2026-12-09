import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { normalizarEspecificacion } from '@/lib/diseno';
import type { Especificacion, Segmento } from '@/lib/diseno';
import { medirFoto } from '@/lib/foto';
import type { Medidas } from '@/lib/foto';
import { variar } from '@/lib/variedad';
import type { Huella } from '@/lib/variedad';

export const runtime = 'nodejs';
export const maxDuration = 60;

const URL_DEEPSEEK = 'https://api.deepseek.com/chat/completions';
const MODELO = 'deepseek-chat';

const SISTEMA_REDACTOR =
  'Eres redactor publicitario para redes sociales en México. Conviertes el dato crudo de un microempresario en un titular que una marca real publicaría. Escribes con tus palabras, no con las del cliente.';

const SISTEMA_DISENO =
  'Eres director de arte de publicidad para redes en México. Decides cómo se ve el titular sobre una fotografía: jerarquía, contraste, aire y un solo punto focal.';

async function llamar(key: string, sistema: string, user: string, temp: number): Promise<Record<string, unknown> | null> {
  const res = await fetch(URL_DEEPSEEK, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({
      model: MODELO,
      messages: [
        { role: 'system', content: sistema },
        { role: 'user', content: user },
      ],
      temperature: temp,
      max_tokens: 800,
      response_format: { type: 'json_object' },
    }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content;
  const texto = typeof raw === 'string' ? raw : '';
  const limpio = texto.replace(/```json|```/g, '').trim();
  try {
    return JSON.parse(limpio) as Record<string, unknown>;
  } catch {
    const m = limpio.match(/{[\s\S]*}/);
    if (!m) return null;
    try { return JSON.parse(m[0]) as Record<string, unknown>; } catch { return null; }
  }
}

function zonasTexto(m: Medidas | null): string {
  if (!m) return 'Sin foto medida: elige zona "abajo".';
  return (
    'Zonas libres de la foto, de más limpia a menos (detalle 0 = vacío, 1 = lleno; luz 0 = oscuro, 1 = claro):\n' +
    m.zonas.slice(0, 5).map((z) => '- ' + z.nombre + ': detalle ' + z.detalle + ', luz ' + z.luz).join('\n')
  );
}

const DE_ZONA: Record<string, Especificacion['posicion']> = {
  arriba: 'superior_izq',
  arriba_izq: 'superior_izq',
  arriba_der: 'superior_der',
  abajo: 'inferior_izq',
  abajo_izq: 'inferior_izq',
  abajo_der: 'inferior_der',
  izquierda: 'inferior_izq',
  derecha: 'inferior_der',
  centro: 'centro',
};

function armarSegmentos(titular: string, apoyo: string, enfasis: string): Segmento[] {
  const segs: Segmento[] = [];
  const t = titular.trim();
  const em = enfasis.trim();
  const sin = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const idx = em ? sin(t).indexOf(sin(em)) : -1;
  if (em && idx >= 0) {
    const antes = t.slice(0, idx).trim();
    const medio = t.slice(idx, idx + em.length);
    const despues = t.slice(idx + em.length).trim();
    if (antes) segs.push({ texto: antes, peso: 900, escala: 1 });
    segs.push({ texto: medio, peso: 900, escala: 1, color: 'acento' });
    if (despues) segs.push({ texto: despues, peso: 900, escala: 1 });
  } else {
    segs.push({ texto: t, peso: 900, escala: 1 });
  }
  if (apoyo.trim()) segs.push({ texto: apoyo.trim(), peso: 400, escala: 0.52 });
  return segs;
}

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const key = process.env.DEEPSEEK_API_KEY;
    if (!key) return NextResponse.json({ error: 'Falta DEEPSEEK_API_KEY' }, { status: 500 });

    const body = await req.json();
    const promocion = String(body.promocion || body.contexto || '').trim();
    if (!promocion) return NextResponse.json({ error: 'Falta la promoción' }, { status: 400 });
    const giro = String(body.giro || 'no especificado');
    const anteriores: Huella[] = Array.isArray(body.anteriores) ? (body.anteriores as Huella[]) : [];
    const imagen = typeof body.imagen === 'string' ? body.imagen : '';
    const medidas = imagen ? await medirFoto(imagen) : null;

    // candidatos: se piden hasta 3 rondas de 2 titulares
    const candidatos: string[] = [];
    for (let ronda = 0; ronda < 3 && candidatos.length < 5; ronda++) {
      const r = await llamar(
        key,
        SISTEMA_REDACTOR,
        [
          'Dato crudo: "' + promocion + '"',
          'Giro: ' + giro,
          'Escribe DOS titulares distintos, cada uno máximo 6 palabras, con gancho y la palabra más fuerte al final. Escríbelos con tus palabras, no las del cliente.',
          'Devuelve SOLO este JSON: {"titulares": ["...", "..."]}',
        ].join('\n'),
        1.1
      );
      const arr = r && Array.isArray(r.titulares) ? (r.titulares as unknown[]).filter((x): x is string => typeof x === 'string') : [];
      for (const t of arr) {
        const limpio = t.replace(/\s+/g, ' ').trim().slice(0, 70);
        if (limpio && !candidatos.includes(limpio)) candidatos.push(limpio);
      }
    }
    if (!candidatos.length) candidatos.push(promocion.slice(0, 70));

    // el juez elige
    let titular = candidatos[0];
    let porque = '';
    try {
      const baseUrl = new URL(req.url).origin;
      const j = await fetch(baseUrl + '/api/juez', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ promocion, giro, candidatos }),
      });
      if (j.ok) {
        const jd = await j.json();
        titular = String(jd.titular || candidatos[0]);
        porque = String(jd.porque || '');
      }
    } catch {
      // si el juez falla, se usa el primer candidato
    }

    // diseño y apoyo
    const d = await llamar(
      key,
      SISTEMA_DISENO,
      [
        'Promoción: "' + promocion + '" · Giro: ' + giro,
        'Titular ya elegido: "' + titular + '"',
        zonasTexto(medidas),
        'Devuelve SOLO este JSON:',
        '{"apoyo":"línea de apoyo corta o vacío","enfasis":"una palabra del titular","zona":"nombre de la zona elegida","especificacion":{"tratamiento":"...","escala":"...","color":"...","alineacion":"...","jerarquia":"...","logo":"...","interlineado":1.12,"rotacion":0,"ancho_max":880,"espaciado_letras":0},"idea":"una frase corta"}',
        'Valores de tratamiento: solido | outline | sombra | caja | barra | degradado | highlight. escala: dominante | equilibrado | discreto. color: acento_marca | neutro | de_la_foto | duotono. alineacion: izq | der | centro. jerarquia: uniforme | contraste_peso | contraste_tamano | contraste_color. logo: lockup | esquina | integrado | marca_de_agua.',
      ].join('\n'),
      1.0
    );

    const apoyo = String((d && d.apoyo) || '').replace(/\s+/g, ' ').trim().slice(0, 50);
    const enfasis = String((d && d.enfasis) || '').trim();
    const segmentos = armarSegmentos(titular, apoyo, enfasis);

    const pedida = String((d && d.zona) || '').trim();
    const limpias = medidas ? medidas.zonas.slice(0, 5).map((z) => z.nombre) : [];
    const zonaNombre = limpias.includes(pedida) ? pedida : limpias[0] || 'abajo';
    const zona = medidas ? medidas.zonas.find((z) => z.nombre === zonaNombre) || medidas.zonas[0] : null;

    const base = d && d.especificacion && typeof d.especificacion === 'object' ? (d.especificacion as Record<string, unknown>) : {};
    let spec = normalizarEspecificacion(
      { ...base, titular: segmentos, posicion: DE_ZONA[zonaNombre] || 'inferior_izq' },
      titular
    );
    spec = variar(spec, anteriores);

    return NextResponse.json({
      especificacion: spec,
      titular,
      apoyo,
      idea: String((d && d.idea) || '').slice(0, 220),
      porque,
      candidatos: candidatos.slice(0, 5),
      zona: zona ? { nombre: zona.nombre, detalle: zona.detalle, luz: zona.luz, x: zona.x, y: zona.y, w: zona.w, h: zona.h } : null,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error inesperado' }, { status: 500 });
  }
}
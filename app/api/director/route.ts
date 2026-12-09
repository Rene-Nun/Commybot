import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { normalizarEspecificacion } from '@/lib/diseno';
import type { Especificacion } from '@/lib/diseno';
import { medirFoto } from '@/lib/foto';
import type { Medidas } from '@/lib/foto';

export const runtime = 'nodejs';
export const maxDuration = 60;

const URL_DEEPSEEK = 'https://api.deepseek.com/chat/completions';
const MODELO = 'deepseek-chat';

const SISTEMA =
  'Eres director de arte de publicidad para redes sociales en México. Escribes el titular y decides cómo se ve sobre la foto: jerarquía, contraste, aire, un solo punto focal.';

// Ajusta la posición a la foto: el texto va donde hay menos detalle y se elige
// el lado con la luminancia que permita leer. Es corrección, no prohibición.
function ajustarAlaFoto(spec: Especificacion, m: Medidas | null): { spec: Especificacion; luzZona?: number } {
  if (!m) return { spec };
  const { zonas, luz } = m;
  const lado = zonas.arriba <= zonas.abajo ? 'superior' : 'inferior';
  const actual = String(spec.posicion).startsWith('superior') ? 'superior' : 'inferior';
  const horizontal = /_(izq|der)$/.test(String(spec.posicion)) ? String(spec.posicion).split('_')[1] : 'izq';
  const diferencia = Math.abs(zonas.arriba - zonas.abajo);
  const posicion = (diferencia > 0.04 && actual !== lado ? lado + '_' + horizontal : spec.posicion) as Especificacion['posicion'];
  const luzZona = lado === 'superior' ? luz.arriba : luz.abajo;
  return { spec: { ...spec, posicion }, luzZona };
}

function instruccion(d: Record<string, string>, m: Medidas | null): string {
  const medidas = m
    ? 'Zonas de detalle (0 = zona limpia, 1 = zona con mucho detalle): arriba ' + m.zonas.arriba + ', abajo ' + m.zonas.abajo + ', izquierda ' + m.zonas.izquierda + ', derecha ' + m.zonas.derecha + '. Luminancia (0 = oscuro, 1 = claro): arriba ' + m.luz.arriba + ', abajo ' + m.luz.abajo + '. Elige la zona más limpia y el color que contraste con su luminancia.'
    : 'No hay foto medida: elige una composición que funcione sobre cualquier fondo.';

  return [
    'Pieza a diseñar:',
    '- Lo que el negocio quiere comunicar: ' + d.promocion,
    '- Giro: ' + d.giro,
    d.producto ? '- Producto: ' + d.producto : '',
    d.tono ? '- Tono de marca: ' + d.tono : '',
    '',
    medidas,
    '',
    'Devuelve SOLO este JSON:',
    '{"titular": "frase de 3 a 7 palabras", "especificacion": {...}, "idea": "una frase corta que explique la decisión"}',
    '',
    'El titular es TU trabajo: escríbelo como gancho, con las palabras del cliente como contexto, no copiadas. Debe ser corto, concreto y con fuerza al final.',
    '',
    'especificacion acepta solo estas claves y valores:',
    'titular: 1 a 3 bloques {texto, peso(100-900), escala(0.5-2.4), color("acento"|"neutro"), transform("none"|"upper"|"lower"), espaciado(-6 a 20)}. Puedes repartir la frase en bloques para crear jerarquía.',
    'alineacion: izq | der | centro',
    'interlineado: 1 a 1.6',
    'espaciado_letras: -8 a 24',
    'rotacion: -12 a 12',
    'orientacion: horizontal | vertical | apilado',
    'ancho_max: 320 a 960',
    'tratamiento: solido | outline | sombra | caja | barra | degradado | highlight | recorte',
    'capa: sobre_foto | detras_sujeto | en_banda',
    'jerarquia: uniforme | contraste_peso | contraste_tamano | contraste_color',
    'escala: dominante | equilibrado | discreto',
    'posicion: superior_izq | superior_der | inferior_izq | inferior_der | centro | zona_de_aire',
    'color: acento_marca | neutro | de_la_foto | duotono',
    'logo: lockup | esquina | integrado | marca_de_agua',
  ]
    .filter(Boolean)
    .join('\n');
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

    const imagen = typeof body.imagen === 'string' ? body.imagen : '';
    const medidas = imagen ? await medirFoto(imagen) : null;

    const datos = {
      promocion,
      giro: String(body.giro || 'no especificado'),
      producto: String(body.producto || ''),
      tono: String(body.tono || ''),
    };

    const res = await fetch(URL_DEEPSEEK, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: MODELO,
        messages: [
          { role: 'system', content: SISTEMA },
          { role: 'user', content: instruccion(datos, medidas) },
        ],
        temperature: 1.05,
        max_tokens: 800,
        response_format: { type: 'json_object' },
      }),
    });

    if (!res.ok) {
      const t = await res.text();
      return NextResponse.json({ error: 'DeepSeek ' + res.status + ': ' + t.slice(0, 250) }, { status: 502 });
    }

    const data = await res.json();
    const raw = data?.choices?.[0]?.message?.content;
    const texto = typeof raw === 'string' ? raw : '';
    const limpio = texto.replace(/```json|```/g, '').trim();

    let crudo: Record<string, unknown> | null = null;
    try {
      crudo = JSON.parse(limpio) as Record<string, unknown>;
    } catch {
      const m2 = limpio.match(/{[\s\S]*}/);
      if (m2) {
        try { crudo = JSON.parse(m2[0]) as Record<string, unknown>; } catch { crudo = null; }
      }
    }
    if (!crudo) return NextResponse.json({ error: 'El director no devolvió JSON válido' }, { status: 502 });

    const titularEscrito = String(crudo.titular || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const normalizada = normalizarEspecificacion(crudo.especificacion, titularEscrito || promocion);
    const { spec, luzZona } = ajustarAlaFoto(normalizada, medidas);

    return NextResponse.json({
      especificacion: spec,
      titular: titularEscrito,
      idea: String(crudo.idea || '').slice(0, 200),
      medidas,
      luz_zona: luzZona,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}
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

const SISTEMA = [
  'Eres redactor publicitario y director de arte de redes sociales en México.',
  'Trabajas para microempresarios que no saben de marketing: te dan un dato crudo y tú lo conviertes en un anuncio que la gente entiende y comparte.',
  'Escribes como se habla en México, para redes: corto, concreto, con gracia si cabe, sin sonar a volante de oferta.',
].join(' ');

const REGLAS_COPY = [
  'Cómo escribir:',
  '- Primero entiende la OFERTA: qué se vende, cuánto cuesta o qué descuento, hasta cuándo, para quién.',
  '- Escribe de nuevo con tus palabras. El texto del dueño es solo el dato, nunca la redacción: no copies sus palabras ni su forma de hablar.',
  '- Español de México, tuteo, lenguaje de redes. Nada de anglicismos, ni “OFF”, ni “lote”, ni palabras de oficina.',
  '- Línea principal: máximo 6 palabras. Debe tener un gancho y dejar la palabra más fuerte al final.',
  '- Línea de apoyo (opcional): máximo 5 palabras, con el dato que falta (precio, fecha, condición).',
  '- Elige UNA palabra de la línea principal para acentuar en color.',
].join('\n');

function zonasTexto(m: Medidas | null): string {
  if (!m) return 'Sin foto medida: elige zona "abajo".';
  const top = m.zonas.slice(0, 5);
  return (
    'Zonas libres de la foto, de más limpia a menos (detalle 0 = vacío, 1 = lleno de cosas; luz 0 = oscuro, 1 = claro):\n' +
    top.map((z) => '- ' + z.nombre + ': detalle ' + z.detalle + ', luz ' + z.luz).join('\n') +
    '\nElige una de estas zonas. El texto NO debe quedar sobre una cara o sobre el producto.'
  );
}

function instruccion(d: Record<string, string>, m: Medidas | null, extra: string): string {
  return [
    'Dato crudo del dueño: "' + d.promocion + '"',
    'Giro: ' + d.giro,
    d.producto ? 'Producto: ' + d.producto : '',
    d.tono ? 'Tono de marca: ' + d.tono : '',
    '',
    REGLAS_COPY,
    '',
    zonasTexto(m),
    '',
    'Devuelve SOLO este JSON:',
    '{"oferta":"qué se ofrece en una frase","titular":"línea principal","apoyo":"línea de apoyo o vacío","enfasis":"una palabra del titular","zona":"nombre de la zona elegida","especificacion":{...},"idea":"una frase sobre la decisión de diseño"}',
    '',
    'especificacion acepta solo estas claves y valores:',
    'tratamiento: solido | outline | sombra | caja | barra | degradado | highlight',
    'capa: sobre_foto | detras_sujeto | en_banda',
    'jerarquia: uniforme | contraste_peso | contraste_tamano | contraste_color',
    'escala: dominante | equilibrado | discreto',
    'posicion: superior_izq | superior_der | inferior_izq | inferior_der | centro',
    'color: acento_marca | neutro | de_la_foto | duotono',
    'alineacion: izq | der | centro',
    'interlineado: 1 a 1.6',
    'espaciado_letras: -8 a 24',
    'rotacion: -12 a 12',
    'ancho_max: 320 a 960',
    'logo: lockup | esquina | integrado | marca_de_agua',
    extra,
  ]
    .filter(Boolean)
    .join('\n');
}

function sinAcentos(t: string): string {
  return t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function palabras(t: string): Set<string> {
  return new Set(sinAcentos(t).split(/[^a-z0-9$%]+/).filter((w) => w.length > 3));
}

// ¿El titular recicló las palabras del dueño? Se mide, no se prohíbe.
function reciclado(titular: string, original: string): boolean {
  const a = palabras(titular);
  const b = palabras(original);
  if (!a.size || !b.size) return false;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter += 1;
  return inter / a.size > 0.7;
}

// Construye los segmentos: línea principal + acento + apoyo.
function armarSegmentos(titular: string, apoyo: string, enfasis: string): Segmento[] {
  const segs: Segmento[] = [];
  const t = titular.trim();
  const em = enfasis.trim();
  const idx = em ? sinAcentos(t).indexOf(sinAcentos(em)) : -1;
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

async function pedir(key: string, contenido: string) {
  const res = await fetch(URL_DEEPSEEK, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({
      model: MODELO,
      messages: [
        { role: 'system', content: SISTEMA },
        { role: 'user', content: contenido },
      ],
      temperature: 1.1,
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

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ error: 'No autenticado' }, { status: 401 });

    const key = process.env.DEEPSEEK_API_KEY;
    if (!key) return NextResponse.json({ error: 'Falta DEEPSEEK_API_KEY' }, { status: 500 });

    const body = await req.json();
    const promocion = String(body.promocion || body.contexto || '').trim();
    if (!promocion) return NextResponse.json({ error: 'Falta la promoción' }, { status: 400 });

    const anteriores: Huella[] = Array.isArray(body.anteriores) ? (body.anteriores as Huella[]) : [];
    const imagen = typeof body.imagen === 'string' ? body.imagen : '';
    const medidas = imagen ? await medirFoto(imagen) : null;

    const datos = {
      promocion,
      giro: String(body.giro || 'no especificado'),
      producto: String(body.producto || ''),
      tono: String(body.tono || ''),
    };

    let crudo = await pedir(key, instruccion(datos, medidas, ''));
    if (!crudo) return NextResponse.json({ error: 'El director no respondió' }, { status: 502 });

    let titular = String(crudo.titular || '').replace(/\s+/g, ' ').trim().slice(0, 70);
    let apoyo = String(crudo.apoyo || '').replace(/\s+/g, ' ').trim().slice(0, 50);

    // Si recicló las palabras del dueño, se le pide de nuevo, ya con el diagnóstico.
    if (titular && reciclado(titular, promocion)) {
      const otro = await pedir(
        key,
        instruccion(datos, medidas, 'Tu intento anterior fue "' + titular + '", que repite las palabras del dueño. Escríbelo de nuevo con otras palabras: un gancho de redes, no el dato copiado.')
      );
      if (otro && otro.titular) {
        titular = String(otro.titular).replace(/\s+/g, ' ').trim().slice(0, 70);
        apoyo = String(otro.apoyo || '').replace(/\s+/g, ' ').trim().slice(0, 50);
        crudo = otro;
      }
    }

    const enfasis = String(crudo.enfasis || '').trim();
    const segmentos = armarSegmentos(titular || promocion, apoyo, enfasis);

    // Zona: solo se acepta una de las más limpias.
    const pedida = String(crudo.zona || '').trim();
    const limpias = medidas ? medidas.zonas.slice(0, 5).map((z) => z.nombre) : [];
    const zonaNombre = limpias.includes(pedida) ? pedida : limpias[0] || 'abajo';
    const zona = medidas ? medidas.zonas.find((z) => z.nombre === zonaNombre) || medidas.zonas[0] : null;

    const base = crudo.especificacion && typeof crudo.especificacion === 'object' ? (crudo.especificacion as Record<string, unknown>) : {};
    let spec = normalizarEspecificacion(
      { ...base, titular: segmentos, posicion: DE_ZONA[zonaNombre] || 'inferior_izq' },
      titular
    );
    spec = variar(spec, anteriores);

    return NextResponse.json({
      especificacion: spec,
      titular,
      apoyo,
      oferta: String(crudo.oferta || '').slice(0, 160),
      idea: String(crudo.idea || '').slice(0, 220),
      zona: zona ? { nombre: zona.nombre, detalle: zona.detalle, luz: zona.luz, x: zona.x, y: zona.y, w: zona.w, h: zona.h } : null,
      zonas: medidas ? medidas.zonas.slice(0, 5) : [],
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}
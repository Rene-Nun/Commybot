import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { normalizarEspecificacion } from '@/lib/diseno';
import type { Especificacion } from '@/lib/diseno';
import { medirFoto } from '@/lib/foto';
import type { Medidas } from '@/lib/foto';
import { variar, huella } from '@/lib/variedad';
import type { Huella } from '@/lib/variedad';

export const runtime = 'nodejs';
export const maxDuration = 60;

const URL_DEEPSEEK = 'https://api.deepseek.com/chat/completions';
const MODELO = 'deepseek-chat';

const SISTEMA_REDACTOR =
  'Eres redactor publicitario de redes en México. Conviertes lo que un microempresario te cuenta en un titular que una marca real publicaría, con tus palabras.';

const SISTEMA_ARTE =
  'Eres director de arte de publicidad de redes en México. Compones: decides qué línea del titular va enorme, cuál pequeña, y qué superficie le da casa al texto para que la foto respire.';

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

const normal = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

type LineaCruda = { texto: string; escala?: number; peso?: number; color?: string };

// El director de arte puede inventar palabras al partir. Si lo hace, se
// descarta su partición y se parte el titular aprobado, sin inventar nada.
function lineasValidas(titular: string, crudas: LineaCruda[]): boolean {
  if (!crudas.length) return false;
  const propias = normal(titular).split(' ').filter(Boolean);
  const dichas = normal(crudas.map((l) => l.texto).join(' ')).split(' ').filter(Boolean);
  if (!dichas.length) return false;
  if (dichas.length < Math.ceil(propias.length * 0.7)) return false;
  return dichas.every((w) => propias.includes(w));
}

function partirSinInventar(titular: string): LineaCruda[] {
  const palabras = titular.split(/\s+/).filter(Boolean);
  if (palabras.length <= 1) return [{ texto: titular, escala: 1, peso: 900 }];
  if (palabras.length === 2) return [
    { texto: palabras[0], escala: 0.66, peso: 600 },
    { texto: palabras[1], escala: 1, peso: 900 },
  ];
  const corte = Math.max(1, Math.floor(palabras.length / 2));
  return [
    { texto: palabras.slice(0, corte).join(' '), escala: 0.6, peso: 600 },
    { texto: palabras.slice(corte).join(' '), escala: 1, peso: 900 },
  ];
}

function focoDeZona(nombre: string): number {
  if (nombre.startsWith('arriba')) return 0.85;
  if (nombre.startsWith('abajo')) return 0.15;
  return 0.45;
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
    const medidas: Medidas | null = imagen ? await medirFoto(imagen) : null;

    // 1) candidatos de titular
    const candidatos: string[] = [];
    for (let ronda = 0; ronda < 3 && candidatos.length < 5; ronda++) {
      const r = await llamar(
        key,
        SISTEMA_REDACTOR,
        [
          'Esto te cuenta el dueño: "' + promocion + '"',
          'Giro: ' + giro,
          'Escribe DOS titulares distintos, de 2 a 6 palabras, con gancho. Con tus palabras, no las suyas.',
          'Devuelve solo este JSON: {"titulares": ["...", "..."]}',
        ].join('\n'),
        1.1
      );
      const arr = r && Array.isArray(r.titulares) ? (r.titulares as unknown[]).filter((x): x is string => typeof x === 'string') : [];
      for (const t of arr) {
        const limpio = t.replace(/\s+/g, ' ').trim().slice(0, 60);
        if (limpio && !candidatos.includes(limpio)) candidatos.push(limpio);
      }
    }
    if (!candidatos.length) candidatos.push(promocion.slice(0, 60));

    // 2) el juez elige
    let titular = candidatos[0];
    let porque = '';
    try {
      const j = await fetch(new URL(req.url).origin + '/api/juez', {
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
      // sin juez se usa el primer candidato
    }

    // 3) composición
    const aire = medidas
      ? 'El aire de la foto está ' + medidas.zonas.slice(0, 3).map((z) => z.nombre).join(', ') + '.'
      : '';

    const d = await llamar(
      key,
      SISTEMA_ARTE,
      [
        'Titular aprobado: "' + titular + '"',
        'Giro: ' + giro + '. ' + aire,
        'Elige estructura: "banda" (foto completa, texto en barra sólida abajo) o "panel" (foto a la izquierda, columna sólida a la derecha).',
        'Parte el titular en 1 a 4 líneas. Cada línea es una decisión: la del golpe va escala 1 y peso 900; las de apoyo 0.6 y peso 600.',
        'Puedes sumar una etiqueta de 1 o 2 palabras para arriba y una línea de apoyo de máximo 8 palabras.',
        'Devuelve solo este JSON: {"estructura":"banda|panel","color_base":"oscuro|claro","alineacion":"izq|centro|der","escala":"dominante|equilibrado|discreto","etiqueta":"","lineas":[{"texto":"","escala":1,"peso":900,"color":"acento"}],"apoyo":"","porque":"una frase"}',
      ].join('\n'),
      0.9
    );

    const crudas: LineaCruda[] = [];
    if (d && Array.isArray(d.lineas)) {
      for (const item of d.lineas as unknown[]) {
        if (typeof item === 'string') {
          const t = item.trim();
          if (t) crudas.push({ texto: t, escala: 1, peso: 900 });
        } else if (item && typeof item === 'object') {
          const o = item as Record<string, unknown>;
          const t = typeof o.texto === 'string' ? o.texto.trim() : '';
          if (t) crudas.push({
            texto: t,
            escala: typeof o.escala === 'number' ? o.escala : 1,
            peso: typeof o.peso === 'number' ? o.peso : 900,
            color: typeof o.color === 'string' ? o.color : undefined,
          });
        }
      }
    }
    const lineas = lineasValidas(titular, crudas) ? crudas.slice(0, 4) : partirSinInventar(titular);

    const zonaLimpia = medidas ? medidas.zonas[0] : null;
    const estructura = d && (d.estructura === 'panel' || d.estructura === 'banda') ? d.estructura : 'banda';

    let spec: Especificacion = normalizarEspecificacion(
      {
        estructura,
        etiqueta: d && typeof d.etiqueta === 'string' ? d.etiqueta : '',
        titular: lineas,
        apoyo: d && typeof d.apoyo === 'string' ? d.apoyo : '',
        alineacion: d && typeof d.alineacion === 'string' ? d.alineacion : 'izq',
        color_base: d && typeof d.color_base === 'string' ? d.color_base : 'oscuro',
        escala: d && typeof d.escala === 'string' ? d.escala : 'equilibrado',
        logo: body.logo ? 'banda' : 'ninguno',
        foto: { foco: zonaLimpia ? focoDeZona(zonaLimpia.nombre) : 0.45, oscurecer: 0 },
      },
      titular
    );
    spec = variar(spec, anteriores);

    return NextResponse.json({
      especificacion: spec,
      titular,
      apoyo: spec.apoyo,
      etiqueta: spec.etiqueta,
      idea: String((d && d.porque) || '').slice(0, 220),
      porque,
      candidatos: candidatos.slice(0, 5),
      huella: huella(spec),
      zona: zonaLimpia
        ? { nombre: zonaLimpia.nombre, detalle: zonaLimpia.detalle, luz: zonaLimpia.luz, x: zonaLimpia.x, y: zonaLimpia.y, w: zonaLimpia.w, h: zonaLimpia.h }
        : null,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error inesperado' }, { status: 500 });
  }
}

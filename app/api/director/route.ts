import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { normalizarEspecificacion, partirTitular, cortesValidos, titularCorto, apoyoCorto, comparte, palabras } from '@/lib/diseno';
import type { Especificacion, LineaTitular } from '@/lib/diseno';
import { medirFoto } from '@/lib/foto';
import type { Medidas } from '@/lib/foto';
import { variar, huella } from '@/lib/variedad';
import type { Huella } from '@/lib/variedad';
import { elegirTitular } from '@/lib/juez';

export const runtime = 'nodejs';
export const maxDuration = 60;

const URL_DEEPSEEK = 'https://api.deepseek.com/chat/completions';
const MODELO = 'deepseek-chat';

const SISTEMA_REDACTOR =
  'Eres redactor publicitario de redes en México. Escribes titulares de banner: dos o tres palabras, como los de una marca real.';

const SISTEMA_ARTE =
  'Eres director de arte de redes en México. Compartes el titular en líneas y eliges dónde vive el texto.';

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
      max_tokens: 600,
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

function recortar(t: string): string {
  const p = palabras(t).filter((w) => !/^(de|del|la|el|los|las|un|una|y|o|a|en|con|por|para|que|al|se|su|sus|lo)$/i.test(w));
  return p.slice(0, 3).join(' ');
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

    // 1) candidatos. Los largos se descartan aquí, contando palabras: no se le
    //    pide al modelo que sea breve, se le rechaza lo que no lo es.
    const candidatos: string[] = [];
    let ultimoLargo = '';
    for (let ronda = 0; ronda < 5 && candidatos.length < 4; ronda++) {
      const r = await llamar(
        key,
        SISTEMA_REDACTOR,
        [
          'Esto cuenta el dueño: "' + promocion + '"',
          'Giro: ' + giro,
          'Dos titulares distintos de dos o tres palabras. El golpe va en la última.',
          'Devuelve solo este JSON: {"titulares": ["...", "..."]}',
        ].join('\n'),
        1.15
      );
      const arr = r && Array.isArray(r.titulares) ? (r.titulares as unknown[]).filter((x): x is string => typeof x === 'string') : [];
      for (const t of arr) {
        const limpio = t.replace(/\s+/g, ' ').trim();
        if (!limpio) continue;
        if (titularCorto(limpio)) {
          if (!candidatos.includes(limpio)) candidatos.push(limpio);
        } else if (!ultimoLargo || limpio.length < ultimoLargo.length) {
          ultimoLargo = limpio;
        }
      }
    }
    if (!candidatos.length) candidatos.push(recortar(ultimoLargo || promocion));

    // 2) el juez elige entre los que sí caben
    let titular = candidatos[0];
    let porque = '';
    try {
      const v = await elegirTitular(key, promocion, giro, candidatos);
      if (v.titular) titular = v.titular;
      porque = v.porque;
    } catch {
      // si el juez falla se usa el primer candidato
    }

    // 3) composición
    const d = await llamar(
      key,
      SISTEMA_ARTE,
      [
        'Titular: "' + titular + '"',
        'Elige "banda" (foto completa, barra sólida abajo) o "panel" (foto a la izquierda, columna sólida a la derecha).',
        'Parte el titular en 2 o 3 líneas. Una línea lleva rol "principal"; las demás "secundaria". No inventes palabras ni las partas.',
        'Puedes sumar "etiqueta" de 1 o 2 palabras y "apoyo" de máximo 4 palabras con un dato que el titular no dice (tallas, envío, precio).',
        'Devuelve solo este JSON: {"estructura":"banda|panel","escala":"dominante|equilibrado|discreto","color_base":"oscuro|claro","alineacion":"izq|centro|der","etiqueta":"","lineas":[{"texto":"","rol":"principal"}],"apoyo":"","porque":""}',
      ].join('\n'),
      0.9
    );

    const crudas: LineaTitular[] = [];
    if (d && Array.isArray(d.lineas)) {
      for (const item of d.lineas as unknown[]) {
        if (typeof item === 'string') {
          if (item.trim()) crudas.push({ texto: item.trim(), rol: 'secundaria' });
        } else if (item && typeof item === 'object') {
          const o = item as Record<string, unknown>;
          const t = typeof o.texto === 'string' ? o.texto.trim() : '';
          if (t) crudas.push({ texto: t, rol: o.rol === 'principal' ? 'principal' : 'secundaria' });
        }
      }
    }
    const lineas = cortesValidos(titular, crudas) ? crudas : partirTitular(titular);

    const etiquetaCruda = d && typeof d.etiqueta === 'string' ? d.etiqueta.trim() : '';
    const etiqueta =
      etiquetaCruda && palabras(etiquetaCruda).length <= 2 && !comparte(etiquetaCruda, titular) ? etiquetaCruda : '';

    const apoyoCrudo = d && typeof d.apoyo === 'string' ? d.apoyo.trim() : '';
    const apoyo =
      apoyoCrudo && apoyoCorto(apoyoCrudo) && !comparte(apoyoCrudo, titular) && !comparte(apoyoCrudo, etiqueta)
        ? apoyoCrudo
        : '';

    const zonaLimpia = medidas ? medidas.zonas[0] : null;

    let spec: Especificacion = normalizarEspecificacion(
      {
        estructura: d && (d.estructura === 'panel' || d.estructura === 'banda') ? d.estructura : 'banda',
        etiqueta,
        titular: lineas,
        apoyo,
        alineacion: d && typeof d.alineacion === 'string' ? d.alineacion : 'izq',
        escala: d && typeof d.escala === 'string' ? d.escala : 'equilibrado',
        color_base: d && typeof d.color_base === 'string' ? d.color_base : 'oscuro',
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

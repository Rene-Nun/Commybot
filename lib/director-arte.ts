// lib/director-arte.ts
//
// El director de arte con visión. Mira las fotos del producto y escribe la escena
// de ESTE negocio. Vive en una librería para que la usen tanto la ruta /api/concepto
// como el generador de imagen, sin llamadas HTTP internas que pierden la sesión.

import { novedad, UMBRALES } from './evaluacion';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const CHAT_URL = 'https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1/chat/completions';
const MODELS = ['qwen3-vl-plus', 'qwen-vl-max'];

const INSTRUCCION = [
  'Eres director de arte de fotografía publicitaria para negocios pequeños de México.',
  'Mira las fotos del producto y el contexto del dueño.',
  '',
  'Propón 3 conceptos distintos entre sí. Cada uno describe UNA foto que se pueda tomar de verdad en ese negocio.',
  '',
  'Devuelve SOLO este JSON:',
  '{"conceptos":[{"idea":"qué comunica y por qué funciona, una frase","emocion":"qué siente quien la ve, dos o tres palabras","escena":"la foto completa: lugar, luz, momento, lente, distancia y qué hace el producto o quién lo usa","fondo":"el mismo lugar y la misma luz SIN el producto ni su plato: solo el ambiente, los objetos que lo rodean y la superficie despejada donde se posa","composicion":"dónde queda el producto en el cuadro y en qué parte queda el aire libre para el texto","acomodo":"dónde está físicamente cada producto y qué hacen las manos o el cuerpo con él","jerarquia":"qué línea del titular debe cargar el golpe y por qué"}]}',
  '',
  'La escena la decides tú para ESTE negocio: concreta, real, fotografiable sin producción.',
  'Cada producto se coloca donde una persona lo pondría de verdad: el suelo, una mesa, un estante, las dos manos.',
  'Con dos o más productos distintos, el acomodo natural es juntos sobre una superficie o uno en cada mano; repartidos en el cuerpo de una sola persona no ocurre.',
  'Si aparece una persona, el encuadre se declara: cuerpo entero o medio cuerpo, con la cabeza dentro del cuadro o el corte a la altura del pecho.',
  'No escribas texto dentro de la imagen.',
].join('\n');

export type Concepto = {
  idea: string;
  emocion: string;
  escena: string;
  composicion: string;
  acomodo: string;
  jerarquia: string;
  fondo: string;
  novedad: number;
};

export type Entrada = {
  key: string;
  images: string[];
  contexto?: string;
  giro?: string;
  tono?: string;
  palette?: string[];
  brief?: unknown;
  anteriores?: string[];
  productos?: string[];
  contrato?: string;
};

function limpiar(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function normalizar(crudos: unknown): Omit<Concepto, 'novedad'>[] {
  if (!Array.isArray(crudos)) return [];
  const salida: Omit<Concepto, 'novedad'>[] = [];
  for (const item of crudos.slice(0, 3)) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const c = {
      idea: limpiar(o.idea, 180),
      emocion: limpiar(o.emocion, 40),
      escena: limpiar(o.escena, 420),
      composicion: limpiar(o.composicion, 220),
      acomodo: limpiar(o.acomodo, 200),
      jerarquia: limpiar(o.jerarquia, 160),
      fondo: limpiar(o.fondo, 480),
    };
    if (c.escena) salida.push(c);
  }
  return salida;
}

// Ultimo motivo por el que el director no devolvio conceptos (para diagnostico de la ruta /api/componer).
export let ultimoDiagnosticoDirector = '';

async function pedir(key: string, contenido: unknown[], evitar: string[], contrato?: string): Promise<Omit<Concepto, 'novedad'>[]> {
  let texto = INSTRUCCION;
  if (contrato) texto += '\n\n' + contrato + '\nEscribe el campo "fondo" con el ambiente acomodado a esas zonas y con la misma cámara de la escena: lugar, luz, lente, distancia, ángulo y altura de cámara, y lo que se ve al fondo del lugar.';
  if (evitar.length) texto += '\n\nYa hiciste estas piezas para este negocio; no las repitas: ' + evitar.slice(-4).join(' | ').slice(0, 600);
  const diag: string[] = [];

  for (const model of MODELS) {
    try {
      const res = await fetch(CHAT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: [...contenido, { type: 'text', text: texto }] }],
          temperature: 0.9,
          max_tokens: 2200,
        }),
      });
      if (!res.ok) {
        let cuerpo = '';
        try { cuerpo = (await res.text()).slice(0, 110); } catch { /* sin cuerpo */ }
        diag.push(model + ' respondió ' + res.status + ': ' + cuerpo);
        continue;
      }
      const data = await res.json();
      const raw = data?.choices?.[0]?.message?.content;
      const finish = data?.choices?.[0]?.finish_reason || '';
      const t = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw.map((p: { text?: string }) => p?.text || '').join(' ') : '';
      const m = t.match(/{[\s\S]*}/);
      if (!m) {
        diag.push(model + ' sin JSON (finish: ' + finish + '): ' + String(t || '').slice(0, 120));
        continue;
      }
      let parsed: { conceptos?: unknown } | null = null;
      try { parsed = JSON.parse(m[0]) as { conceptos?: unknown }; } catch {
        diag.push(model + ' JSON incompleto (finish: ' + finish + ', ' + String(t || '').length + ' chars): ' + String(t || '').slice(-110));
        continue;
      }
      const lista = normalizar(parsed?.conceptos);
      if (lista.length) { ultimoDiagnosticoDirector = ''; return lista; }
      diag.push(model + ' devolvió conceptos sin escena');
    } catch (e) {
      diag.push(model + ' error: ' + (e instanceof Error ? e.message : 'desconocido'));
    }
  }
  ultimoDiagnosticoDirector = diag.join(' | ').slice(0, 400);
  return [];
}

// El director nunca mira más de 1024 px: se recorta aquí, antes de mandar la foto.
const MAX_LADO = 1024;

async function reducir(dataUrl: string): Promise<string> {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return '';
  try {
    const b64 = dataUrl.includes(';base64,') ? dataUrl.split(';base64,')[1] : dataUrl;
    const img = await loadImage(Buffer.from(b64, 'base64'));
    const lado = Math.max(img.width, img.height);
    if (lado <= MAX_LADO) return dataUrl;
    const escala = MAX_LADO / lado;
    const c = createCanvas(Math.round(img.width * escala), Math.round(img.height * escala));
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return 'data:image/jpeg;base64,' + c.toBuffer('image/jpeg', 90).toString('base64');
  } catch {
    return dataUrl;
  }
}

export async function conceptos(e: Entrada): Promise<Concepto[]> {
  const anteriores = Array.isArray(e.anteriores) ? e.anteriores.filter((x) => typeof x === 'string').slice(-6) : [];

  const datos = [
    e.contexto ? 'Lo que cuenta el dueño: ' + e.contexto : '',
    e.giro ? 'Giro: ' + e.giro : '',
    e.tono ? 'Tono de la marca: ' + e.tono : '',
    e.palette && e.palette.length ? 'Paleta de la marca: ' + e.palette.join(', ') : '',
    e.productos && e.productos.length > 1 ? 'En las fotos hay ' + e.productos.length + ' productos distintos y la escena los incluye a todos: ' + e.productos.join(', ') : '',
    e.brief ? 'Lo que se sabe del producto: ' + JSON.stringify(e.brief).slice(0, 600) : '',
  ].filter(Boolean).join('\n');

  const fotos = (await Promise.all(e.images.slice(0, 2).map((url) => reducir(url)))).filter(Boolean);

  const contenido: unknown[] = [
    ...fotos.map((url) => ({ type: 'image_url', image_url: { url } })),
    ...(datos ? [{ type: 'text', text: datos }] : []),
  ];

  let crudos = await pedir(e.key, contenido, anteriores, e.contrato);
  if (!crudos.length) return [];

  let lista: Concepto[] = crudos.map((c) => ({ ...c, novedad: novedad(c.escena + ' ' + c.idea, anteriores) }));
  let buenos = lista.filter((c) => c.novedad >= UMBRALES.novedad);

  // Si todos se parecen a lo anterior, se pide una vez más con el aviso.
  if (!buenos.length && anteriores.length) {
    crudos = await pedir(e.key, contenido, [...anteriores, ...lista.map((c) => c.escena)], e.contrato);
    if (crudos.length) {
      lista = crudos.map((c) => ({ ...c, novedad: novedad(c.escena + ' ' + c.idea, anteriores) }));
      buenos = lista.filter((c) => c.novedad >= UMBRALES.novedad);
    }
  }

  return (buenos.length ? buenos : lista).sort((a, b) => b.novedad - a.novedad).slice(0, 3);
}
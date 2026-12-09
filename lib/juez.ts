import 'server-only';

// El juez elige entre candidatos con criterio de oficio. No tiene listas de
// palabras prohibidas: si una palabra suena a bodega, la descarta por juicio.
// Vive en una librería y no en una ruta porque el director lo llama en el
// servidor: una llamada HTTP interna no llevaría la sesión de Clerk.

const URL_DEEPSEEK = 'https://api.deepseek.com/chat/completions';
const MODELO = 'deepseek-chat';

const SISTEMA =
  'Eres director creativo de publicidad en redes para México. Juzgas titulares: ¿los publicaría una marca real? ¿tienen gancho? ¿suenan a anuncio o a inventario de bodega? Puntúas con criterio de oficio.';

export type Veredicto = { mejor: number; titular: string; porque: string };

type Puntaje = { i: number; gancho: number; oficio: number; ajuste: number };

export async function elegirTitular(
  key: string,
  promocion: string,
  giro: string,
  candidatos: string[]
): Promise<Veredicto> {
  const lista = candidatos.filter((c) => typeof c === 'string' && c.trim()).slice(0, 6);
  if (lista.length < 2) return { mejor: 0, titular: lista[0] || '', porque: 'un solo candidato' };

  const instruccion = [
    'Promoción del cliente: "' + promocion + '"',
    'Giro: ' + giro,
    '',
    'Candidatos:',
    lista.map((c, i) => i + '. ' + c).join('\n'),
    '',
    'Puntúa cada uno del 1 al 5 en:',
    '- gancho: ¿detiene el scroll y despierta deseo?',
    '- oficio: ¿lo publicaría una marca real o suena a bodega, catálogo o volante?',
    '- ajuste: ¿comunica la oferta sin repetir las palabras del cliente?',
    '',
    'Devuelve solo este JSON:',
    '{"mejor": <índice 0 a ' + (lista.length - 1) + '>, "puntajes": [{"i":0,"gancho":5,"oficio":5,"ajuste":5}], "porque": "una frase corta"}',
  ].join('\n');

  const res = await fetch(URL_DEEPSEEK, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
    body: JSON.stringify({
      model: MODELO,
      messages: [
        { role: 'system', content: SISTEMA },
        { role: 'user', content: instruccion },
      ],
      temperature: 0.3,
      max_tokens: 500,
      response_format: { type: 'json_object' },
    }),
  });

  if (!res.ok) return { mejor: 0, titular: lista[0], porque: 'el juez no respondió' };

  const data = await res.json();
  const raw = data?.choices?.[0]?.message?.content;
  const texto = typeof raw === 'string' ? raw : '';
  const limpio = texto.replace(/```json|```/g, '').trim();

  let crudo: Record<string, unknown> | null = null;
  try {
    crudo = JSON.parse(limpio) as Record<string, unknown>;
  } catch {
    const m = limpio.match(/{[\s\S]*}/);
    if (m) {
      try { crudo = JSON.parse(m[0]) as Record<string, unknown>; } catch { crudo = null; }
    }
  }

  let mejor = 0;
  if (crudo) {
    const n = Number(crudo.mejor);
    if (Number.isInteger(n) && n >= 0 && n < lista.length) mejor = n;
    else if (Array.isArray(crudo.puntajes)) {
      // si no dio índice, se suma lo que sí dio
      const puntos = (crudo.puntajes as Puntaje[]).filter((p) => typeof p === 'object' && p);
      let max = -1;
      for (const p of puntos) {
        const total = (Number(p.gancho) || 0) + (Number(p.oficio) || 0) + (Number(p.ajuste) || 0);
        if (total > max && Number.isInteger(p.i) && p.i >= 0 && p.i < lista.length) {
          max = total;
          mejor = p.i;
        }
      }
    }
  }

  return {
    mejor,
    titular: lista[mejor],
    porque: crudo ? String(crudo.porque || '').slice(0, 240) : 'sin veredicto',
  };
}

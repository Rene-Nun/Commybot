'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { contraste, energiaPorBanda, UMBRALES } from '@/lib/evaluacion';

// Banco de pruebas. No es parte del producto: sirve para juzgar piezas con numeros
// en vez de con memoria, y para que la vara salga de las piezas aprobadas.

type Pieza = {
  id: string;
  image_url: string;
  copy: string[];
  created_at: string;
  expediente_url?: string | null;
  bg_url?: string | null;
};

type Registro = {
  headline?: string;
  lineas?: string[];
  acento?: string;
  texto_sobre_acento?: string;
  uso?: Record<string, string | number>;
  ms?: Record<string, number>;
  bg_url?: string;
};

type Bandas = { arriba: number; abajo: number; izquierda: number; derecha: number; centro: number };

const PAPEL = '#F2EDE6';
const TINTA = '#141414';

function bandaDe(zona: string): keyof Bandas | null {
  if (!zona) return null;
  if (zona[0] === 't') return 'arriba';
  if (zona[0] === 'b') return 'abajo';
  if (zona[1] === 'l') return 'izquierda';
  if (zona[1] === 'r') return 'derecha';
  return 'centro';
}

async function medirBandas(url: string): Promise<Bandas> {
  const img = new window.Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await new Promise<void>((res, rej) => {
    img.onload = () => res();
    img.onerror = () => rej(new Error('no cargó la foto'));
  });
  const lado = 256;
  const c = document.createElement('canvas');
  c.width = lado;
  c.height = lado;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('sin canvas');
  ctx.drawImage(img, 0, 0, lado, lado);
  const d = ctx.getImageData(0, 0, lado, lado);
  return energiaPorBanda({ data: d.data, width: lado, height: lado });
}

const ETIQUETAS: { k: string; t: string }[] = [
  { k: 'producto', t: 'El producto salió exacto' },
  { k: 'todos', t: 'Aparecen todos los productos' },
  { k: 'escala', t: 'La escala es creíble' },
  { k: 'gusta', t: 'Me gusta la pieza' },
];

export default function EvalPage() {
  const [piezas, setPiezas] = useState<Pieza[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [registro, setRegistro] = useState<Registro | null>(null);
  const [bandas, setBandas] = useState<Bandas | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [marcas, setMarcas] = useState<Record<string, Record<string, boolean>>>({});
  const [exportado, setExportado] = useState('');

  useEffect(() => {
    const guardado = window.localStorage.getItem('eval:v1');
    if (guardado) {
      try {
        setMarcas(JSON.parse(guardado));
      } catch {
        // sin marcas previas
      }
    }
    fetch('/api/designs')
      .then((r) => r.json())
      .then((d) => setPiezas(Array.isArray(d.designs) ? d.designs : []))
      .catch(() => setError('No se pudo leer el historial'));
  }, []);

  const actual = useMemo(() => piezas.find((p) => p.id === sel) || null, [piezas, sel]);

  useEffect(() => {
    setRegistro(null);
    setBandas(null);
    setError(null);
    if (!actual) return;
    if (actual.expediente_url) {
      fetch(actual.expediente_url)
        .then((r) => r.json())
        .then((j) => setRegistro(j))
        .catch(() => setError('No se pudo leer el expediente de esta pieza'));
    }
    if (actual.bg_url) {
      medirBandas(actual.bg_url)
        .then(setBandas)
        .catch(() => setError('No se pudo medir la foto de fondo'));
    }
  }, [actual]);

  const guardar = useCallback(
    (k: string, v: boolean) => {
      if (!sel) return;
      setMarcas((prev) => {
        const next = { ...prev, [sel]: { ...(prev[sel] || {}), [k]: v } };
        window.localStorage.setItem('eval:v1', JSON.stringify(next));
        return next;
      });
    },
    [sel]
  );

  const zona = String(registro?.uso?.zona || '');
  const banda = bandaDe(zona);
  const energia = bandas && banda ? bandas[banda] : null;
  const superficie = String(registro?.uso?.superficie || '');
  const capaFondo =
    superficie === 'paper' ? PAPEL : superficie === 'ink' ? TINTA : superficie === 'accent' ? String(registro?.acento || '') : '';
  const contrasteTxt = capaFondo && registro?.texto_sobre_acento ? contraste(String(registro.texto_sobre_acento), capaFondo) : null;

  const copiar = () => {
    const salida = piezas
      .filter((p) => marcas[p.id])
      .map((p) => ({ id: p.id, fecha: p.created_at, ...marcas[p.id] }));
    setExportado(JSON.stringify(salida, null, 2));
  };

  return (
    <main className="mx-auto max-w-3xl px-4 py-8 text-neutral-900">
      <h1 className="text-xl font-semibold">Banco de pruebas</h1>
      <p className="mt-1 text-xs text-neutral-500">
        Se mide la foto de fondo y el registro de la composición. Tu único trabajo es marcar buena o mala.
      </p>

      <div className="mt-6 grid grid-cols-4 gap-2">
        {piezas.map((p) => (
          <button
            key={p.id}
            onClick={() => setSel(p.id)}
            className={'overflow-hidden rounded border ' + (p.id === sel ? 'border-neutral-900' : 'border-neutral-200')}
          >
            <img src={p.image_url} alt="" className="h-20 w-full object-cover" />
          </button>
        ))}
      </div>

      {!piezas.length && <p className="mt-6 text-xs text-neutral-500">Todavía no hay piezas en el historial.</p>}

      {actual && (
        <section className="mt-8 space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <figure>
              <img src={actual.image_url} alt="" className="w-full rounded border border-neutral-200" />
              <figcaption className="mt-1 text-[10px] text-neutral-500">Banner</figcaption>
            </figure>
            <figure>
              {actual.bg_url ? (
                <img src={actual.bg_url} alt="" className="w-full rounded border border-neutral-200" />
              ) : (
                <div className="flex h-full items-center justify-center rounded border border-dashed border-neutral-300 text-[10px] text-neutral-400">
                  sin foto de fondo registrada
                </div>
              )}
              <figcaption className="mt-1 text-[10px] text-neutral-500">Foto antes del texto</figcaption>
            </figure>
          </div>

          <div className="rounded border border-neutral-200 p-3 font-mono text-[11px] text-neutral-600">
            <div>diseño: {String(registro?.uso?.tipo || '?')} · zona {zona || '?'} · superficie {superficie || '?'}</div>
            <div>
              detalle en esa zona: {energia === null ? 'sin dato' : energia.toFixed(3)}{' '}
              {energia !== null && energia <= UMBRALES.energiaBanda ? '· pasa' : energia !== null ? '· arriesgado' : ''}
            </div>
            <div>
              contraste del texto: {contrasteTxt === null ? 'no medible (texto sobre foto)' : contrasteTxt.toFixed(2) + ':1'}{' '}
              {contrasteTxt !== null && contrasteTxt >= UMBRALES.contraste ? '· pasa' : contrasteTxt !== null ? '· falla' : ''}
            </div>
            <div>titular: {registro?.headline || '—'}</div>
          </div>

          <div className="space-y-2">
            {ETIQUETAS.map((e) => (
              <label key={e.k} className="flex items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(marcas[actual.id]?.[e.k])}
                  onChange={(ev) => guardar(e.k, ev.target.checked)}
                  className="h-4 w-4"
                />
                {e.t}
              </label>
            ))}
          </div>

          <button onClick={copiar} className="rounded bg-neutral-900 px-4 py-2 text-xs text-white">
            Exportar marcas
          </button>
          {exportado && (
            <textarea readOnly value={exportado} className="h-40 w-full rounded border border-neutral-200 p-2 font-mono text-[10px]" />
          )}

          {error && <p className="text-xs text-red-600">{error}</p>}
        </section>
      )}
    </main>
  );
}

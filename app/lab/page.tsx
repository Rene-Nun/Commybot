'use client';

import { useState } from 'react';

// Panel del banco de pruebas. Corre una muestra por petición para no chocar
// con el límite de tiempo de la función: cada pieza llega y se pinta sola.

type Muestra = {
  imagen: string;
  transcrito: string;
  esperado: string;
  similitud: number;
  ok: boolean;
  ms: number;
};

export default function LabPage() {
  const [texto, setTexto] = useState('Tus tenis Pirma al 30% menos');
  const [n, setN] = useState(6);
  const [corriendo, setCorriendo] = useState(false);
  const [muestras, setMuestras] = useState<Muestra[]>([]);
  const [error, setError] = useState<string | null>(null);

  const correr = async () => {
    setCorriendo(true);
    setMuestras([]);
    setError(null);
    const acc: Muestra[] = [];
    for (let i = 0; i < n; i++) {
      try {
        const r = await fetch('/api/lab-texto', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ texto }),
        });
        const d = await r.json();
        if (!r.ok) {
          setError(d.error || 'Error en la muestra ' + (i + 1));
          break;
        }
        acc.push(d);
        setMuestras([...acc]);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Error de red');
        break;
      }
    }
    setCorriendo(false);
  };

  const legibles = muestras.filter((m) => m.ok).length;
  const media = muestras.length
    ? Math.round((muestras.reduce((s, m) => s + m.similitud, 0) / muestras.length) * 100) / 100
    : 0;

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 text-neutral-900">
      <h1 className="text-xl font-semibold">Texto dibujado por el modelo</h1>
      <p className="mt-1 text-xs text-neutral-500">
        Se genera la pieza con el titular dentro de la imagen, y un modelo de visión transcribe lo que de verdad
        quedó escrito. La similitud compara letra por letra contra lo esperado.
      </p>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex-1 text-xs">
          <span className="mb-1 block text-neutral-500">Titular</span>
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="w-full rounded border border-neutral-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="text-xs">
          <span className="mb-1 block text-neutral-500">Muestras</span>
          <input
            type="number"
            min={1}
            max={10}
            value={n}
            onChange={(e) => setN(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
            className="w-24 rounded border border-neutral-300 px-3 py-2 text-sm"
          />
        </label>
        <button
          onClick={correr}
          disabled={corriendo}
          className="rounded bg-neutral-900 px-5 py-2 text-sm text-white disabled:opacity-40"
        >
          {corriendo ? 'Corriendo…' : 'Correr experimento'}
        </button>
      </div>

      {error && <p className="mt-4 text-xs text-red-600">{error}</p>}

      {muestras.length > 0 && (
        <p className="mt-6 text-sm">
          <strong>{legibles}</strong> de {muestras.length} con texto correcto · similitud media{' '}
          <strong>{media}</strong>
        </p>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {muestras.map((m, i) => (
          <figure key={i} className="overflow-hidden rounded border border-neutral-200">
            <img src={m.imagen} alt={'muestra ' + (i + 1)} className="w-full" />
            <figcaption className="space-y-1 p-3 text-[11px]">
              <div className={'font-semibold ' + (m.ok ? 'text-emerald-700' : 'text-red-700')}>
                {m.ok ? 'correcto' : 'falla'} · similitud {m.similitud} · {Math.round(m.ms / 100) / 10}s
              </div>
              <div className="text-neutral-500">esperado: {m.esperado}</div>
              <div className="text-neutral-800">leyó: {m.transcrito || '(nada)'}</div>
            </figcaption>
          </figure>
        ))}
      </div>
    </main>
  );
}
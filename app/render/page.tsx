'use client';

import { useState } from 'react';
import { EJEMPLO } from '@/lib/diseno';

export default function RenderPage() {
  const [spec, setSpec] = useState(JSON.stringify(EJEMPLO, null, 2));
  const [imagen, setImagen] = useState('');
  const [resultado, setResultado] = useState('');
  const [error, setError] = useState('');
  const [corriendo, setCorriendo] = useState(false);

  const renderizar = async () => {
    setCorriendo(true);
    setError('');
    setResultado('');
    let especificacion;
    try {
      especificacion = JSON.parse(spec);
    } catch {
      setError('JSON inválido');
      setCorriendo(false);
      return;
    }
    try {
      const r = await fetch('/api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ especificacion, imagen: imagen || undefined, acento: '#E11D48' }),
      });
      const d = await r.json();
      if (!r.ok) setError(d.error || 'Error');
      else setResultado(d.image);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error de red');
    }
    setCorriendo(false);
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 text-neutral-900">
      <h1 className="text-xl font-semibold">Prueba del renderizador</h1>
      <p className="mt-1 text-xs text-neutral-500">
        Pega una especificación y el canvas la dibuja. El texto sale exacto, sin faltas.
      </p>
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <label className="block text-xs">
            <span className="mb-1 block text-neutral-500">Especificación (JSON)</span>
            <textarea
              value={spec}
              onChange={(e) => setSpec(e.target.value)}
              className="h-96 w-full rounded border border-neutral-300 p-3 font-mono text-xs"
            />
          </label>
          <label className="block text-xs">
            <span className="mb-1 block text-neutral-500">Imagen de fondo (data URL, opcional)</span>
            <textarea
              value={imagen}
              onChange={(e) => setImagen(e.target.value)}
              placeholder="pégalo o déjalo vacío para fondo oscuro"
              className="h-20 w-full rounded border border-neutral-300 p-3 font-mono text-xs"
            />
          </label>
          <button
            onClick={renderizar}
            disabled={corriendo}
            className="rounded bg-neutral-900 px-5 py-2 text-sm text-white disabled:opacity-40"
          >
            {corriendo ? 'Renderizando…' : 'Renderizar'}
          </button>
          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
        <div>
          {resultado ? (
            <img src={resultado} alt="banner" className="w-full rounded border border-neutral-200" />
          ) : (
            <div className="flex aspect-square items-center justify-center rounded border border-dashed border-neutral-300 text-xs text-neutral-400">
              resultado
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

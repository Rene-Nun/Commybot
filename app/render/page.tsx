'use client';

import { useState } from 'react';
import { EJEMPLO } from '@/lib/diseno';

// Banco de pruebas del diseño: el director de arte decide, el canvas dibuja.

export default function RenderPage() {
  const [promocion, setPromocion] = useState('Tenis Pirma al 30% en diciembre');
  const [giro, setGiro] = useState('Tienda de ropa');
  const [spec, setSpec] = useState(JSON.stringify(EJEMPLO, null, 2));
  const [idea, setIdea] = useState('');
  const [imagen, setImagen] = useState('');
  const [resultado, setResultado] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState('');

  const pedirDirector = async () => {
    setError('');
    setIdea('');
    setCargando('director');
    try {
      const r = await fetch('/api/director', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ promocion, giro }),
      });
      const d = await r.json();
      if (!r.ok) {
        setError(d.error || 'Error del director');
      } else {
        setSpec(JSON.stringify(d.especificacion, null, 2));
        setIdea(d.idea || '');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error de red');
    }
    setCargando('');
  };

  const renderizar = async () => {
    setError('');
    setResultado('');
    let especificacion;
    try {
      especificacion = JSON.parse(spec);
    } catch {
      setError('JSON inválido');
      return;
    }
    setCargando('render');
    try {
      const r = await fetch('/api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          especificacion,
          imagen: imagen || undefined,
          acento: '#E11D48',
        }),
      });
      const d = await r.json();
      if (!r.ok) setError(d.error || 'Error al renderizar');
      else setResultado(d.image);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error de red');
    }
    setCargando('');
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 text-neutral-900">
      <h1 className="text-xl font-semibold">Director de arte + canvas</h1>
      <p className="mt-1 text-xs text-neutral-500">
        El modelo decide la especificación. El canvas dibuja el texto exacto.
      </p>

      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="text-xs sm:col-span-2">
          <span className="mb-1 block text-neutral-500">Promoción</span>
          <input
            value={promocion}
            onChange={(e) => setPromocion(e.target.value)}
            className="w-full rounded border border-neutral-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="text-xs">
          <span className="mb-1 block text-neutral-500">Giro</span>
          <input
            value={giro}
            onChange={(e) => setGiro(e.target.value)}
            className="w-full rounded border border-neutral-300 px-3 py-2 text-sm"
          />
        </label>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          onClick={pedirDirector}
          disabled={cargando !== ''}
          className="rounded bg-neutral-900 px-4 py-2 text-sm text-white disabled:opacity-40"
        >
          {cargando === 'director' ? 'Pensando…' : 'Pedir al director'}
        </button>
        <button
          onClick={renderizar}
          disabled={cargando !== ''}
          className="rounded border border-neutral-400 px-4 py-2 text-sm disabled:opacity-40"
        >
          {cargando === 'render' ? 'Renderizando…' : 'Renderizar'}
        </button>
      </div>

      {idea && <p className="mt-3 rounded bg-neutral-100 px-3 py-2 text-xs text-neutral-700">idea: {idea}</p>}
      {error && <p className="mt-3 text-xs text-red-600">{error}</p>}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          <label className="block text-xs">
            <span className="mb-1 block text-neutral-500">Especificación</span>
            <textarea
              value={spec}
              onChange={(e) => setSpec(e.target.value)}
              className="h-80 w-full rounded border border-neutral-300 p-3 font-mono text-xs"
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
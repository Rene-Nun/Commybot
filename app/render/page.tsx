'use client';

import { useState } from 'react';
import { EJEMPLO } from '@/lib/diseno';

// Sube tu foto, escribe la promoción. El sistema mide la foto, escribe el titular,
// decide el diseño y lo dibuja con canvas.

async function leerFoto(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result));
    fr.onerror = () => reject(new Error('No se pudo leer el archivo'));
    fr.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Imagen inválida'));
    el.src = dataUrl;
  });
  const max = 1024;
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * k));
  const h = Math.max(1, Math.round(img.height * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  if (!x) throw new Error('Sin canvas');
  x.drawImage(img, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.86);
}

export default function RenderPage() {
  const [promocion, setPromocion] = useState('Tenis Pirma al 30% en diciembre');
  const [giro, setGiro] = useState('Tienda de ropa');
  const [foto, setFoto] = useState('');
  const [spec, setSpec] = useState(JSON.stringify(EJEMPLO, null, 2));
  const [titular, setTitular] = useState('');
  const [idea, setIdea] = useState('');
  const [resultado, setResultado] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState('');

  const subir = async (file?: File | null) => {
    if (!file) return;
    setError('');
    try {
      setFoto(await leerFoto(file));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo cargar la foto');
    }
  };

  const dibujar = async (especificacion: unknown, luzZona?: number) => {
    const r = await fetch('/api/render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        especificacion,
        imagen: foto || undefined,
        acento: '#E11D48',
        luz_zona: luzZona,
      }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'Error al renderizar');
    setResultado(d.image);
  };

  const generar = async () => {
    setError('');
    setIdea('');
    setResultado('');
    setCargando('generar');
    try {
      const r = await fetch('/api/director', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ promocion, giro, imagen: foto || undefined }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Error del director');
      setSpec(JSON.stringify(d.especificacion, null, 2));
      setTitular(d.titular || '');
      setIdea(d.idea || '');
      await dibujar(d.especificacion, d.luz_zona);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error');
    }
    setCargando('');
  };

  const renderizar = async () => {
    setError('');
    setResultado('');
    setCargando('render');
    try {
      await dibujar(JSON.parse(spec));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'JSON inválido');
    }
    setCargando('');
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 text-neutral-900">
      <h1 className="text-xl font-semibold">Diseño desde tu foto</h1>
      <p className="mt-1 text-xs text-neutral-500">
        Mide la foto, escribe el titular, decide la composición y la dibuja con canvas.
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

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="cursor-pointer rounded border-2 border-dashed border-neutral-300 p-4 text-center text-xs text-neutral-500 hover:border-neutral-500">
          {foto ? 'Cambiar foto' : 'Sube la foto del producto o de la escena'}
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => subir(e.target.files && e.target.files[0])}
          />
        </label>
        {foto ? (
          <img src={foto} alt="foto" className="max-h-40 w-full rounded border border-neutral-200 object-cover" />
        ) : (
          <div className="flex h-40 items-center justify-center rounded border border-dashed border-neutral-200 text-xs text-neutral-400">
            sin foto: el texto caerá en una zona por defecto
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          onClick={generar}
          disabled={cargando !== ''}
          className="rounded bg-neutral-900 px-5 py-2 text-sm text-white disabled:opacity-40"
        >
          {cargando === 'generar' ? 'Diseñando…' : 'Generar diseño'}
        </button>
        <button
          onClick={renderizar}
          disabled={cargando !== ''}
          className="rounded border border-neutral-400 px-4 py-2 text-sm disabled:opacity-40"
        >
          {cargando === 'render' ? 'Dibujando…' : 'Redibujar tal cual'}
        </button>
      </div>

      {titular && <p className="mt-4 text-sm"><span className="text-neutral-500">titular: </span>{titular}</p>}
      {idea && <p className="mt-1 text-xs text-neutral-600">idea: {idea}</p>}
      {error && <p className="mt-3 text-xs text-red-600">{error}</p>}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <label className="block text-xs">
          <span className="mb-1 block text-neutral-500">Especificación (editable)</span>
          <textarea
            value={spec}
            onChange={(e) => setSpec(e.target.value)}
            className="h-96 w-full rounded border border-neutral-300 p-3 font-mono text-xs"
          />
        </label>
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
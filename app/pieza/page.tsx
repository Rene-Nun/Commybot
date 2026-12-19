'use client';

import { useState } from 'react';
import type { CSSProperties } from 'react';

const campo: CSSProperties = {
  width: '100%',
  padding: 10,
  border: '1px solid #ccc',
  borderRadius: 8,
  fontSize: 15,
  boxSizing: 'border-box',
  fontFamily: 'inherit',
};

export default function Page() {
  const [contexto, setContexto] = useState('');
  const [giro, setGiro] = useState('');
  const [tono, setTono] = useState('');
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState('');
  const [cargando, setCargando] = useState(false);

  async function escribir() {
    setErr('');
    setRes(null);
    if (!contexto.trim()) { setErr('Escribe la promoción'); return; }
    setCargando(true);
    try {
      const r = await fetch('/api/pieza', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contexto, giro, tono }),
      });
      const txt = await r.text();
      let j: any;
      try { j = JSON.parse(txt); } catch { throw new Error('El servidor respondió ' + r.status); }
      if (!r.ok) throw new Error(j.error || 'Error ' + r.status);
      setRes(j);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Error');
    }
    setCargando(false);
  }

  return (
    <div style={{ maxWidth: 720, margin: '0 auto', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 20, marginBottom: 4 }}>Prueba de la conexión</h1>
      <p style={{ fontSize: 13, color: '#666', marginTop: 0 }}>
        El código elige layout, la IA redacta un texto por zona. Todavía no genera foto.
      </p>

      <label style={{ fontSize: 13, fontWeight: 600 }}>Promoción (lo que quiere anunciar el negocio)</label>
      <textarea style={{ ...campo, marginBottom: 10, minHeight: 90 }} value={contexto}
        onChange={(e) => setContexto(e.target.value)}
        placeholder="Ej. Pavo en su jugo 120 g para la cena de Navidad, 3 piezas por $150" />

      <label style={{ fontSize: 13, fontWeight: 600 }}>Giro</label>
      <input style={{ ...campo, marginBottom: 10 }} value={giro}
        onChange={(e) => setGiro(e.target.value)} placeholder="comida" />

      <label style={{ fontSize: 13, fontWeight: 600 }}>Tono de marca</label>
      <input style={{ ...campo, marginBottom: 10 }} value={tono}
        onChange={(e) => setTono(e.target.value)} placeholder="cercano y confiable" />

      <button onClick={escribir} disabled={cargando}
        style={{ padding: '12px 18px', borderRadius: 10, border: 0, background: '#111', color: '#fff', fontSize: 15, fontWeight: 600 }}>
        {cargando ? 'Escribiendo…' : 'Escribir'}
      </button>

      {err ? <p style={{ color: '#c00', marginTop: 12 }}>{err}</p> : null}

      {res ? (
        <div style={{ marginTop: 16 }}>
          <p style={{ fontSize: 15 }}>
            <b>Layout elegido:</b> {res.nombre} ({res.layout})<br />
            <b>Motivo:</b> {res.motivo}<br />
            <span style={{ fontSize: 12, color: '#666' }}>Válidos: {res.validos.join(', ')}</span>
          </p>
          {Object.keys(res.textos || {}).map((z) => (
            <div key={z} style={{ background: '#f5f5f5', padding: 10, borderRadius: 8, marginBottom: 8 }}>
              <div style={{ fontSize: 11, color: '#666', textTransform: 'uppercase' }}>{z}</div>
              <div style={{ fontSize: 16 }}>{res.textos[z]}</div>
            </div>
          ))}
          {res.fallos && res.fallos.length ? (
            <p style={{ color: '#c00', fontSize: 13 }}>Fallos: {res.fallos.join(' · ')}</p>
          ) : (
            <p style={{ color: '#0a7', fontSize: 13 }}>Sin fallos de contrato</p>
          )}
          <p style={{ fontSize: 13 }}>
            Prueba estos textos en el banco: <a href={'/layout/' + res.layout}>/layout/{res.layout}</a>
          </p>
        </div>
      ) : null}
    </div>
  );
}

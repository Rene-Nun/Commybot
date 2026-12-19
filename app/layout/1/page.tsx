'use client';

import { useState } from 'react';
import type { CSSProperties } from 'react';

function leer(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('No se pudo leer el archivo'));
    r.readAsDataURL(file);
  });
}

const campo: CSSProperties = {
  width: '100%',
  padding: 10,
  border: '1px solid #ccc',
  borderRadius: 8,
  fontSize: 15,
  boxSizing: 'border-box',
};

export default function Page() {
  const [foto, setFoto] = useState('');
  const [logo, setLogo] = useState('');
  const [inicial, setInicial] = useState('Lo que vi…');
  const [remate, setRemate] = useState('Lo que tomé');
  const [descripcion, setDescripcion] = useState('Enchiladas Suizas 3 pzas.');
  const [out, setOut] = useState('');
  const [rep, setRep] = useState<any>(null);
  const [err, setErr] = useState('');
  const [cargando, setCargando] = useState(false);

  async function componer() {
    setErr('');
    if (!foto) { setErr('Elige primero la foto'); return; }
    setCargando(true);
    try {
      const res = await fetch('/api/layout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          layout: 'expectativa',
          foto,
          logo: logo || undefined,
          textos: { frase_inicial: inicial, remate, descripcion },
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || 'Error');
      setOut(j.image);
      setRep(j.reporte);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Error');
    }
    setCargando(false);
  }

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 20, marginBottom: 4 }}>Layout 1 · Expectativa y realidad</h1>
      <p style={{ fontSize: 13, color: '#666', marginTop: 0 }}>Banco de pruebas del ejecutor. Foto y logo no se guardan.</p>

      <label style={{ fontSize: 13, fontWeight: 600 }}>Foto (escena sin texto)</label>
      <input style={{ ...campo, marginBottom: 10 }} type="file" accept="image/*"
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) setFoto(await leer(f)); }} />

      <label style={{ fontSize: 13, fontWeight: 600 }}>Logo (opcional, PNG)</label>
      <input style={{ ...campo, marginBottom: 10 }} type="file" accept="image/*"
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) setLogo(await leer(f)); else setLogo(''); }} />

      <label style={{ fontSize: 13, fontWeight: 600 }}>Frase inicial</label>
      <input style={{ ...campo, marginBottom: 10 }} value={inicial} onChange={(e) => setInicial(e.target.value)} />

      <label style={{ fontSize: 13, fontWeight: 600 }}>Remate</label>
      <input style={{ ...campo, marginBottom: 10 }} value={remate} onChange={(e) => setRemate(e.target.value)} />

      <label style={{ fontSize: 13, fontWeight: 600 }}>Descripción del producto</label>
      <input style={{ ...campo, marginBottom: 10 }} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />

      <button onClick={componer} disabled={cargando}
        style={{ padding: '12px 18px', borderRadius: 10, border: 0, background: '#111', color: '#fff', fontSize: 15, fontWeight: 600 }}>
        {cargando ? 'Componiendo…' : 'Componer'}
      </button>

      {err ? <p style={{ color: '#c00', marginTop: 12 }}>{err}</p> : null}

      {out ? (
        <div style={{ marginTop: 16 }}>
          <img src={out} alt="pieza" style={{ width: '100%', height: 'auto', borderRadius: 6 }} />
          {rep ? (
            <pre style={{ background: '#f5f5f5', padding: 12, borderRadius: 8, overflow: 'auto', fontSize: 12 }}>
              {JSON.stringify(rep, null, 2)}
            </pre>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

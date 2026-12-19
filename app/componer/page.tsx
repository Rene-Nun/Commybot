'use client';

import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';

function leer(file: File, maxLado: number, tipo: string, calidad: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, maxLado / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * k));
        const h = Math.max(1, Math.round(img.height * k));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (!ctx) { resolve(String(r.result)); return; }
        ctx.drawImage(img, 0, 0, w, h);
        try { resolve(c.toDataURL(tipo, calidad)); } catch { resolve(String(r.result)); }
      };
      img.onerror = () => reject(new Error('No se pudo leer la imagen'));
      img.src = String(r.result);
    };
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
  const [layouts, setLayouts] = useState<{ id: string; nombre: string }[]>([]);
  const [contexto, setContexto] = useState('');
  const [giro, setGiro] = useState('');
  const [tono, setTono] = useState('');
  const [paleta, setPaleta] = useState('');
  const [layoutSel, setLayoutSel] = useState('');
  const [verEscena, setVerEscena] = useState(false);
  const [foto, setFoto] = useState('');
  const [logo, setLogo] = useState('');
  const [cargando, setCargando] = useState(false);
  const [res, setRes] = useState<any>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    fetch('/api/layout')
      .then((r) => r.json())
      .then((j) => setLayouts((j.layouts || []).map((l: any) => ({ id: l.id, nombre: l.nombre }))))
      .catch(() => {});
  }, []);

  async function componer() {
    setErr('');
    setRes(null);
    if (!contexto.trim()) { setErr('Escribe la promoción'); return; }
    if (!foto) { setErr('Elige la foto del producto'); return; }
    setCargando(true);
    try {
      const r = await fetch('/api/componer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contexto,
          giro: giro || undefined,
          tono: tono || undefined,
          paleta: paleta.trim() || undefined,
          layout: layoutSel || undefined,
          foto,
          logo: logo || undefined,
          ver_escena: verEscena || undefined,
        }),
      });
      const cuerpo = await r.text();
      let j: any;
      try { j = JSON.parse(cuerpo); } catch {
        throw new Error('El servidor respondió ' + r.status + ' (envío demasiado grande o servicio caído)');
      }
      if (!r.ok) {
        setRes(j);
        throw new Error(j.error || 'Error ' + r.status);
      }
      setRes(j);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Error');
    }
    setCargando(false);
  }

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 20, marginBottom: 4 }}>Componer pieza</h1>
      <p style={{ fontSize: 13, color: '#666', marginTop: 0 }}>
        Promoción + foto del producto → layout, textos, escena, composición. Nada se guarda.
      </p>

      <label style={{ fontSize: 13, fontWeight: 600 }}>Promoción</label>
      <textarea style={{ ...campo, marginBottom: 10, minHeight: 70 }} value={contexto}
        onChange={(e) => setContexto(e.target.value)}
        placeholder="Ej. Esta Navidad, cena navideña para 4 personas por $999; vigencia del 1 al 24 de diciembre." />

      <label style={{ fontSize: 13, fontWeight: 600 }}>Giro</label>
      <input style={{ ...campo, marginBottom: 10 }} value={giro}
        onChange={(e) => setGiro(e.target.value)} placeholder="Ej. Restaurante" />

      <label style={{ fontSize: 13, fontWeight: 600 }}>Tono</label>
      <input style={{ ...campo, marginBottom: 10 }} value={tono}
        onChange={(e) => setTono(e.target.value)} placeholder="Ej. cercano y familiar" />

      <label style={{ fontSize: 13, fontWeight: 600 }}>Colores de la marca (hex separados por coma; vacío = blanco y negro)</label>
      <input style={{ ...campo, marginBottom: 10 }} value={paleta}
        onChange={(e) => setPaleta(e.target.value)} placeholder="#E8B33A, #FFF8E7, #2B1B12" />

      <label style={{ fontSize: 13, fontWeight: 600 }}>Layout</label>
      <select style={{ ...campo, marginBottom: 10 }} value={layoutSel} onChange={(e) => setLayoutSel(e.target.value)}>
        <option value="">Automático (lo elige la pieza)</option>
        {layouts.map((l) => (
          <option key={l.id} value={l.id}>{l.nombre}</option>
        ))}
      </select>

      <label style={{ fontSize: 13, fontWeight: 600 }}>Foto del producto</label>
      <input style={{ ...campo, marginBottom: 10 }} type="file" accept="image/*"
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) setFoto(await leer(f, 1200, 'image/jpeg', 0.88)); else setFoto(''); }} />

      <label style={{ fontSize: 13, fontWeight: 600 }}>Logo (opcional, PNG)</label>
      <input style={{ ...campo, marginBottom: 10 }} type="file" accept="image/*"
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) setLogo(await leer(f, 600, 'image/png', 1)); else setLogo(''); }} />

      <label style={{ fontSize: 13, display: 'block', marginBottom: 10 }}>
        <input type="checkbox" checked={verEscena} onChange={(e) => setVerEscena(e.target.checked)} /> Devolver también la escena sin textos
      </label>

      <button onClick={componer} disabled={cargando}
        style={{ padding: '12px 18px', borderRadius: 10, border: 0, background: '#111', color: '#fff', fontSize: 15, fontWeight: 600 }}>
        {cargando ? 'Componiendo…' : 'Componer pieza'}
      </button>

      {err ? <p style={{ color: '#c00', marginTop: 12 }}>{err}</p> : null}

      {res && res.image ? (
        <div style={{ marginTop: 16 }}>
          <p style={{ fontSize: 13 }}>
            Layout: <b>{res.pieza?.layout}</b> · Ruta: <b>{res.ruta}</b> · Recreación: {res.intentos_recreacion} intento(s) ·
            Foto: {res.analisis?.angulo} / {res.analisis?.calidad} / completo: {String(res.analisis?.completo)} ·
            Total: {Math.round((res.tiempos?.total_ms || 0) / 100) / 10} s · ~USD {res.costo?.usd}
          </p>
          <img src={res.image} alt="pieza" style={{ width: '100%', height: 'auto', borderRadius: 6 }} />
          {res.escena ? (
            <>
              <p style={{ fontSize: 13, fontWeight: 600 }}>Escena sin textos</p>
              <img src={res.escena} alt="escena" style={{ width: '100%', height: 'auto', borderRadius: 6 }} />
            </>
          ) : null}
          <pre style={{ background: '#f5f5f5', padding: 12, borderRadius: 8, overflow: 'auto', fontSize: 12 }}>
            {JSON.stringify({ pieza: res.pieza, analisis: res.analisis, ruta: res.ruta, intentos_recreacion: res.intentos_recreacion, verificacion: res.verificacion, tiempos: res.tiempos, costo: res.costo, reporte: res.reporte }, null, 2)}
          </pre>
        </div>
      ) : null}
    </div>
  );
}

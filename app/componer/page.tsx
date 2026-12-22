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

function limpiar(j: any) {
  if (!j) return j;
  const c = { ...j };
  delete c.foto_mejorada;
  delete c.foto_original;
  delete c.foto_referencia;
  delete c.foto_contorno;
  delete c.image;
  delete c.escena_vacia;
  delete c.candidata;
  delete c.mapa_overlay;
  if (typeof c.escena === 'string' && c.escena.startsWith('data:')) delete c.escena;
  return c;
}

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
  const [etapa, setEtapa] = useState('');
  const [res, setRes] = useState<any>(null);
  const [fases, setFases] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const [copiado, setCopiado] = useState(false);
  const [candidata, setCandidata] = useState('');

  useEffect(() => {
    fetch('/api/layout')
      .then((r) => r.json())
      .then((j) => setLayouts((j.layouts || []).map((l: any) => ({ id: l.id, nombre: l.nombre }))))
      .catch(() => {});
  }, []);

  async function post(body: any) {
    const r = await fetch('/api/componer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const txt = await r.text();
    let j: any;
    try { j = JSON.parse(txt); } catch {
      throw new Error('El servidor respondió ' + r.status + ' (se cortó la espera o el envío es demasiado grande)');
    }
    if (!r.ok) {
      const e: any = new Error(j.error || 'Error ' + r.status);
      e.payload = j;
      throw e;
    }
    return j;
  }

  async function componer() {
    setErr('');
    setRes(null);
    setFases([]);
    setCandidata('');
    if (!contexto.trim()) { setErr('Escribe la promoción'); return; }
    if (!foto) { setErr('Elige la foto del producto'); return; }
    setCargando(true);
    const acum: any[] = [];
    try {
      setEtapa('Leyendo la foto, eligiendo layout y escribiendo textos…');
      const A = await post({ fase: 'preparar', contexto, giro: giro || undefined, tono: tono || undefined, paleta: paleta.trim() || undefined, layout: layoutSel || undefined, foto });
      acum.push(limpiar(A));
      setFases(acum.slice());
      const comun = { pieza: A.pieza, analisis: A.analisis, foto_mejorada: A.foto_mejorada, foto_original: A.foto_original, foto_referencia: A.foto_referencia, foto_contorno: A.foto_contorno, caja_mejorada: A.caja_mejorada, contorno_ok: A.contorno?.ok === true, escena: A.escena, escena_fondo: A.escena_fondo, paleta: paleta.trim() || undefined, logo: logo || undefined, ver_escena: verEscena || undefined };

      setEtapa('Generando la escena y la recreación del producto…');
      const B = await post({ fase: 'generar', compatible: A.compatible, ...comun });
      acum.push(limpiar(B));
      setFases(acum.slice());
      if (B.candidata) setCandidata(B.candidata);

      if (B.fase === 'final') {
        setCandidata('');
        setRes(B);
      } else if (B.fase === 'reintento') {
        setEtapa('La recreación no pasó la verificación de fidelidad; hago un último intento…');
        const C = await post({ fase: 'recrear', faltas: (B.verificacion && B.verificacion.faltas) || [], escena_vacia: B.escena_vacia || undefined, intentos_previos: B.intentos ?? 1, ...comun });
        acum.push(limpiar(C));
        setFases(acum.slice());
        if (C.candidata) setCandidata(C.candidata);
        if (C.fase === 'final') {
          setCandidata('');
          setRes(C);
        } else if (C.fase === 'fidelidad_fallida') {
          setEtapa('La recreación no pasó la verificación en dos intentos; compongo tu foto original mejorada con los textos del layout…');
          const D = await post({ fase: 'respaldo', verificacion: C.verificacion, intentos_previos: C.intentos ?? 1, ...comun });
          acum.push(limpiar(D));
          setFases(acum.slice());
          setCandidata('');
          setRes(D);
        } else {
          setRes(C);
        }
      } else {
        setRes(B);
      }
    } catch (e: any) {
      setErr(e instanceof Error ? e.message : 'Error');
      if (e && e.payload) {
        acum.push(limpiar(e.payload));
        setFases(acum.slice());
        setRes(e.payload);
      }
    }
    setEtapa('');
    setCargando(false);
  }

  const totalMs = fases.reduce((s, f) => s + Number((f && f.tiempos && f.tiempos.total_ms) || 0), 0);
  const totalUsd = fases.reduce((s, f) => s + Number((f && f.costo && f.costo.usd) || 0), 0);
  const jsonTexto = JSON.stringify({ fases, final: res ? limpiar(res) : null }, null, 2);
  async function copiarJson() {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(jsonTexto);
      } else {
        const ta = document.createElement('textarea');
        ta.value = jsonTexto;
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 1800);
    } catch {
      setCopiado(false);
    }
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

      {etapa ? <p style={{ fontSize: 14, color: '#555', marginTop: 12 }}>{etapa}</p> : null}
      {err ? <p style={{ color: '#c00', marginTop: 12 }}>{err}</p> : null}

      {candidata ? (
        <div style={{ marginTop: 16 }}>
          <p style={{ fontSize: 13, fontWeight: 600 }}>Recreación del intento 1 (no pasó fidelidad; se reintenta)</p>
          <img src={candidata} alt="recreación del intento 1" style={{ width: '100%', height: 'auto', borderRadius: 6 }} />
        </div>
      ) : null}

      {res && res.image ? (
        <div style={{ marginTop: 16 }}>
          <p style={{ fontSize: 13 }}>
            Layout: <b>{res.pieza?.layout}</b> · Ruta: <b>{res.ruta}</b>{res.respaldo ? ' (respaldo)' : ''} · Recreación: {res.intentos_recreacion} intento(s) ·
            Acomodo: <b>{res.acomodo?.id || '—'}</b>{res.acomodo?.seguridad ? ' (seguridad)' : ''} ·
            Foto: {res.analisis?.angulo} / {res.analisis?.calidad} / completo: {String(res.analisis?.completo)} ·
            Total: {Math.round(totalMs / 100) / 10} s · ~USD {Math.round(totalUsd * 10000) / 10000}
          </p>
          {res.aviso ? <p style={{ fontSize: 13, color: '#8a5a00' }}>{res.aviso}</p> : null}
          <img src={res.image} alt="pieza" style={{ width: '100%', height: 'auto', borderRadius: 6 }} />
          {res.mapa_overlay ? (
            <>
              <p style={{ fontSize: 13, fontWeight: 600 }}>Mapa de zonas y caja aproximada (overlay de prueba)</p>
              <img src={res.mapa_overlay} alt="mapa de zonas y caja" style={{ width: '100%', height: 'auto', borderRadius: 6 }} />
            </>
          ) : null}
          {res.escena ? (
            <>
              <p style={{ fontSize: 13, fontWeight: 600 }}>Escena sin textos</p>
              <img src={res.escena} alt="escena" style={{ width: '100%', height: 'auto', borderRadius: 6 }} />
            </>
          ) : null}
        </div>
      ) : null}

      {fases.length ? (
        <div style={{ marginTop: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: '#ececec', padding: '6px 10px', borderRadius: '8px 8px 0 0' }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>JSON</span>
            <button onClick={copiarJson} style={{ padding: '5px 12px', borderRadius: 8, border: '1px solid #bbb', background: copiado ? '#111' : '#fff', color: copiado ? '#fff' : '#111', fontSize: 13, fontWeight: 600 }}>
              {copiado ? 'Copiado' : 'Copiar JSON'}
            </button>
          </div>
          <pre style={{ background: '#f5f5f5', padding: 12, borderRadius: '0 0 8px 8px', overflow: 'auto', fontSize: 12, margin: 0 }}>
            {jsonTexto}
          </pre>
        </div>
      ) : null}
    </div>
  );
}

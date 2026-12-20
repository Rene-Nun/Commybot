'use client';

import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { CASOS, RUBRICA, CAUSAS } from '@/lib/eval-casos';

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
  padding: 8,
  border: '1px solid #ccc',
  borderRadius: 8,
  fontSize: 14,
  boxSizing: 'border-box',
};

const boton: CSSProperties = {
  padding: '6px 12px',
  borderRadius: 8,
  border: 0,
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
};

type Marca = { pasa: boolean | null; causa: string; nota: string };

type Corrida = {
  id: string;
  caso: string;
  fecha: string;
  ruta: string | null;
  motivo_clasificacion: string | null;
  compatible: boolean | null;
  fallos: string[];
  contraste_textos: { id: string; contraste: number; color: string; velo: boolean }[];
  logo: any;
  tiempos: Record<string, number>;
  costo_usd: number | null;
  marcas: Record<string, Marca>;
};

function limpiar(j: any) {
  if (!j) return j;
  const c = { ...j };
  delete c.foto_mejorada;
  delete c.foto_referencia;
  delete c.foto_contorno;
  delete c.image;
  delete c.escena_vacia;
  if (typeof c.escena === 'string' && c.escena.startsWith('data:')) delete c.escena;
  return c;
}

export default function EvalPage() {
  const [sel, setSel] = useState(CASOS[0].id);
  const caso = useMemo(() => CASOS.find((c) => c.id === sel) || CASOS[0], [sel]);
  const [foto, setFoto] = useState('');
  const [logo, setLogo] = useState('');
  const [corriendo, setCorriendo] = useState(false);
  const [etapa, setEtapa] = useState('');
  const [err, setErr] = useState('');
  const [res, setRes] = useState<any>(null);
  const [fases, setFases] = useState<any[]>([]);
  const [marcas, setMarcas] = useState<Record<string, Marca>>({});
  const [corridas, setCorridas] = useState<Corrida[]>([]);
  const [exportado, setExportado] = useState('');

  useEffect(() => {
    try {
      const g = window.localStorage.getItem('eval:v2');
      if (g) setCorridas(JSON.parse(g));
    } catch { /* sin corridas previas */ }
  }, []);

  useEffect(() => {
    setFoto('');
    setLogo('');
    setRes(null);
    setFases([]);
    setMarcas({});
    setErr('');
    setExportado('');
  }, [sel]);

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

  async function correr() {
    setErr('');
    setRes(null);
    setFases([]);
    setMarcas({});
    if (!foto) { setErr('Sube la foto del caso'); return; }
    if (caso.logo !== 'ninguno' && !logo) { setErr('Este caso pide logo (' + caso.logo + ')'); return; }
    setCorriendo(true);
    const acum: any[] = [];
    try {
      setEtapa('Preparando: layout, textos, análisis de la foto, recorte y contorno…');
      const A = await post({
        fase: 'preparar',
        contexto: caso.contexto,
        giro: caso.giro,
        tono: caso.tono,
        paleta: caso.paleta.trim() || undefined,
        layout: caso.layout || undefined,
        foto,
      });
      acum.push(limpiar(A));
      setFases(acum.slice());
      const comun = {
        pieza: A.pieza,
        analisis: A.analisis,
        foto_mejorada: A.foto_mejorada,
        foto_referencia: A.foto_referencia,
        foto_contorno: A.foto_contorno,
        caja_mejorada: A.caja_mejorada,
        contorno_ok: A.contorno?.ok === true,
        escena: A.escena, escena_fondo: A.escena_fondo,
        paleta: caso.paleta.trim() || undefined,
        logo: logo || undefined,
      };

      setEtapa('Generando la escena y validándola contra el contrato del layout…');
      const B = await post({ fase: 'generar', compatible: A.compatible, ...comun });
      acum.push(limpiar(B));
      setFases(acum.slice());

      let final: any = B;
      if (B.fase === 'reintento') {
        setEtapa('Recreando el producto y verificando su fidelidad…');
        const C = await post({ fase: 'recrear', faltas: (B.verificacion && B.verificacion.faltas) || [], motivo_escena: (B.validacion_escena && (B.validacion_escena.motivo_prompt || B.validacion_escena.motivo)) || undefined, escena_vacia: B.escena_vacia || undefined, aviso_escena: B.aviso_escena || undefined, intentos_previos: B.intentos ?? 1, ...comun });
        acum.push(limpiar(C));
        setFases(acum.slice());
        final = C;
        if (C.fase === 'fidelidad_fallida') {
          setEtapa('La recreación no pasó la verificación; compongo la foto original sobre una escena nueva…');
          const D = await post({ fase: 'respaldo', verificacion: C.verificacion, intentos_previos: C.intentos ?? 1, ...comun });
          acum.push(limpiar(D));
          setFases(acum.slice());
          final = D;
        }
      }
      setRes({ preparar: A, final, fases: acum });
      if (final && final.image) setExportado('');
    } catch (e: any) {
      setErr(e instanceof Error ? e.message : 'Error');
      if (e && e.payload) {
        acum.push(limpiar(e.payload));
        setFases(acum.slice());
        setRes({ preparar: null, final: e.payload, fases: acum });
      }
    }
    setEtapa('');
    setCorriendo(false);
  }

  function setMarca(k: string, m: Marca) {
    setMarcas((prev) => ({ ...prev, [k]: m }));
  }

  const completo = RUBRICA.every((r) => marcas[r.k] && marcas[r.k].pasa !== null);

  function guardarCorrida() {
    if (!res || !res.final) return;
    const f = res.final;
    const rep = f.reporte || {};
    const corrida: Corrida = {
      id: Date.now().toString(36),
      caso: caso.id,
      fecha: new Date().toISOString(),
      ruta: f.ruta || null,
      motivo_clasificacion: (res.preparar && res.preparar.motivo_clasificacion) || null,
      compatible: res.preparar ? !!res.preparar.compatible : null,
      fallos: Array.isArray(rep.fallos) ? rep.fallos : [],
      contraste_textos: Array.isArray(rep.textos) ? rep.textos.map((t: any) => ({ id: t.id, contraste: t.contraste, color: t.color, velo: !!t.velo })) : [],
      logo: rep.logo || null,
      tiempos: f.tiempos || {},
      costo_usd: f.costo && typeof f.costo.usd === 'number' ? f.costo.usd : null,
      marcas,
    };
    const next = [...corridas, corrida];
    setCorridas(next);
    try { window.localStorage.setItem('eval:v2', JSON.stringify(next)); } catch { /* sin espacio */ }
  }

  const fallosPorCausa = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of corridas) {
      for (const k of Object.keys(c.marcas || {})) {
        const marca = c.marcas[k];
        if (marca && marca.pasa === false) {
          const causa = marca.causa || 'sin_causa';
          m[causa] = (m[causa] || 0) + 1;
        }
      }
    }
    return m;
  }, [corridas]);

  const final = res && res.final ? res.final : null;
  const preparar = res && res.preparar ? res.preparar : null;
  const rep = final && final.reporte ? final.reporte : null;

  return (
    <main style={{ maxWidth: 900, margin: '0 auto', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 20, marginBottom: 4 }}>Evaluación de piezas</h1>
      <p style={{ fontSize: 13, color: '#555', marginTop: 0 }}>
        Set inicial de casos con fotos de celular buenas y malas, otros ángulos, logos cuadrados y horizontales y giros distintos a comida.
        Cada corrida se mide con la rúbrica y cada fallo se registra con su causa (escena, integración, contraste, clasificación).
      </p>

      <label style={{ fontSize: 13, fontWeight: 600 }}>Caso</label>
      <select style={{ ...campo, marginBottom: 10 }} value={sel} onChange={(e) => setSel(e.target.value)}>
        {CASOS.map((c) => (
          <option key={c.id} value={c.id}>{c.nombre}</option>
        ))}
      </select>

      <div style={{ border: '1px solid #e5e5e5', borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 10 }}>
        <div><b>Giro:</b> {caso.giro} · <b>Tono:</b> {caso.tono}</div>
        <div><b>Promoción:</b> {caso.contexto}</div>
        <div><b>Paleta:</b> {caso.paleta || '(vacía: blanco y negro)'} · <b>Layout:</b> {caso.layout || 'automático'}</div>
        <div><b>Foto que debes subir:</b> {caso.foto}</div>
        <div><b>Logo:</b> {caso.logo === 'ninguno' ? 'no lleva' : caso.logo}</div>
        <div><b>Qué se espera:</b> {caso.espera}</div>
        <div><b>Qué mide:</b> {caso.mide}</div>
      </div>

      <label style={{ fontSize: 13, fontWeight: 600 }}>Foto del caso</label>
      <input style={{ ...campo, marginBottom: 10 }} type="file" accept="image/*"
        onChange={async (e) => { const f = e.target.files && e.target.files[0]; if (f) setFoto(await leer(f, 1200, 'image/jpeg', 0.88)); else setFoto(''); }} />

      <label style={{ fontSize: 13, fontWeight: 600 }}>Logo (si el caso lo pide)</label>
      <input style={{ ...campo, marginBottom: 10 }} type="file" accept="image/*"
        onChange={async (e) => { const f = e.target.files && e.target.files[0]; if (f) setLogo(await leer(f, 600, 'image/png', 1)); else setLogo(''); }} />

      <button onClick={correr} disabled={corriendo}
        style={{ ...boton, padding: '12px 18px', fontSize: 15, background: '#111', color: '#fff' }}>
        {corriendo ? 'Corriendo…' : 'Correr caso'}
      </button>

      {etapa ? <p style={{ fontSize: 14, color: '#555', marginTop: 12 }}>{etapa}</p> : null}
      {err ? <p style={{ color: '#c00', marginTop: 12 }}>{err}</p> : null}

      {res ? (
        <section style={{ marginTop: 16 }}>
          <div style={{ fontSize: 13 }}>
            {preparar ? (
              <div>
                <b>Clasificación:</b> {preparar.compatible ? 'compatible' : 'incompatible'} · motivo: <b>{preparar.motivo_clasificacion || '—'}</b>
                {' · '}esperado: {caso.espera}
              </div>
            ) : null}
            {final ? (
              <div>
                <b>Fase:</b> {final.fase || '—'} · <b>Ruta:</b> {final.ruta || '—'} ·{' '}
                <b>Costo:</b> {final.costo && typeof final.costo.usd === 'number' ? 'USD ' + final.costo.usd : '—'} ·{' '}
                <b>Tiempo:</b> {final.tiempos && final.tiempos.total_ms ? Math.round(final.tiempos.total_ms / 100) / 10 + ' s' : '—'}
              </div>
            ) : null}
          </div>

          {rep ? (
            <div style={{ border: '1px solid #e5e5e5', borderRadius: 8, padding: 10, fontSize: 12, marginTop: 8, fontFamily: 'monospace' }}>
              <div>reporte.ok: {String(rep.ok)} · fallos: {(rep.fallos || []).join(' | ') || 'ninguno'}</div>
              {(rep.textos || []).map((t: any) => (
                <div key={t.id}>{t.id}: contraste {t.contraste} ({t.color}) {t.velo ? '· velo' : ''}</div>
              ))}
              {rep.logo && rep.logo.presente ? (
                <div>logo: contraste {rep.logo.contraste} · versión {rep.logo.version} {rep.logo.velo ? '· velo' : ''}</div>
              ) : null}
              {preparar && preparar.contorno ? (
                <div>contorno: {preparar.contorno.ok ? 'ok (' + preparar.contorno.cobertura + ')' : 'no aplicado (' + (preparar.contorno.motivo || '—') + ')'}</div>
              ) : null}
            </div>
          ) : null}

          {final && final.image ? (
            <img src={final.image} alt="pieza" style={{ width: '100%', height: 'auto', borderRadius: 6, marginTop: 8 }} />
          ) : null}

          {final && final.fase === 'final' ? (
            <>
              <h2 style={{ fontSize: 16, marginTop: 16, marginBottom: 4 }}>Rúbrica</h2>
              {RUBRICA.map((r) => {
                const m = marcas[r.k] || { pasa: null, causa: '', nota: '' };
                return (
                  <div key={r.k} style={{ border: '1px solid #e5e5e5', borderRadius: 8, padding: 10, marginBottom: 8 }}>
                    <div style={{ fontSize: 14 }}>{r.t}</div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                      <button onClick={() => setMarca(r.k, { ...m, pasa: true })} style={{ ...boton, background: m.pasa === true ? '#1a7f37' : '#eee', color: m.pasa === true ? '#fff' : '#111' }}>Pasa</button>
                      <button onClick={() => setMarca(r.k, { ...m, pasa: false })} style={{ ...boton, background: m.pasa === false ? '#c00' : '#eee', color: m.pasa === false ? '#fff' : '#111' }}>Falla</button>
                    </div>
                    {m.pasa === false ? (
                      <div style={{ marginTop: 6 }}>
                        <select value={m.causa} onChange={(e) => setMarca(r.k, { ...m, causa: e.target.value })} style={{ ...campo }}>
                          <option value="">Causa del fallo…</option>
                          {CAUSAS.map((c) => (
                            <option key={c.k} value={c.k}>{c.t}</option>
                          ))}
                        </select>
                        <input value={m.nota} onChange={(e) => setMarca(r.k, { ...m, nota: e.target.value })}
                          placeholder="Nota corta (opcional)" style={{ ...campo, marginTop: 6 }} />
                      </div>
                    ) : null}
                  </div>
                );
              })}
              <button onClick={guardarCorrida} disabled={!completo}
                style={{ ...boton, padding: '10px 16px', background: completo ? '#111' : '#bbb', color: '#fff' }}>
                Guardar corrida
              </button>
              {!completo ? <span style={{ fontSize: 12, color: '#777', marginLeft: 8 }}>Marca toda la rúbrica para guardar</span> : null}
            </>
          ) : null}

          {res.fases && res.fases.length ? (
            <pre style={{ background: '#f5f5f5', padding: 12, borderRadius: 8, overflow: 'auto', fontSize: 11, marginTop: 12 }}>
              {JSON.stringify({ fases: res.fases }, null, 2)}
            </pre>
          ) : null}
        </section>
      ) : null}

      <h2 style={{ fontSize: 16, marginTop: 24, marginBottom: 4 }}>Corridas guardadas</h2>
      <p style={{ fontSize: 12, color: '#666', marginTop: 0 }}>
        Fallos por causa: {CAUSAS.map((c) => c.t + ' ' + (fallosPorCausa[c.k] || 0)).join(' · ')}
      </p>
      {corridas.length ? (
        <>
          <pre style={{ background: '#f5f5f5', padding: 12, borderRadius: 8, overflow: 'auto', fontSize: 11, maxHeight: 260 }}>
            {JSON.stringify(corridas, null, 2)}
          </pre>
          <button onClick={() => setExportado(JSON.stringify(corridas, null, 2))} style={{ ...boton, background: '#111', color: '#fff' }}>
            Exportar JSON
          </button>{' '}
          <button onClick={() => { setCorridas([]); try { window.localStorage.removeItem('eval:v2'); } catch { /* nada */ } }} style={{ ...boton, background: '#eee', color: '#111' }}>
            Borrar corridas
          </button>
          {exportado ? (
            <textarea readOnly value={exportado} style={{ ...campo, height: 160, marginTop: 8, fontFamily: 'monospace', fontSize: 11 }} />
          ) : null}
        </>
      ) : (
        <p style={{ fontSize: 12, color: '#888' }}>Todavía no hay corridas guardadas.</p>
      )}
    </main>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import type { CSSProperties } from 'react';

type Meta = { id: string; nombre: string; textos: string[]; ejemplos?: Record<string, string>; variantes?: { id: string; nombre: string }[]; prueba?: { paleta?: string[]; fuentes?: { exhibicion?: string; apoyo?: string } } | null };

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

function etiqueta(id: string): string {
  const s = id.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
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
  const params = useParams();
  const router = useRouter();
  const id = String(params?.id || '');
  const [meta, setMeta] = useState<Meta[]>([]);
  const [textos, setTextos] = useState<Record<string, string>>({});
  const [variante, setVariante] = useState('');
  const [paleta, setPaleta] = useState('');
  const [fuentesSel, setFuentesSel] = useState('');
  const [foto, setFoto] = useState('');
  const [logo, setLogo] = useState('');
  const [out, setOut] = useState('');
  const [rep, setRep] = useState<any>(null);
  const [err, setErr] = useState('');
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    fetch('/api/layout')
      .then((r) => r.json())
      .then((j) => {
        const lista: Meta[] = j.layouts || [];
        setMeta(lista);
        const m = lista.find((x) => x.id === id);
        if (m) {
          const base = m.ejemplos || {};
          const t: Record<string, string> = {};
          for (const z of m.textos) t[z] = base[z] || '';
          setTextos(t);
          setVariante('');
          setPaleta('');
          setFuentesSel('');
        }
      })
      .catch(() => {});
  }, [id]);

  const actual = meta.find((m) => m.id === id);
  const zonas = actual ? actual.textos : [];

  async function componer() {
    setErr('');
    if (!foto) { setErr('Elige primero la foto'); return; }
    setCargando(true);
    try {
      const res = await fetch('/api/layout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ layout: id, foto, logo: logo || undefined, textos, variante: variante || undefined, paleta: paleta.trim() || undefined, tono: fuentesSel && fuentesSel !== 'prueba' ? fuentesSel : undefined, fuentes: fuentesSel === 'prueba' ? actual?.prueba?.fuentes : undefined }),
      });
      const cuerpo = await res.text();
      let j: any;
      try { j = JSON.parse(cuerpo); } catch {
        throw new Error('El servidor respondió ' + res.status + ' (envío demasiado grande o servicio caído)');
      }
      if (!res.ok) throw new Error(j.error || 'Error ' + res.status);
      setOut(j.image);
      setRep(j.reporte);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Error');
    }
    setCargando(false);
  }

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: 16, fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 20, marginBottom: 4 }}>
        Banco de pruebas{actual ? ' · ' + actual.nombre : ''}
      </h1>
      <p style={{ fontSize: 13, color: '#666', marginTop: 0 }}>Foto y logo no se guardan.</p>

      <label style={{ fontSize: 13, fontWeight: 600 }}>Layout</label>
      <select style={{ ...campo, marginBottom: 10 }} value={id}
        onChange={(e) => router.push('/layout/' + e.target.value)}>
        {meta.map((m) => (
          <option key={m.id} value={m.id}>{m.nombre}</option>
        ))}
        {!actual ? <option value={id}>{id}</option> : null}
      </select>

      {actual && actual.variantes && actual.variantes.length ? (
        <>
          <label style={{ fontSize: 13, fontWeight: 600 }}>Variante</label>
          <select style={{ ...campo, marginBottom: 10 }} value={variante}
            onChange={(e) => setVariante(e.target.value)}>
            <option value="">Sin variante</option>
            {actual.variantes.map((v) => (
              <option key={v.id} value={v.id}>{v.nombre}</option>
            ))}
          </select>
        </>
      ) : null}

      <label style={{ fontSize: 13, fontWeight: 600 }}>Colores de la marca (hex separados por coma; vacío = blanco y negro)</label>
      <input style={{ ...campo, marginBottom: 6 }} value={paleta}
        onChange={(e) => setPaleta(e.target.value)} placeholder="#E8B33A, #FFF8E7, #2B1B12" />
      {actual && actual.prueba && actual.prueba.paleta && actual.prueba.paleta.length ? (
        <button onClick={() => { setPaleta((actual.prueba?.paleta || []).join(', ')); setFuentesSel('prueba'); }}
          style={{ marginBottom: 10, padding: '6px 10px', borderRadius: 8, border: '1px solid #ccc', background: '#f5f5f5', fontSize: 13 }}>
          Usar datos de prueba del layout (referencia)
        </button>
      ) : <div style={{ height: 6 }} />}

      <label style={{ fontSize: 13, fontWeight: 600 }}>Fuentes</label>
      <select style={{ ...campo, marginBottom: 10 }} value={fuentesSel} onChange={(e) => setFuentesSel(e.target.value)}>
        <option value="">Neutral (moderno)</option>
        <option value="clasico">Clásico (Playfair Display + Inter)</option>
        <option value="moderno">Moderno (Montserrat + Inter)</option>
        <option value="juvenil">Juvenil (Poppins + Inter)</option>
        <option value="impacto">Impacto (Oswald + Inter)</option>
        {actual && actual.prueba && actual.prueba.fuentes ? <option value="prueba">Fuentes de prueba del layout</option> : null}
      </select>

      <label style={{ fontSize: 13, fontWeight: 600 }}>Foto (escena sin texto)</label>
      <input style={{ ...campo, marginBottom: 10 }} type="file" accept="image/*"
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) setFoto(await leer(f, 1600, 'image/jpeg', 0.85)); }} />

      <label style={{ fontSize: 13, fontWeight: 600 }}>Logo (opcional, PNG)</label>
      <input style={{ ...campo, marginBottom: 10 }} type="file" accept="image/*"
        onChange={async (e) => { const f = e.target.files?.[0]; if (f) setLogo(await leer(f, 600, 'image/png', 1)); else setLogo(''); }} />

      {zonas.map((z) => (
        <div key={z}>
          <label style={{ fontSize: 13, fontWeight: 600 }}>{etiqueta(z)}</label>
          <input style={{ ...campo, marginBottom: 10 }} value={textos[z] || ''}
            onChange={(e) => setTextos({ ...textos, [z]: e.target.value })} />
        </div>
      ))}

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

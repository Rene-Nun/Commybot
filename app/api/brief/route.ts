import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';

export const maxDuration = 45;

const CHAT_URL =
  'https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1/chat/completions';
const MODELS = ['qwen3-vl-plus', 'qwen-vl-max'];

// Este paso no elige la escena ni la plantilla: solo dice QUÉ ES el producto,
// PARA QUIÉN es, EN DÓNDE existe de verdad y CUÁNTO MIDE en la realidad. El resto del sistema decide con eso.
const INSTRUCCION = `Eres director de arte. Mira estas fotos del producto real de un negocio pequeño mexicano y describe el producto para que otro sistema pueda fotografiar la escena correcta.

Devuelve SOLO este JSON, sin markdown ni explicaciones:
{"cat":"comida|moda|cuidado|hogar|servicio|general","productos":["nombre corto de cada producto DISTINTO que aparece"],"que_es":"qué producto es, máximo 10 palabras","publico":"a quién le compra esto, máximo 10 palabras","lugar":"un lugar real y común en México donde este producto existe, máximo 10 palabras","luz":"la luz que corresponde a ese lugar y momento, máximo 8 palabras","detalle":"un rasgo físico que hay que respetar del empaque, color o material, máximo 12 palabras","medidas":["tamaño real del producto 1 en centímetros"],"evitar":"algo que NO debe aparecer en la foto, máximo 10 palabras"}

Reglas de cat:
- comida: alimentos, bebidas, abarrotes, cereal, dulces, panadería, botanas, carnes, lácteos.
- moda: tenis, zapatos, ropa, bolsos, accesorios, joyería, gorras.
- cuidado: belleza, cosméticos, higiene, perfume, farmacia, suplementos.
- hogar: herramientas, ferretería, electrodomésticos, muebles, utensilios, pintura, jardín.
- servicio: si lo que se anuncia es un servicio (fonda, estética, taller, papelería, lavandería).
- general: solo si de verdad no puedes decidir.
- cat es del PRODUCTO que se ve en las fotos, no del giro que te digan.
- productos: un nombre corto por cada producto DISTINTO que aparece. Dos modelos distintos son dos. Dos fotos del mismo producto son uno.
- medidas: una medida por cada producto de la lista "productos", en el MISMO orden. Tu mejor estimación del tamaño físico en centímetros (ej. una caja de cereal de 30 cm de alto, un frasco de 12 cm). Es el ancla de escala de la escena.

No inventes marca ni texto. Si una foto está borrosa, describe lo que sí se ve.`;

export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) return NextResponse.json({ brief: null });

    const body = await req.json();
    const images: string[] = Array.isArray(body.images) ? body.images.slice(0, 2) : [];
    const context: string = body.context || '';
    const giro: string = body.giro || '';
    if (!images.length) return NextResponse.json({ brief: null });

    const key = process.env.DASHSCOPE_API_KEY;
    if (!key) return NextResponse.json({ brief: null });

    const texto = `${INSTRUCCION}\n\nContexto que escribió el dueño: "${context}". Giro declarado: "${giro || 'no dijo'}".`;

    for (const model of MODELS) {
      try {
        const res = await fetch(CHAT_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
          body: JSON.stringify({
            model,
            messages: [
              {
                role: 'user',
                content: [
                  ...images.map((url) => ({ type: 'image_url', image_url: { url } })),
                  { type: 'text', text: texto },
                ],
              },
            ],
            temperature: 0.2,
            max_tokens: 400,
          }),
        });
        if (!res.ok) continue;
        const data = await res.json();
        const raw = data?.choices?.[0]?.message?.content;
        const t = typeof raw === 'string' ? raw : Array.isArray(raw) ? raw.map((p: any) => p?.text || '').join(' ') : '';
        const m = t.match(/{[\s\S]*}/);
        if (!m) continue;
        const brief = JSON.parse(m[0]);
        const cats = ['comida', 'moda', 'cuidado', 'hogar', 'servicio', 'general'];
        if (brief && cats.includes(brief.cat)) {
          const productos = Array.isArray(brief.productos) ? brief.productos.filter((x: unknown) => typeof x === 'string' && x.trim()).slice(0, 3) : [];
          const medidas = Array.isArray(brief.medidas) ? brief.medidas.filter((x: unknown) => typeof x === 'string' && x.trim()).slice(0, 3) : [];
          return NextResponse.json({ brief: { ...brief, productos, medidas: medidas.slice(0, Math.max(1, productos.length)) } });
        }
      } catch {
        // siguiente modelo
      }
    }

    return NextResponse.json({ brief: null });
  } catch {
    return NextResponse.json({ brief: null });
  }
}

// Llamada directa a Qwen Image: misma configuración que app/api/generate-image,
// en librería para que la use la ruta de composición sin pasar por la sesión ni las cuotas del flujo viejo.

const DASHSCOPE_URL = 'https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1/images/generations';
export const MODELO_IMAGEN = 'qwen-image-3.0-pro';

export async function generarImagen(o: { key: string; prompt: string; image?: string | string[]; negative?: string; size?: string }): Promise<{ b64: string; ms: number }> {
  const t0 = Date.now();
  const requestBody: Record<string, unknown> = {
    model: MODELO_IMAGEN,
    prompt: o.prompt,
    size: o.size || '1024x1024',
    n: 1,
    response_format: 'b64_json',
    // El prompt ya trae el contrato completo del layout: sin reescritura ni razonamiento previos,
    // que sumaban tiempo y hacian que la generacion pasara del limite de la funcion.
    prompt_extend: false,
    thinking: false,
    negative_prompt: o.negative || 'texto, logos inventados, producto repetido',
  };
  if (o.image) requestBody.image = o.image;
  const res = await fetch(DASHSCOPE_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + o.key },
    body: JSON.stringify(requestBody),
  });
  const texto = await res.text();
  if (!res.ok) throw new Error('Qwen-Image respondió ' + res.status + ': ' + texto.slice(0, 200));
  let data: any = null;
  try { data = JSON.parse(texto); } catch {}
  const b64 = data?.data?.[0]?.b64_json;
  if (!b64) throw new Error('Qwen-Image no devolvió imagen');
  return { b64, ms: Date.now() - t0 };
}

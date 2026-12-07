import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const DASHSCOPE_API_KEY = process.env.DASHSCOPE_API_KEY!;
const DASHSCOPE_URL = 'https://ap-southeast-1.maas.qwencloudapi.com/compatible-mode/v1/images/generations';
// El Pro razona antes de dibujar y tarda minutos. El 3.0 estandar hace la misma foto mucho mas rapido.
const MODEL = 'qwen-image-3.0';


export async function POST(req: Request) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: 'No autenticado' }, { status: 401 });
    }

    // Leer el plan del usuario
    const { data: kit } = await supabase
      .from('brand_kits')
      .select('plan')
      .eq('user_id', userId)
      .maybeSingle();

    const isPro = kit?.plan === 'pro';

    if (!isPro) {
      // Contar generaciones totales (pruebas gratis de por vida)
      const { count, error: countError } = await supabase
        .from('generations')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId);

      if (!countError && (count ?? 0) >= 3) {
        return NextResponse.json(
          { error: 'Has agotado tus 3 pruebas gratis. Suscríbete para seguir creando diseños.' },
          { status: 402 }
        );
      }
    }

    const body = await req.json();
    const context: string = body.context || '';
    const giro: string = body.giro || '';
    const palette: string[] = Array.isArray(body.palette) ? body.palette : [];
    const images: string[] = Array.isArray(body.images)
      ? body.images
      : body.images
      ? [body.images]
      : [];

    if (!context.trim()) {
      return NextResponse.json({ error: 'Falta el contexto' }, { status: 400 });
    }

    const colors = palette.slice(0, 4).join(', ');
    // Cada pieza = escena + paleta de fondo. La paleta rota para que ninguna tanda salga del mismo tono.
    const ART = [
      { e: "Repisa de madera junto a una ventana con azulejo talavera al fondo; luz de tarde lateral y fuerte; 50 mm, cámara a la altura del producto", p: "crema, madera y azul talavera", c: "sin personas, sin manos" },
      { e: "Mostrador de granito con vitrina de dulces desenfocada al fondo; luz fría de tienda corregida; picado ligero de 25°, 35 mm", p: "gris piedra con acento rojo", c: "una persona mayor atendiendo del otro lado del mostrador, desenfocada, sin manos en primer plano" },
      { e: "Mesa de comedor con mantel bordado y plato de barro; luz difusa de ventana; vista a nivel, 85 mm", p: "blanco roto y barro cocido", c: "una persona sentada a la mesa, plano medio y de perfil, sin manos en primer plano" },
      { e: "Piso de concreto pulido con sombra dura del mediodía y muro encalado; contrapicado suave, 50 mm", p: "gris claro y blanco cal", c: "sin personas, sin manos" },
      { e: "Banqueta junto a pared de ladrillo rojo y maceta de terracota; sol bajo de la mañana; 85 mm", p: "ladrillo, terracota y verde", c: "una persona caminando de fondo por la banqueta, de cuerpo entero y desenfocada" },
      { e: "Muro pintado de mostaza con tubo de neón apagado; flash directo con sombra dura; 50 mm", p: "mostaza y negro", c: "una persona de pie recargada en el muro, plano medio, sin manos en primer plano" },
      { e: "Piso de duela con alfombra de yute y planta de interior; luz rebotada suave; picado de 40°, 50 mm", p: "miel, yute y verde seco", c: "sin personas, sin manos" },
      { e: "Mesa plegable de tianguis con manta de colores y toldo arriba; luz de día nublado; 35 mm", p: "rojo, amarillo y azul popular", c: "una persona de espaldas atendiendo el puesto del tianguis" },
      { e: "Azotea con tinacos desenfocados y cielo de atardecer; contraluz cálido con destello; 50 mm", p: "naranja de atardecer y azul profundo", c: "sin personas, sin manos" },
      { e: "Mesa de picnic de madera bajo la sombra de un árbol, con manchas de luz entre las hojas; 85 mm", p: "verde de follaje y dorado", c: "una persona sentada a la mesa de picnic, plano medio y de tres cuartos" },
      { e: "Cocina con tarja de acero y azulejo blanco; luz cálida de tungsteno; 50 mm en picado", p: "blanco, acero y ámbar", c: "una persona de perfil lavando trastes, desenfocada" },
      { e: "Refrigerador abierto con luz interior fría y estantes desenfocados; 50 mm de frente", p: "azul frío y blanco", c: "una persona de perfil abriendo el refrigerador" },
      { e: "Escaleras de concreto con barandal metálico; luz dura con sombras geométricas; contrapicado, 35 mm", p: "concreto y negro", c: "sin personas, sin manos" },
      { e: "Vitrina de miscelánea con estantes metálicos; luz cenital fluorescente; 50 mm", p: "blanco frío y acentos surtidos", c: "una persona del otro lado del mostrador de la miscelánea, desenfocada" },
      { e: "Muro de block pintado de rosa mexicano con buganvilia; sol directo y sombra de hojas; 85 mm", p: "rosa mexicano y magenta", c: "sin personas, sin manos" },
      { e: "Mesa de mármol con reflejo tenue y luz rebotada de una ventana grande; 50 mm a nivel", p: "mármol cálido y gris", c: "sin personas, sin manos" },
      { e: "Huacal de madera como base y muro de tabique enjalbegado; luz cálida de tarde; 50 mm", p: "madera clara y blanco sucio", c: "sin personas, sin manos" },
      { e: "Fondo de manta cruda colgada con pliegues marcados; luz de ventana lateral; 85 mm", p: "crudo, arena y sombra suave", c: "una persona de cuerpo entero frente al fondo de manta, plano medio" },
      { e: "Piso de caucho negro de gimnasio con reflejo de lámpara fría; picado de 30°, 35 mm", p: "negro y gris con acento lima", c: "una persona entrenando al fondo del gimnasio, desenfocada" },
      { e: "Cancha de tenis con red desenfocada; sol alto y sombra nítida; 50 mm desde el nivel del piso", p: "verde cancha y blanco", c: "una sola persona muy al fondo, desenfocada, sin manos visibles" },
      { e: "Taller con herramientas colgadas desenfocadas al fondo; luz mixta cálida; 50 mm", p: "óxido, gris y amarillo gastado", c: "una persona trabajando de espaldas en el taller, desenfocada" },
      { e: "Fondo de papel continuo con un solo bloque de color y piso del mismo tono; luz suave grande; 85 mm", p: "un color plano fuerte y su sombra", c: "una persona de cuerpo entero sosteniendo el producto con las dos manos, plano medio" },
      { e: "Calle de barrio con puesto de fruta desenfocado; luz de tarde, poca profundidad de campo; 85 mm", p: "verde, naranja y gris calle", c: "una sola persona de espaldas al fondo, desenfocada, sin manos visibles" },
      { e: "Piso de loseta con cubeta metálica y trapos de cocina al lado; luz de ventana; picado alto, 35 mm", p: "blanco, azul y zinc", c: "sin personas, sin manos" },
      { e: "Escritorio de madera con laptop cerrada y lámpara encendida; luz cálida nocturna; 50 mm", p: "nogal, negro y luz ámbar", c: "una persona sentada al escritorio, de espaldas y desenfocada" },
      { e: "Banco de plaza con pasto y árboles desenfocados; luz de tarde dorada; 50 mm", p: "verde y dorado", c: "una persona sentada en la banca de la plaza, de cuerpo entero" },
      { e: "Alfombra clara y pared de yeso lisa; luz suave frontal; 85 mm", p: "arena y blanco", c: "sin personas, sin manos" },
      { e: "Estante de farmacia con cajas desenfocadas; luz blanca clínica; 50 mm", p: "blanco clínico y verde menta", c: "una persona de perfil tomando algo del estante, desenfocada" },
    ];
    // Cada pieza recorre el catálogo con paso primo: 28 escenas antes de repetir.
    const seedV = Number(body.variant);
    const art = ART[Number.isFinite(seedV) ? Math.abs(Math.floor(seedV)) * 13 % ART.length : Math.floor(Math.random() * ART.length)];
    const hasImages = images.length > 0;
    const businessName = body.name || '';
    const sizeHint = body.size_hint || 'tamaño estándar del producto, a escala real';

    // El prompt va como descripción seguida, sin viñetas ni encabezados:
    // el modelo dibuja literalmente cualquier línea que parezca un rótulo o una lista.
    const designRules = `Fotografía publicitaria cuadrada 1:1 para el negocio ${businessName || 'del barrio'}, que se dedica a ${giro || 'comercio'}. Es una foto de catálogo hecha con cámara profesional y luz creíble, no un diseño gráfico ni un cartel.
La escena de esta pieza es ${art.e}, ${art.c}, con el fondo en tonos ${art.p}.
El ambiente corresponde a lo que se anuncia: si la promoción habla de una temporada, una fiesta o una oferta concreta, la escena, la ropa, el clima y la luz lo respetan.
El producto se ve exactamente como es en la realidad, con su empaque y su etiqueta originales, sin cambios, sin versiones nuevas, sin productos extra y sin repetirlo en el cuadro. ${sizeHint}.
El producto está apoyado en la superficie de esa escena, con sombra de contacto y reflejo coherente; su línea de horizonte coincide con la del plano y su tamaño corresponde a lo que mide de verdad en ese lugar, sin flotar, sin halo de recorte y sin deformarse.
La composición deja aire limpio en una franja del cuadro, arriba o abajo, con unos 90 píxeles de margen y sin objetos ahí, porque el diseño se completa después. Nada toca los bordes.
La paleta dominante es la del fondo descrito y usa ${colors || 'los colores vivos del negocio'} solo como acento de marca, nunca como baño general.
Se ve moderna, sencilla y con un solo punto focal.` + '\n' +
      `Es una sola fotografía, sin collage ni capas gráficas.`;

    const prompt = hasImages
      ? `Usa las imágenes de referencia del producto como elemento principal. Integra el producto de forma natural y realista, PRESERVANDO su empaque y etiquetas tal como son. No añadas texto nuevo.
${designRules}`
      : designRules;

    const negList = [
      'texto añadido', 'letras sueltas', 'palabras inventadas', 'tipografía decorativa',
      'cartel', 'póster', 'letrero', 'rótulo', 'títulos', 'números', 'precios', 'porcentajes',
      'logotipos inventados', 'marca de agua', 'iconos', 'flechas', 'marcos', 'recuadros',
      'collage', 'infografía', 'varias fotos', 'producto repetido', 'empaque extra',
      'borroso', 'baja calidad', 'deformado', 'desordenado',
      'fondo completamente negro', 'escena nocturna oscura', 'producto pegado', 'producto flotando', 'halo de recorte', 'borde recortado visible',
    ];
    if (!/persona/.test(art.c)) negList.push('manos', 'dedos', 'personas');
    const neg = negList.join(', ');

    const requestBody: Record<string, unknown> = {
      model: MODEL,
      prompt,
      size: '1024x1024',
      n: 1,
      response_format: 'b64_json',
      prompt_extend: true,
      thinking: false,
      negative_prompt: neg,
    };

    if (hasImages) {
      requestBody.image = images.length === 1 ? images[0] : images.slice(0, 3);
    }

    const res = await fetch(DASHSCOPE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${DASHSCOPE_API_KEY}`,
      },
      body: JSON.stringify(requestBody),
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json(
        { error: `Qwen-Image respondió ${res.status}: ${errText.slice(0, 300)}` },
        { status: 502 }
      );
    }

    const data = await res.json();
    const b64 = data?.data?.[0]?.b64_json;

    if (!b64) {
      return NextResponse.json({ error: 'Qwen-Image no devolvió imagen' }, { status: 502 });
    }

    return NextResponse.json({ image: `data:image/png;base64,${b64}` });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : 'Error inesperado' },
      { status: 500 }
    );
  }
}
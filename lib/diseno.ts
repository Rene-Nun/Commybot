// lib/diseno.ts
//
// El contrato del diseño. Lo emite el "director de arte" (un modelo) y lo ejecuta
// el renderizador. NO es una lista de diseños ni de prohibiciones: es un vocabulario
// de capacidades con parámetros. La variedad sale de combinar, no de enumerar.

export type Transform = 'none' | 'upper' | 'lower' | 'capitalize';

// Cada segmento es una unidad visual del titular. Mezclar pesos, tamaños y colores
// dentro de un mismo titular es lo que da el "se ve diseñado".
export type Segmento = {
  texto: string;
  peso?: number;        // 100..900 (fuente variable)
  escala?: number;      // multiplicador de tamaño (1 = tamaño base)
  color?: string;       // hex, o 'acento' | 'neutro' para resolver en el render
  transform?: Transform;
  italic?: boolean;
};

export type Tratamiento =
  | 'solido'      // letras rellenas
  | 'outline'     // solo contorno, sin relleno
  | 'sombra'      // relleno + sombra
  | 'caja'        // texto sobre un bloque sólido
  | 'barra'       // texto + línea fina de acento
  | 'degradado'   // relleno con degradado
  | 'highlight'   // subrayado tipo marcador detrás
  | 'recorte';    // texto calado (recorta una forma)

export type Capa = 'sobre_foto' | 'detras_sujeto' | 'en_banda';

export type Jerarquia = 'uniforme' | 'contraste_peso' | 'contraste_tamano' | 'contraste_color';

export type Escala = 'dominante' | 'equilibrado' | 'discreto';

export type Posicion =
  | 'superior_izq'
  | 'superior_der'
  | 'inferior_izq'
  | 'inferior_der'
  | 'centro'
  | 'zona_de_aire';

export type ColorEstrategia = 'acento_marca' | 'neutro' | 'de_la_foto' | 'duotono';

export type LogoTratamiento = 'lockup' | 'esquina' | 'integrado' | 'marca_de_agua';

// La especificación completa: las 8 dimensiones independientes.
export type Especificacion = {
  titular: Segmento[];
  tratamiento: Tratamiento;
  capa: Capa;
  jerarquia: Jerarquia;
  escala: Escala;
  posicion: Posicion;
  color: ColorEstrategia;
  logo: LogoTratamiento;
};

// Tamaño base por escala, sobre un lienzo de 1024 px.
export const TAMANO_BASE: Record<Escala, number> = {
  dominante: 108,
  equilibrado: 72,
  discreto: 46,
};

// Combinatoria: 8 tratamientos x 3 capas x 4 jerarquías x 3 escalas x 6 posiciones
// x 4 colores x 4 logos ~ 27k, antes de contar las variaciones dentro del titular.

// Ejemplo ilustrativo (no copia nada): dos pesos en un titular, una palabra en acento.
export const EJEMPLO: Especificacion = {
  titular: [
    { texto: 'TUS TENIS', peso: 300, transform: 'upper' },
    { texto: 'al 30%', peso: 900, color: 'acento', escala: 1.4 },
  ],
  tratamiento: 'sombra',
  capa: 'sobre_foto',
  jerarquia: 'contraste_peso',
  escala: 'dominante',
  posicion: 'inferior_izq',
  color: 'neutro',
  logo: 'lockup',
};

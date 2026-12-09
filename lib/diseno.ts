// lib/diseno.ts
//
// El contrato del diseño. Lo emite el "director de arte" (un modelo) y lo ejecuta
// el renderizador. NO es una lista de diseños ni de prohibiciones: es un vocabulario
// de capacidades con parámetros. La variedad sale de combinar, no de enumerar.

export type Transform = 'none' | 'upper' | 'lower' | 'capitalize';
export type Alineacion = 'izq' | 'der' | 'centro';
export type Decoracion = 'none' | 'subrayado' | 'tachado' | 'resaltado';
export type Orientacion = 'horizontal' | 'vertical' | 'apilado';

// Cada segmento es una unidad visual del titular. Mezclar pesos, tamaños, colores,
// tipografías, rotaciones y decoraciones dentro de un titular es el "se ve diseñado".
export type Segmento = {
  texto: string;
  peso?: number;        // 100..900 (fuente variable)
  escala?: number;      // multiplicador de tamaño (1 = tamaño base)
  color?: string;       // hex, o 'acento' | 'neutro' para resolver en el render
  transform?: Transform;
  italic?: boolean;
  fuente?: string;      // familia alternativa (mezclar tipografías)
  rotacion?: number;    // grados
  espaciado?: number;   // tracking (px)
  decoracion?: Decoracion;
  alineacion?: Alineacion; // override por segmento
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

// La especificación completa: control tipográfico de bloque + 7 dimensiones.
export type Especificacion = {
  titular: Segmento[];
  // control tipográfico de bloque
  alineacion: Alineacion;
  interlineado: number;     // multiplicador (1 = normal)
  espaciado_letras: number; // tracking global (px)
  rotacion: number;         // grados del bloque
  orientacion: Orientacion;
  ancho_max: number;        // px, para el ajuste de línea
  // dimensiones
  tratamiento: Tratamiento;
  capa: Capa;
  jerarquia: Jerarquia;
  escala: Escala;
  posicion: Posicion;
  color: ColorEstrategia;
  logo: LogoTratamiento;
};

export const TAMANO_BASE: Record<Escala, number> = {
  dominante: 108,
  equilibrado: 72,
  discreto: 46,
};

export const EJEMPLO: Especificacion = {
  titular: [
    { texto: 'TUS TENIS', peso: 300, transform: 'upper', espaciado: 2 },
    { texto: 'al 30%', peso: 900, color: 'acento', escala: 1.4, decoracion: 'resaltado' },
  ],
  alineacion: 'izq',
  interlineado: 1.0,
  espaciado_letras: -1,
  rotacion: -3,
  orientacion: 'horizontal',
  ancho_max: 780,
  tratamiento: 'sombra',
  capa: 'sobre_foto',
  jerarquia: 'contraste_peso',
  escala: 'dominante',
  posicion: 'inferior_izq',
  color: 'neutro',
  logo: 'lockup',
};

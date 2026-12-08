# Cómo se juzga una pieza

Esto existe para dejar de decidir de memoria. Antes, cada cambio se evaluaba
mirando una pieza nueva y opinando. Así no se distingue una mejora de un golpe
de suerte, y por eso el sistema daba pasos para atrás sin que nadie lo notara.

## Los cinco casos fijos

No cambian nunca. Están en `lib/evaluacion.ts` y cada cambio del sistema se
juzga contra los mismos cinco, para que se puedan comparar.

1. **Cereal, diciembre, dos cajas.** Prueba temporada y varios productos.
2. **Tenis con descuento.** Prueba que el producto se use, no solo se pose.
3. **Perfume de regalo.** Prueba que la temporada entre por luz y no por adornos.
4. **Dos productos distintos.** Prueba que convivan en una acción.
5. **Servicio local.** Prueba que el sistema sirva cuando no hay objeto.

## La rúbrica

Seis preguntas. Se contestan sí o no. No hay "más o menos".

| # | Pregunta | Quién la mide |
|---|---|---|
| 1 | El producto se ve exacto, como el original | ojo humano |
| 2 | Aparecen todos los productos, cada uno una vez | automático (conteo) + ojo |
| 3 | El texto no toca caras ni el producto | automático (energía por banda) |
| 4 | El contraste del texto pasa 4.5:1 | automático |
| 5 | La escala es plausible contra un objeto conocido | ojo humano |
| 6 | El concepto no repite el de la pieza anterior | automático (novedad) |

Lo automático vive en `lib/evaluacion.ts`:

- `contraste(a, b)` — relación WCAG entre color de texto y fondo.
- `energiaPorBanda(foto)` — cuánto detalle hay en cada zona. Arriba de 0.35 el
  texto cae sobre algo con información: cara, producto, borde.
- `novedad(concepto, anteriores)` — qué tan distinto es el concepto nuevo de
  los ya usados. Abajo de 0.6 se considera repetido.
- `veredicto(medicion)` — junta todo y dice pasa o no, con el motivo exacto.

## La regla de embarque

Un cambio solo entra si **ninguna de las seis** bajó respecto de la corrida
anterior de los cinco casos. Si mejora el texto pero empeora la escala, no
entra. Eso convierte "no rompas una cosa para arreglar otra" en una prueba y no
en una promesa.

## Qué se mide hoy y qué falta

Hoy: contraste, energía por banda, novedad del concepto y conteo de productos.

Falta ponerlo en una pantalla. El siguiente paso es una página interna
`/eval` que corre los cinco casos, muestra la pieza, las mediciones y los seis
sí/no, y guarda el resultado para comparar corridas. No toca el flujo normal
de la app.

## Lo que no es una mejora

- Escribir prompts más largos.
- Agregar una prohibición por cada cosa fea que aparezca. Eso solo esquiva lo
  que ya falló; la variante siguiente pasa igual.
- Cambiar de modelo y llamarlo avance. Es un cambio de proveedor, no una mejora.

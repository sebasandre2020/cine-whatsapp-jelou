# Probar el triaje de cine

La demo local interpreta solicitudes en español y termina al elegir función y cantidad. Usa la [cartelera ficticia](catalogo.md) del 18 y 19 de diciembre de 2026. El reloj marca las 17:00 del día 18 en Lima. Los textos de WhatsApp son simulaciones.

## Reproducir una conversación

Desde la raíz del proyecto, con [Node.js 24 y las dependencias instaladas](catalogo.md#reproducción), ejecuta `npm run chat` para abrir una conversación en la terminal. En PowerShell puedes usar `npm.cmd run chat`. Escribe cada mensaje en una línea.

```text
Mañana entre las 6 y las 9 de la noche
la de las 20:30
dos
```

El primer turno ofrece dos funciones. El segundo elige *La última ola*. El tercero entrega F5 y dos entradas a la siguiente etapa. Ninguna butaca queda apartada. La línea entre corchetes al final de la demo es información para quien hace la prueba.

- «Mejor mañana» sustituye el día y «cualquier película» quita el título.
- «Ver todo» conserva la cantidad. «Nueva búsqueda» borra la sesión activa.
- «Actualizar» consulta de nuevo e invalida los botones de la lista anterior.
- Tras rechazar una propuesta, usa una corrección explícita como «no, mejor La última señal». Si dices «no quiero ir por la noche», se mantienen los filtros anteriores.
- «Salir» termina la demo. El proceso descarta todas las sesiones al cerrarse.

Para ejecutar las pruebas, `npm run verify` comprueba el estilo, compila TypeScript y ejecuta los casos automatizados. [Las pruebas de conversación](../../../test/triage.test.ts) incluyen condiciones que la terminal no simula, como pérdida de cupo, caída del catálogo, cambio de contacto y un apartado previo.

## Transcripciones locales

Respuestas generadas con la cartelera y el reloj de prueba. Cada caso comienza en una sesión vacía. En C19 la consulta «a las 8» empieza otra sesión. Cada ejemplo C20 es independiente. La última columna indica las funciones disponibles, la elección final o el estado interno de la conversación.

Las cinco filas C22 muestran plantillas independientes sin emojis. Los datos de entrada son sintéticos. La plantilla de éxito solo debe usarse cuando el servicio haya verificado el pago. El chat local no puede activar ese estado.

| Caso | Mensaje o estado de prueba | Respuesta de WhatsApp simulada | Resultado |
| --- | --- | --- | --- |
| C13 | Quiero ver la ultima senal | 🎬 Funciones en Lima · Precio por entrada<br>*18 dic. 2026*<br>1. 20:30 · La última señal · S/ 20,00<br>*19 dic. 2026*<br>2. 15:30 · La última señal · S/ 20,00<br>3. 18:00 · La última señal · S/ 20,00<br>Elige por número o escribe el horario. | F2, F3, F4 |
| C14 | Mañana entre las 6 y las 9 de la noche | 🎬 Funciones en Lima · Precio por entrada<br>*19 dic. 2026*<br>1. 18:00 · La última señal · S/ 20,00<br>2. 20:30 · La última ola · S/ 20,00<br>Elige por número o escribe el horario. | F4, F5 |
| C14 | la de las 20:30 | *La última ola* · 19 dic. 2026 · 20:30, Lima · Sala 1<br>¿Una o dos entradas? | quantity |
| C14 | dos | 💺 *La última ola* · 19 dic. 2026 · 20:30, Lima · Sala 1<br>Elige tu primera butaca. Aún no hay asientos apartados. | F5 |
| C15 | Dos para la ultima señal hoy después de las 7 de la noche | 🎬 *La última señal* · 18 dic. 2026 · 20:30, Lima · Sala 1<br>Total por 2 entradas · S/ 40,00. ¿Eliges esta función? | F2 |
| C15 | Sí | 💺 *La última señal* · 18 dic. 2026 · 20:30, Lima · Sala 1<br>Elige tu primera butaca. Aún no hay asientos apartados. | F2 |
| C16 | Hola | 🎬 ¿Qué te gustaría ver? Puedes decirme una película, un día o una hora, o pedirme la cartelera. | greeting |
| C16 | no sé, muéstrame todo | 🎬 Funciones en Lima · Precio por entrada<br>*18 dic. 2026*<br>1. 18:00 · La última ola · S/ 20,00<br>2. 20:30 · La última señal · S/ 20,00<br>*19 dic. 2026*<br>3. 15:30 · La última señal · S/ 20,00<br>4. 18:00 · La última señal · S/ 20,00<br>5. 20:30 · La última ola · S/ 20,00<br>Elige por número o escribe el horario. | F1, F2, F3, F4, F5 |
| C17 | Mañana por la tarde quiero ver La última ola | 🎬 No encontré funciones de *La última ola* en Lima el 19 dic. 2026 desde las 12:00 y antes de las 18:00.<br>¿Busco otros horarios? | empty |
| C17 | sí, otros horarios | 🎬 *La última ola* · 19 dic. 2026 · 20:30, Lima · Sala 1<br>Precio por entrada · S/ 20,00. ¿Eliges esta función? | F5 |
| C18 | Dos para La última señal hoy por la noche | 🎬 *La última señal* · 18 dic. 2026 · 20:30, Lima · Sala 1<br>Total por 2 entradas · S/ 40,00. ¿Eliges esta función? | F2 |
| C18 | mejor mañana | 🎬 *La última señal* · 19 dic. 2026 · 18:00, Lima · Sala 1<br>Total por 2 entradas · S/ 40,00. ¿Eliges esta función? | F4 |
| C18 | cualquier película | 🎬 Funciones en Lima · Total por 2 entradas<br>*19 dic. 2026*<br>1. 18:00 · La última señal · S/ 40,00<br>2. 20:30 · La última ola · S/ 40,00<br>Elige por número o escribe el horario. | F4, F5 |
| C19 | Dos para mañana, para La última | 🎬 ¿Qué película prefieres, *La última señal* o *La última ola*? | clarify |
| C19 | señal | 🎬 Funciones en Lima · Total por 2 entradas<br>*19 dic. 2026*<br>1. 15:30 · La última señal · S/ 40,00<br>2. 18:00 · La última señal · S/ 40,00<br>Elige por número o escribe el horario. | F3, F4 |
| C19 | a las 8 | ¿Es por la mañana o por la noche? También puedes darme la hora en formato de 24 horas. | clarify |
| C19 | por la noche | 🎬 No encontré funciones en Lima a las 20:00.<br>¿Busco otros horarios? | empty |
| C20 | 19 dic por la tarde | 🎬 *La última señal* · 19 dic. 2026 · 15:30, Lima · Sala 1<br>Precio por entrada · S/ 20,00. ¿Eliges esta función? | F3 |
| C20 | 19 dic desde las 18:00 | 🎬 Funciones en Lima · Precio por entrada<br>*19 dic. 2026*<br>1. 18:00 · La última señal · S/ 20,00<br>2. 20:30 · La última ola · S/ 20,00<br>Elige por número o escribe el horario. | F4, F5 |
| C20 | 19 dic después de las 18:00 | 🎬 *La última ola* · 19 dic. 2026 · 20:30, Lima · Sala 1<br>Precio por entrada · S/ 20,00. ¿Eliges esta función? | F5 |
| C20 | 19 dic entre las 15:30 y las 18:00 | 🎬 Funciones en Lima · Precio por entrada<br>*19 dic. 2026*<br>1. 15:30 · La última señal · S/ 20,00<br>2. 18:00 · La última señal · S/ 20,00<br>Elige por número o escribe el horario. | F3, F4 |
| C20 | Mañana por la mañana | 🎬 No encontré funciones en Lima el 19 dic. 2026 desde las 06:00 y antes de las 12:00.<br>¿Busco otros horarios? | empty |
| C22 | summary | Resumen de prueba<br>*La última señal* · 18 dic. 2026 · 20:30, Lima · Sala 1 · B2 y B3<br>Total S/ 40,00. Apartado hasta las 17:10 de Lima. ¿Pagar, cambiar o cancelar? | Plantilla |
| C22 | pending | Pago de prueba pendiente<br>*La última señal* · 18 dic. 2026 · 20:30, Lima · Sala 1 · B2 y B3<br>Total S/ 40,00. Escribe «mi reserva» para consultar el estado. No vuelvas a pagar. | Plantilla |
| C22 | rejected | Pago de prueba rechazado<br>*La última señal* · 18 dic. 2026 · 20:30, Lima · Sala 1 · B2 y B3<br>Total S/ 40,00. Puedes volver a elegir tus butacas. | Plantilla |
| C22 | review | Pago de prueba en revisión · CN-7K3M<br>*La última señal* · 18 dic. 2026 · 20:30, Lima · Sala 1 · B2 y B3<br>Total S/ 40,00. No es una entrada. No vuelvas a pagar. Consulta «mi reserva». | Plantilla |
| C22 | confirmed | Reserva de prueba confirmada · CN-7K3M<br>*La última señal* · 18 dic. 2026 · 20:30, Lima · Sala 1 · B2 y B3<br>Total S/ 40,00. Escribe «mi reserva» para consultarla. | Plantilla |

## Contrato para el flujo de Brain Studio

Borrador para trasladar la conversación al [flujo previsto](arquitectura.md). La implementación local usa reglas para la cartelera de ejemplo. Su vocabulario está acotado a los títulos registrados, expresiones de cantidad, fechas relativas, días de semana, fechas numéricas y fechas escritas de diciembre. La conversación vive en memoria y el modelo de Brain Studio sigue pendiente de validación en el canal aislado.

**Instrucción propuesta para el agente**

> Lee el mensaje completo antes de preguntar. Identifica qué película, día de Lima, hora o intervalo y cantidad de entradas expresa el cliente. Conserva cada preferencia que no cambie. Si hay una ambigüedad, pregunta solo por ese dato. Si el cliente no sabe qué ver, ofrece la cartelera. Usa exclusivamente las funciones y precios devueltos por el servicio. Si no hay coincidencias, pide permiso para cambiar un filtro. Interpreta «sí» únicamente como respuesta a la pregunta vigente. Envía «mi reserva» a consulta de estado. Nunca deduzcas un cobro de un mensaje del cliente.

**Reglas del flujo**

1. El adaptador proporciona el canal, el contacto verificado y el estado de compra. El texto libre no tiene autoridad sobre esos campos. Para cada lista, vincular los botones al identificador de versión y al código de función de `options`.
2. La referencia local [CinemaChat.turn](../../../src/triage.ts) toma texto o una opción, disponibilidad actual y reloj. En caso de fallo pide reintentar. Las horas y fechas relativas se resuelven en Lima al introducirse.
3. Antes de aceptar una elección, consultar otra vez la función y el cupo. Un botón anterior, de otro chat o de una pregunta ya contestada se rechaza. Una selección válida entrega `selection.showId` y `selection.quantity` al paso de butacas.
4. Ante un apartado, `confirmChange` pregunta si se autoriza el cambio. `change` expresa la solicitud. El servicio de inventario tendrá que comprobar titular y referencia antes de liberar. Ante un pago pendiente, `status` conduce exclusivamente a consulta.
5. El flujo deberá obtener los estados de compra del servicio y usar [las plantillas de presentación](../../../src/messages.ts) con datos verificados. El botón de cobro y la comprobación de los resultados del proveedor corresponden a las etapas 4 y 5.

La [demo de apartados](apartados.md) amplía este recorrido con PostgreSQL y las pruebas de concurrencia. La [validación del canal](jelou.md) sigue abierta. Estas transcripciones permiten revisar el texto y las decisiones del diálogo.

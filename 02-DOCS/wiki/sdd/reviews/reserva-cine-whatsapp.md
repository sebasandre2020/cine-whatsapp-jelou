# Revisión de la fase 1 · Reserva de cine

## Etapa 3 · Inventario y titularidad

**Cinco hallazgos distintos.** Tres defectos de conversación y dos observaciones sobre la cobertura de pruebas. Se corrigieron los tres de la primera ronda en `017c974` y se añadió una comprobación de la solicitud pendiente en `e3b0826`. La última ronda añadió una aserción de recuperación sin historial. Aprobación humana pendiente para la integración.

**Base** `7c446d7` · **Primera versión** `9950afb` · [Demostración](../../stack/apartados.md) · [Resultados](../progress/reserva-cine-whatsapp.md)

El panel examinó corrección, seguridad y cobertura de pruebas de T005 y T006. rsc indicó riesgo 2 por autenticación y creación de tablas. La seguridad se revisó sobre un adaptador local de confianza, con credenciales efímeras y sin conexiones a cuentas externas.

| Hallazgo | Prueba y resolución |
| --- | --- |
| C05 · Dos revisores detectaron la misma selección parcial obsoleta. | Con B2 elegida, «mejor mañana» conservaba F2 de hoy. Dos pruebas fallaron antes del cambio. [El chat](../../../../src/booking-chat.ts) descarta la selección y vuelve al triaje para ofrecer F4 y pedir ambas plazas de nuevo. |
| C12 · Tras perder una respuesta y recuperar el apartado vencido, «ver todo» exigía un reintento. | Se reprodujo con una respuesta perdida. El chat descarta la operación pendiente al conocer el estado cerrado. La nueva prueba permite buscar sin repetir la escritura. |
| C02 · El precio uniforme impedía detectar una constante en el resumen. | Se probó un importe de PEN 25,15 por plaza en el chat y en PostgreSQL. Se verificó que un reintento conserva el total original de PEN 50,30 aun después de cambiar el precio de catálogo. |
| C12 · Una reserva anterior cerrada podía borrar el reintento de una solicitud nueva. | Los tres revisores reprodujeron el caso en `5088816`. Las pruebas distinguen dos solicitudes del mismo titular para las mismas butacas. El chat compara la clave de la operación al recuperar un estado cerrado y solo descarta el reintento si corresponde. |
| C12 · La prueba del primer intento no consultaba el estado antes de reintentar. | En `e3b0826`, una variante en memoria que perdía el reintento sin historial pasaba las 17 pruebas del chat. Con la consulta «mi reserva» añadida, esa variante falla en C12 y el código original pasa las 17. |

Las [pruebas de titularidad](../../../../test/auth.test.ts) cubren manipulación de la solicitud, vencimiento y separación por canal y contacto. Las [pruebas en PostgreSQL](../../../../test/reservations.test.ts) incluyen bloqueo, reversión, recuperación y denegación de operaciones ajenas. La auditoría de dependencias de npm informó cero vulnerabilidades conocidas.

La revisión humana debe comprobar el [esquema](../../../../src/inventory.ts), la [firma local](../../../../src/auth.ts) y [la transacción](../../../../src/reservations.ts). La siguiente etapa exige validar cómo se identifica el origen de los mensajes en Jelou. La fase 1 sigue abierta hasta demostrar el flujo en WhatsApp y verificar el resultado de pago.

## Etapa 2 · Triaje y mensajes

**Veredicto técnico · APPROVE para revisión del PR de la etapa 2.** La integración en la rama principal queda sujeta al visto bueno del usuario. La fase 1 sigue abierta.

**Base** `f0b1bb7` · **Código verificado** `ee752cd` · [Criterios de aceptación](../specs/reserva-cine-whatsapp.md) · [Transcripciones](../../stack/triaje.md)

rsc clasificó el cambio como nivel 1, clases `default` y `docs`. Se revisaron el intérprete, la conversación y la presentación por separado. Las tres rondas produjeron 16 observaciones, 15 distintas. Se reprodujeron y corrigieron las 15. Los dos hallazgos anteriores del catálogo pertenecen a la etapa 1.

| Tarea y criterio | Hallazgo reproducido | Resultado verificado |
| --- | --- | --- |
| T003 · C15, C20 | La cantidad junto a la franja actuaba como una hora. | «Para dos por la noche» conserva la cantidad y empieza a las 18:00. |
| T003 · C19 | Una aclaración con cantidad perdía la hora exacta. | «Por la noche para dos» tras «a las 8» busca las 20:00. |
| T003 · C14 | Se perdía el segundo extremo de un intervalo. | Aclarar la noche devuelve F4 y F5. |
| T003 · C19 | La duda sobre el día borraba la duda horaria. | Se aclaran ambas por separado. |
| T003 · C18 | Una nueva hora ambigua conservaba el valor anterior. | Corregir las 8 a las 6 y aclarar la noche ofrece F4. |
| T003 · C14 | Se volvía a pedir confirmación al elegir hora y cantidad juntas. | Se conserva la elección explícita de F5 para dos. |
| T003 · C20 | El ejemplo de intervalo sugerido se rechazaba. | Se acepta «18:00 a 20:00». |
| T004 · C14 | Los números 3 a 5 se trataban como cantidades. | Las cinco opciones funcionan por número. |
| T004 · C17 | Rechazar otros horarios quitaba el filtro. | El rechazo mantiene la tarde. |
| T004 · C18 | Elegir por título no conservaba la película al cambiar el día. | Cambiar de mañana a hoy conserva *La última ola*. |
| T004 · C14, C21 | Se perdía la selección al fallar el catálogo. | Reintentar vuelve a validar el cupo de la elección. |
| T004 · C21 | Tras confirmar un cambio se recuperaba el día anterior. | Al terminar el apartado simulado se consulta el día solicitado. |
| T003 · C19 | Cambiar el orden de la cantidad o la fecha confundía la franja. | Se compararon mensajes equivalentes en distintos órdenes. |
| T003 · C18 | Una negativa descartaba una corrección simultánea. | «No, mejor La última señal» conserva la tarde y ofrece F3. |
| T003 · C17 | Una preferencia negada se aplicaba como positiva. | La comprobación independiente sobre `ee752cd` validó siete ejemplos y ocho pruebas C17 y C18. |

## Comprobaciones y límites

- Biome y TypeScript estricto pasaron. Se ejecutaron 117 pruebas desde las fuentes y las mismas 117 sobre JavaScript compilado con la zona de Tokio.
- La auditoría de dependencias de npm informó cero vulnerabilidades conocidas. El cambio no añade dependencias. La comprobación de secretos no encontró credenciales en los cambios.
- Cuatro entradas con un marcador sintético no devolvieron el marcador ni activaron una confirmación. También se rechazaron botones de otra sesión, de otra lista o ya consumidos.
- La memoria de sesiones es local y temporal. Antes de exponer el servicio se necesita identidad verificada, límites de retención y control de acceso. Los mensajes C22 se probaron con estados sintéticos. Aún hay que verificar las operaciones de C21 y C22 con el servicio, Brain Studio y el proveedor.

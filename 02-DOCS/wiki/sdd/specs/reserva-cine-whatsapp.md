---
type: spec
title: Reserva de cine con pago por WhatsApp
description: Fase 1 de jelou-test-v2. Elegir butacas, pagar en un entorno de prueba y recuperar la confirmación.
tags: [sdd, spec, cine, whatsapp]
timestamp: 2026-12-12T15:40:16Z
topic: sdd
slug: reserva-cine-whatsapp
status: planned
---

# Fase 1 · Reserva de cine por WhatsApp

Especificación y plan con triaje aprobados el 12 de diciembre de 2026. Hereda los [principios del proyecto](../constitution.md). El ejemplo usa datos ficticios y no genera entradas válidas.

## Problema y por qué importa

El comprador puede conocer la película, el horario o ninguno de los dos. Necesita encontrar una función, elegir su butaca y pagar sin coordinar con la boletería. Si otro cliente ocupa el asiento mientras decide, pagar sin comprobar disponibilidad puede dejarla sin entrada.

## El coste de no construirlo

La boletería tendría que coordinar cada apartado y cotejar cada comprobante. Un enlace genérico no permite saber si el pago corresponde al asiento que sigue disponible. No se dispone de cifras de ventas ni de abandono.

## La alternativa más barata

Un operador podría contestar por WhatsApp, marcar asientos en una hoja y enviar un cobro individual. Sirve para ensayar mensajes, pero no demuestra que el agente gestione dos compradores simultáneos ni que confirme una sola vez.

## Objetivos

- Filtrar la cartelera con lo que la persona ya escribió y evitar preguntas repetidas.
- Completar en WhatsApp una reserva para una o dos personas con un cobro de prueba y confirmación verificable.
- Evitar la doble venta y permitir recuperar el resultado si la conversación se interrumpe.

## Fuera de alcance

Aerolíneas, varias salas, selección gráfica, cobros reales, devoluciones automáticas y publicación comercial. Las mejoras adicionales de seguridad, rendimiento y fluidez pasan a la fase 2. Los servicios complementarios pasan a la fase 3. Las garantías de la compra ya se exigen en esta fase.

## Usuarios y contexto

Un comprador escribe desde su cuenta de WhatsApp. Puede empezar con una frase libre o pedir la cartelera. El personal de pruebas revisa incidencias sin recibir datos de tarjeta.

## Qué podrá hacer el usuario

Descubrir funciones, corregir preferencias, seleccionar una o dos butacas libres y ver el total antes de decidir. Puede cambiar o cancelar antes de solicitar el pago. Durante el pago puede consultar su propio estado. Después puede recuperar su confirmación en el mismo chat.

## Triaje de la conversación

El agente lee primero el mensaje completo. Puede recibir cualquier combinación de día, película, hora o franja y cantidad. Usa lo que ya sabe, aclara únicamente los datos ambiguos y deja elegir sin completar un formulario.

### Cartelera de referencia

Reloj de prueba del 18 de diciembre de 2026 a las 17:00 en Lima. Una sola sala con ocho butacas por función, A1 a A4 y B1 a B4, a S/ 20,00 cada una. Cada caso empieza con todas libres salvo indicación contraria. Los códigos identifican los resultados de prueba.

| Código | Día en Lima | Inicio | Película |
| --- | --- | --- | --- |
| F1 | 18 dic | 18:00 | La última ola |
| F2 | 18 dic | 20:30 | La última señal |
| F3 | 19 dic | 15:30 | La última señal |
| F4 | 19 dic | 18:00 | La última señal |
| F5 | 19 dic | 20:30 | La última ola |

### Cómo acotar

1. **Sin preferencias.** Si solo saluda, preguntar «🎬 ¿Qué te gustaría ver? Puedes decirme una película, un día o una hora, o pedirme la cartelera». Si no tiene preferencias o dice «ver todo», mostrar la cartelera disponible. No exigir que elija un día primero.
2. **Datos parciales o completos.** Cruzar todas las preferencias explícitas. Si solo da un título, agrupar sus horarios por fecha. Si solo da una franja, mostrar los títulos con día y hora. Si indica cantidad, excluir funciones sin plazas suficientes. Si falta, pedirla al elegir la función.
3. **Texto y fechas.** Admitir mayúsculas, escritura sin tildes y fragmentos de título inequívocos. Resolver «hoy» y «mañana» según la hora de Lima al recibir el mensaje. «Por la mañana» expresa una franja. Mostrar la fecha concreta al responder. Nunca asumir «hoy» si no indicó día.
4. **Hora de inicio.** Mañana de 06:00 a antes de 12:00, tarde de 12:00 a antes de 18:00 y noche desde las 18:00 hasta antes de medianoche. Una hora exacta exige coincidencia. «Entre» incluye ambos extremos. «Desde» incluye el límite y «después de» lo excluye. Ante una hora ambigua sin contexto como «a las 8», preguntar si es por la mañana o por la noche antes de buscar. No redondear a las 20:30.
5. **Alternativas.** Mostrar solo funciones futuras con cupo, en orden de fecha y hora. Si queda una, ofrecerla para confirmación. Con varias, mostrar un resumen breve y dejar elegir por texto o por opción. Si no hay resultados, mencionar los filtros y ofrecer cambiar uno. Mantenerlos hasta que el cliente acepte el cambio.
6. **Correcciones.** «Mejor mañana» sustituye el día. «Cualquier película» quita el título. Conservar el resto y la cantidad. «Ver todo» limpia día, horario y película. Si una preferencia es ambigua, aclarar solo esa parte. Si cambia la función, descartar la selección anterior de butacas.
7. **Límite del triaje.** Buscar o contestar preguntas no aparta plazas. Con un apartado activo, pedir confirmación antes de liberarlo por un cambio. Con un pago en curso, priorizar su estado. «Mi reserva» siempre lleva a la consulta de la compra.

## Qué resultado obtiene

Ejemplos de respuestas de WhatsApp con el reloj y la cartelera anteriores. Los emojis acompañan texto y pueden omitirse sin perder información.

| Mensaje del cliente | Respuesta de WhatsApp |
| --- | --- |
| «Quiero ver la ultima señal» | 🎬 *La última señal* · 18 dic a las 20:30. El 19 dic a las 15:30 o 18:00. ¿Qué función prefieres? |
| «Mañana entre las 6 y las 9 de la noche» | 🕒 El 19 dic tienes *La última señal* a las 18:00 y *La última ola* a las 20:30. ¿Cuál eliges? |
| «Mañana por la tarde quiero ver La última ola» | 🎬 El 19 dic no hay funciones de *La última ola* por la tarde. ¿Quieres ver otros horarios de ese día? |
| «Dos entradas para mañana, para La última» | 🎬 Para buscar dos entradas el 19 dic, ¿te refieres a *La última señal* o a *La última ola*? |

### Recorrido de compra

> **Cliente** · Dos para la ultima señal hoy después de las 7 de la noche.
>
> **Agente** · 🎬 *La última señal* · 18 dic, 20:30 en Lima · Sala 1. Dos entradas por S/ 40,00. ¿Eliges esta función?
>
> **Cliente** · Sí.
>
> **Agente** · 💺 Elige tu primera butaca. Cada entrada cuesta S/ 20,00.
>
> **Cliente** · B2.
>
> **Agente** · Elegiste B2. ¿Qué otra butaca prefieres?
>
> **Cliente** · B3.
>
> **Agente** · 🎟️ *La última señal* · 18 dic · 20:30, Lima · Sala 1 · B2 y B3. Total S/ 40,00. Las guardo hasta las 17:10 de Lima. ¿Pagar, cambiar o cancelar?
>
> **Cliente** · Pagar.
>
> **Agente** · 💳 Pago de prueba por S/ 40,00. Abre «Pagar» en WhatsApp.
>
> **Tras la aprobación verificada** · ✅ Reserva de prueba confirmada · CN-7K3M · Sala 1 · B2 y B3 · 18 dic · 20:30, Lima · S/ 40,00. Escribe «mi reserva» para consultarla.

Si sigue pendiente, el agente informa «⏳ Aún estamos verificando tu pago. Consulta el estado aquí. No vuelvas a pagar». Una incidencia incluye una referencia para revisión y nunca equivale a una entrada.

## Qué debe respetar

El [objetivo acordado](../constitution.md) exige Brain Studio y pago por WhatsApp. El checkout debe abrirse dentro de la aplicación y la confirmación debe volver al chat. Un navegador externo se registra como cumplimiento parcial. El contacto que originó la reserva es el único que puede consultarla. Un mensaje del comprador nunca acredita un pago.

## Cómo lo demuestra

Ejecutar los casos C01 a C22 con inventario reiniciado y reloj controlado. Para C13 a C22 comparar funciones ofrecidas, preguntas y datos conservados tras cada mensaje. Conservar por caso la versión del flujo, las acciones, el resultado esperado y observado, referencias sustitutas y el estado final de las butacas. Para C01 y la ruta de rechazo de C07 se requiere WhatsApp real en entorno de prueba, con captura depurada del checkout y del regreso al chat. Las pruebas controladas de concurrencia, demoras y fallos se identifican como tales. Si falta evidencia del canal, la fase sigue abierta.

## Comportamiento

- Con la función elegida, el comprador indica la cantidad si aún falta y selecciona una butaca cada vez. El agente vuelve a comprobar la selección completa y aparta todas juntas o ninguna. El plazo propuesto es de 10 minutos desde ese instante, limitado por el inicio de la función. Consultar no lo amplía.
- «Cambiar» libera la selección previa antes de volver a elegir. «Cancelar» libera y cierra. Tras solicitar el pago se ofrece consultar, sin abrir una segunda compra mientras haya un resultado incierto.
- Manda el instante en que la reserva puede confirmarse con evidencia verificada, antes del vencimiento. Al llegar la hora límite se liberan las butacas sin confirmar. Una aprobación recibida tarde requiere atención aunque el proveedor la feche antes.
- Con resultado incierto, el bloqueo de nuevas compras se limita a ese comprador y función. Al primer vencimiento sin resultado se abre una incidencia. Una consulta oficial o una revisión del operador con evidencia del proveedor puede resolverla. El rechazo definitivo o la ausencia comprobada de cargo permiten reintentar. Si hubo cobro tardío, se informa al titular y se espera resolución documentada antes de permitir otro pago. El mero paso del tiempo no demuestra que el cargo falló.
- Si la respuesta es ambigua, el agente pide elegir entre opciones disponibles. Si falla el servicio, informa del problema y ofrece recuperar el estado sin duplicar la orden.

## Criterios de aceptación

| Caso | Situación y acción | Resultado observable |
| --- | --- | --- |
| C01 | Se reproduce el ejemplo con B2 y B3 y pago aprobado dentro del plazo. | Un cobro de prueba por PEN 40,00 dentro de WhatsApp, una referencia y dos butacas confirmadas. |
| C02 | Se elige solo A1 para las 18:00. | El resumen muestra PEN 20,00. A1 sigue libre para las 20:30. |
| C03 | Dos contactos compiten por B2. Uno solicita además B3. | Solo uno obtiene B2. Si pierde la pareja, B3 queda libre. El perdedor ve alternativas sin botón de pago. |
| C04 | La función está llena o se pide una tercera butaca, una inexistente o dos veces la misma. | El agente explica el límite o propone otra función. No cobra ni retiene una selección inválida. |
| C05 | Antes de pagar se cambia o cancela la selección. | Se liberan las butacas anteriores y se invalida el resumen antiguo. Cancelar no crea cobros. |
| C06 | Se envía el botón o el comprador afirma que pagó. El resultado sigue pendiente. | No se emite entrada. Al consultar se informa del estado sin generar otro cobro. |
| C07 | El proveedor rechaza definitivamente el pago o se pierde su respuesta. | El rechazo libera las butacas y permite empezar de nuevo. Ante incertidumbre solo se ofrece consultar o revisar. |
| C08 | Se repite la solicitud de pago y luego llega dos veces la misma aprobación. | Una sola orden y una confirmación. «Mi reserva» devuelve el mismo código, incluso tras reabrir el chat. |
| C09 | El proveedor aprueba a las 17:09. La evidencia se verifica a las 17:10 exactas o a las 17:11, con B2 ya reasignada en el segundo caso. | El primero recibe referencia de revisión, sin entrada. La nueva selección permanece intacta. |
| C10 | Falta una referencia, la moneda o el total no corresponden, o se intenta usar un pago ajeno. | La reserva no se confirma. Se registra una incidencia sin exponer datos de otra compra. |
| C11 | Otro contacto proporciona una referencia válida o intenta cancelar la reserva ajena. | Respuesta genérica sin datos de la compra. El titular conserva su reserva. |
| C12 | Se pierde el chat antes de pedir el cobro, o una operación incierta llega al vencimiento. | Se recupera el mismo plazo y al vencer se libera el asiento. Sin orden se puede volver a elegir. Con orden incierta se abre incidencia y se permite reintentar al comprobar que no hubo cargo. |
| C13 | «Quiero ver la ultima senal» sin fecha ni hora. | Solo F2, F3 y F4, agrupadas por día. No vuelve a preguntar el título ni presupone que sea hoy. |
| C14 | «Mañana entre las 6 y las 9 de la noche» sin película. | Solo F4 y F5, con sus títulos. Si después dice «la de las 20:30», se elige F5. |
| C15 | «Dos para la ultima señal hoy después de las 7 de la noche». | Solo F2. Recuerda las dos entradas y espera confirmación. Si solo queda una plaza, no ofrece F2 para dos. |
| C16 | Saludo sin preferencias seguido de «no sé, muéstrame todo». | Una invitación breve y después F1 a F5 ordenadas. Si F1 ya empezó o se agotó, se omite. |
| C17 | «Mañana por la tarde quiero ver La última ola» y después «sí, otros horarios». | Primero informa que no hay coincidencia y pregunta si cambia la hora. Solo tras el sí ofrece F5. |
| C18 | «Dos para La última señal hoy por la noche», «mejor mañana», «cualquier película». | Resultados sucesivos F2, F4 y F4 más F5. Mantiene dos entradas y no aparta butacas. |
| C19 | «Dos para mañana, para La última», seguido de «señal». | Aclara solo el título y muestra F3 y F4. En otra búsqueda, «a las 8» requiere precisar mañana o noche, sin seleccionar las 20:30. |
| C20 | Consultas separadas para el 19 dic por la tarde, desde las 18:00, después de las 18:00 y entre las 15:30 y las 18:00. | Tarde → F3. Desde las 18:00 → F4 y F5. Después de las 18:00 → F5. Intervalo cerrado → F3 y F4. «Mañana por la mañana» busca el 19 desde las 06:00 hasta antes del mediodía, sin coincidencias. |
| C21 | Se cambia la búsqueda con B2 y B3 ya apartadas o con un cobro en curso. | El apartado se conserva hasta confirmar el cambio. También se rechazan botones de una lista anterior aunque se repitan los filtros al actualizar cupos. Con cobro en curso se consulta sin iniciar otro. |
| C22 | Se leen los mensajes de búsqueda, resumen, espera y éxito sin sus emojis. | La película, la fecha, el horario, el importe y el estado siguen claros donde correspondan. Solo un pago verificado permite un mensaje de éxito. |

## Clarificaciones

### 13 de diciembre de 2026 · Agente nativo de Brain Studio

El usuario confirmó la división de responsabilidades y pidió incorporar el bloque de agente desde la interfaz. En «Probar» el comprador podrá describir una salida al cine en sus propias palabras, pedir una sugerencia o precisar una preferencia. El agente interpreta la conversación de búsqueda. El sistema comprueba las opciones, muestra los datos de venta y exige la elección del comprador. Se mantienen las garantías de C01–C22.

| Caso | Situación y acción | Resultado observable |
| --- | --- | --- |
| C23 | Dos personas piden una recomendación para mañana al salir de la oficina después de las 19:00. | Con la cartelera de referencia y cupo suficiente se ofrece La última ola, día 19 a las 20:30, por S/ 40,00. El agente nativo participa en la interpretación. No se reserva nada. |
| C24 | La persona pide una sugerencia con una preferencia ambigua o una película que no existe. | Se aclara la preferencia o se ofrecen alternativas verificadas. No se inventan géneros, argumentos, funciones ni disponibilidad. |
| C25 | Hay una selección, un apartado, un reintento, una consulta de reserva o un pago. | La gestión de butacas, importes, vencimientos y comprobantes sigue las reglas de la demo. La respuesta del modelo no puede ordenar operaciones. |
| C26 | El agente falla, expira o devuelve información inválida. | Se conserva la vía de búsqueda por reglas o se pide precisión sin efectos sobre inventario o pagos. |

Las recomendaciones de esta etapa se limitan a la cartelera y las preferencias de la conversación. Se excluyen los perfiles de gustos, el uso de historiales de otros clientes, las credenciales externas de IA, los cargos y la publicación comercial. La prueba se limita al simulador integrado por la incidencia de WhatsApp.

El 12 de diciembre de 2026 el usuario aprobó el [plan de fase 1](../plans/reserva-cine-whatsapp.md) con triaje de día, horario y película, emojis opcionales en WhatsApp y ejecución interactiva. Confirmó las suposiciones de la demo y el uso exclusivo de pagos de prueba.

Se usarán dos películas, cinco funciones en dos días, el horario de Lima, preferencias acumulativas y precios en PEN. El apartado de diez minutos exige verificar que la duración del botón sea compatible.

## T008-F9 · Unión de la V2 con Mercado Pago en DEMO

El 13 de diciembre de 2026 el usuario aprobó integrar ambos flujos en la V2 oculta en la rama actual, con ejecución autónoma y revisión antes de fusionar. El [ensayo de QA](../../ftd/prueba-pago-nativo-jelou.md) es la referencia de apertura del formulario.

- C27. Tras elegir una o dos plazas, «pagar» inicia una sola orden de prueba por el importe del apartado. El chat presenta el enlace de Jelou, también si falta el botón. Consultar o repetir no emite otra orden.
- C28. El plazo del inventario sigue siendo de diez minutos como máximo aunque el botón de QA dure treinta. Informar al comprador. Una respuesta incierta, tardía o sin correspondencia queda en revisión y jamás confirma las plazas. El usuario no puede resolver el pago por texto.
- C29. Probar primero sin llamadas al modelo con resultados de pasarela controlados y validar el grafo unido. Solo tras la unión, usar como máximo una invocación real del agente en el simulador. Conservar QA, el flujo por defecto y el canal físico sin cambios. Quedan fuera la producción, los datos reales y la fusión automática.

## Puntos que siguen abiertos

### Validación pendiente de integración · obligatoria en la fase 1

Probar en un canal aislado que el pago se abre dentro de WhatsApp. C01 exige comprobar una aprobación del proveedor y una única reserva confirmada. C07 exige comprobar un rechazo que libere las butacas y simular una interrupción que evite un segundo cobro. Guardar evidencia depurada. Sin estas pruebas, la fase 1 sigue abierta.

### Alcance futuro · fuera de la fase 1

Elegir el país de operación comercial, activar cobros reales, procesar devoluciones y organizar soporte humano requieren otra revisión. La demo en Perú no compromete esas decisiones. En esta fase se registran incidencias de prueba.

## Ampliación aprobada el 14 de diciembre de 2026 · C30–C35

El usuario aprobó las trece etapas conversacionales y el orden P0 a P3 en la V2 oculta. En el ejemplo de referencia, «A3 y A4» selecciona ambas butacas o explica el conflicto de forma útil. Se mantienen el máximo de dos entradas, diez minutos, titularidad, pago DEMO y revisión de operaciones tardías. El comprador puede seguir el proceso sin IA.

- C30. Interpretar la notificación nativa, verificar orden, importe, procedencia y vigencia, y evitar la emisión duplicada.
- C31. Aceptar una o dos butacas, corregir, mostrar la sala y proponer asientos por preferencia sin apartarlos hasta la elección.
- C32. Admitir saludos, errores, confirmaciones, preguntas, cambios y navegación contextual. Conservar y aclarar filtros, cantidades y horas.
- C33. Ampliar el catálogo con Avengers Endgame, Star Wars, Jurassic Park y dos películas populares. Ofrecer datos, filtros y recomendaciones pertinentes.
- C34. Encauzar únicamente solicitudes complejas al bloque nativo, validar su respuesta, reutilizarla y limitar a tres consultas por sesión. No enviar datos de pago.
- C35. Consultar la reserva, recuperar comprobante QR ficticio solo tras confirmación y ofrecer ayuda posventa.

Se verificará con pruebas locales y de integración determinísticas antes de un máximo de un turno real con IA. Fuera de alcance quedan cobros reales, entradas válidas, canal físico, fusión y cambios del flujo por defecto.

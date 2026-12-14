---
type: plan
title: Triaje y reserva de cine en WhatsApp
description: Diseño técnico y pruebas de la fase 1 en Brain Studio.
tags: [sdd, plan, cine, whatsapp]
timestamp: 2026-12-12T19:10:00Z
topic: sdd
slug: reserva-cine-whatsapp
status: approved
approved: 2026-12-12
---

# Fase 1 · De una frase a una reserva de cine

[Especificación](../specs/reserva-cine-whatsapp.md) · [Constitución](../constitution.md) · [Diagrama de secuencia](../../stack/arquitectura.md)

**Plan aprobado el 12 de diciembre de 2026.** La fase 1 incluye el triaje previo y el pago de prueba. La ejecución es interactiva, con revisión de cada etapa.

## 0. Restricciones globales

- Calcular el total con precios del catálogo y unidades monetarias menores enteras. Exigir coincidencia de importe, moneda, orden y operación aprobada antes de emitir una entrada.
- Al repetir una solicitud con igual clave y contenido, conservar la misma referencia y devolver su estado actual. Nunca volver a conceder un permiso de envío ni repetir efectos. Rechazar la misma clave con contenido distinto.
- Mostrar función, zona horaria, butacas, total y vencimiento en texto antes del pago. Permitir consultar el estado sin depender de imágenes o color. Los emojis son opcionales solo en el texto de WhatsApp y nunca sustituyen información.
- Autenticar las operaciones y verificar el titular en cada lectura o cambio. Mantener claves en secretos del entorno. Excluir datos de tarjeta, enlaces activos, teléfonos, correos y tokens de Git y evidencias.
- Separar datos de prueba y producción. Cualquier cobro real o publicación externa requiere aprobación expresa y un procedimiento de reversión.
- Integrar por PR a `main`. Usar commits sin emojis, con autoría de la persona responsable y sin atribución automática a IA. Exigir revisión humana en las áreas de [REVIEW.md](../../../../REVIEW.md).

## 1. Contexto y alcance

El primer mensaje puede resolver varias preguntas a la vez. Para C13–C22, antes de pedir datos hay que comprobar qué preferencias expresó la persona y si ya puede elegir una función. El servicio de reservas mantiene las garantías de C01–C12 desde la selección hasta el pago.

La [cartelera de prueba](../specs/reserva-cine-whatsapp.md#cartelera-de-referencia) permite contrastar dos títulos, dos fechas y cinco funciones. Cada función tiene ocho butacas. Se aceptan una o dos por compra. No hay recomendaciones personalizadas, planos de sala, cobros reales ni publicación comercial.

## 2. Arquitectura

```text
WhatsApp (externo)
    ↕ mensajes y botones
Brain Studio (externo, flujo del proyecto)
    ├─ agente → intención, filtros explícitos y correcciones
    ├─ flujo → contexto por contacto, aclaraciones, opciones y confirmación
    ├─ nodo API ↔ servicio de reservas (interno) ↔ PostgreSQL (interno)
    └─ nodo Pagos ↔ Mercado Pago de prueba (externo)
```

**Decisión central.** El agente interpreta lo que la persona pide. El servicio decide qué funciones cumplen esas condiciones. Separarlos permite comprobar resultados exactos aun cuando el usuario escribe «la ultima senal» o «después de las siete de la noche». Las sugerencias del modelo nunca crean funciones, reservas ni importes.

Usar TypeScript estricto, Node.js 24 y npm para el servicio. El [registro de fuentes](../../stack/jelou.md) indica qué comprobar en Brain Studio antes de configurar canales y pagos.

## 3. Interfaces y contratos

| Operación | Entrada | Salida y límite |
| --- | --- | --- |
| Interpretar turno | Texto o selección y contexto vigente del contacto | Intención y cambios por campo. Distinguir conservar, sustituir y borrar. Una duda incluye el campo y las interpretaciones posibles. |
| Buscar funciones | Día de sala, título, intervalo de inicio y cantidad opcionales | Lista ordenada por inicio y código, vacía si no coincide nada. Un error del catálogo devuelve un aviso de reintento, jamás una cartelera vacía inventada. |
| Presentar resultados | Filtros vigentes, funciones y versión de búsqueda | Texto breve por día y opciones identificables. Para una coincidencia se pide confirmación. Con varias se admite el nombre, ordinal o la hora si identifican una sola opción. |
| Elegir función | Contacto, versión, opción vigente y cantidad si se conoce | Actualizar disponibilidad. Solicitar únicamente la cantidad que falte. Si cambia el cupo, volver a buscar sin perder preferencias. |
| Apartar, cobrar y consultar | Titular, función, butacas y clave de solicitud. Para confirmar, resultado autenticado del proveedor. | Aplicar los [contratos de reserva y pago](../../stack/arquitectura.md#contratos-propuestos). Separar órdenes inciertas de rechazos y pagos verificados. |

### Reglas para interpretar el texto

- Resolver fechas relativas en `America/Lima` en el turno que las introduce. Guardar la fecha concreta. Al cambiar el día natural, reevaluar vigencia sin desplazar automáticamente lo elegido. No usar la hora del dispositivo.
- Comparar títulos sin distinguir mayúsculas ni tildes. Dar prioridad al título exacto y luego a un fragmento inequívoco. Admitir la variante «senal» de la cartelera ficticia. Con dos candidatos plausibles, pedir el título y retener el resto. Sin coincidencia, ofrecer revisar el texto.
- Comparar el inicio local en minutos. Usar las franjas y extremos de la [especificación](../specs/reserva-cine-whatsapp.md#cómo-acotar). Si el intervalo está invertido o una hora como «las 8» carece de contexto, pedir precisión antes de buscar. No convertir una hora exacta en una franja.
- Mostrar las funciones futuras con cupo para la cantidad indicada, o con al menos una plaza si todavía se desconoce. Si faltan preferencias y ya hay coincidencias, mostrarlas directamente. Si solo hay un saludo, invitar a indicar preferencias o explorar.
- Un «sí» responde a la pregunta pendiente del turno vigente. Aceptar ver otros horarios retira solo la hora. Confirmar una función conduce a las butacas. Ningún «sí» emitido durante la búsqueda inicia un pago.

## 4. Datos y recorrido

**Contexto temporal.** Separar cada búsqueda por canal y contacto. Mantener fecha, película, intervalo con extremos inclusivos o exclusivos, cantidad, pregunta pendiente, versión y opciones ofrecidas. Asignar un identificador nuevo a cada lista, incluso al actualizar el cupo sin cambiar filtros o al reiniciar. Aceptar solo opciones asociadas al contacto, la lista vigente y la pregunta pendiente. Descartar selecciones inválidas. Una búsqueda nueva empieza vacía. No guardar la conversación completa en el inventario.

**Estado persistente.** Una película tiene funciones y cada función su propio inventario. La reserva vincula titular, plazas, total, moneda y vencimiento. Un intento de pago pertenece a una reserva y una operación verificada solo puede acreditarse una vez. Crear esquema y datos de prueba aislados, sin migrar datos reales.

**Ejemplo de refinamiento.** Con el reloj de referencia, «dos para La última señal hoy por la noche» devuelve F2. «Mejor mañana» devuelve F4. «Cualquier película» permite F4 y F5. «La de las 20:30» elige F5. La cantidad sigue en dos. Solo al elegir ambas butacas se intenta apartarlas en una transacción.

**Cambios posteriores.** Antes de apartar se puede volver a buscar. Con un apartado vigente se requiere autorización para liberarlo. Con un cobro en curso, recuperar su estado antes de permitir otro intento. Un pago tardío abre una incidencia sin desplazar al titular actual.

## 5. Estrategia de pruebas

Cada fila precisa el resultado observable. Usar el [catálogo F1–F5](../specs/reserva-cine-whatsapp.md#cartelera-de-referencia) y los [casos completos](../specs/reserva-cine-whatsapp.md#criterios-de-aceptación). Conservar entradas ficticias, preferencias antes y después, identificadores ofrecidos y siguiente acción. Comparar el contenido, sin exigir una frase literal.

| Caso | Nivel y datos | Qué debe observarse |
| --- | --- | --- |
| C13 | Conversación y catálogo fijo | El título sin fecha recupera F2, F3 y F4 agrupadas por día. |
| C14 | Conversación con dos turnos | Una franja ofrece F4 y F5. La hora posterior identifica F5. |
| C15 | Contrato con cupo de dos y luego uno | F2 aparece solo con dos plazas. Se conserva la cantidad. |
| C16 | Conversación con reloj controlado | Explorar devuelve la cartelera cronológica. Ocultar funciones iniciadas o agotadas. |
| C17 | Conversación sin resultados | Mantener filtros hasta obtener permiso. Quitar solo la hora y ofrecer F5. |
| C18 | Conversación con correcciones | F2, luego F4 y por último F4 y F5. Mantener dos entradas. |
| C19 | Interpretación y diálogo | Aclarar el título y la hora ambigua por separado. No redondear la hora. |
| C20 | Pruebas unitarias de intervalos locales | Distinguir tarde, noche, hora inclusiva, hora exclusiva y fecha relativa. |
| C21 | Integración con reserva y pago controlado | No liberar sin confirmar, no aceptar opciones antiguas ni crear otra orden. |
| C22 | Revisión de mensajes de WhatsApp | Retirar emojis conserva cada dato y acción. Éxito y espera siguen siendo distinguibles. |
| C01, C07 | WhatsApp y pasarela de prueba, más fallo de red simulado | Ver el pago integrado, la confirmación de PEN 40,00 y el rechazo en el dispositivo. Al perder respuesta no crear otro cobro. |
| C02, C04 | Integración con inventario de prueba | Separar funciones y rechazar selecciones inválidas o sin cupo. |
| C03 | Dos conexiones independientes a PostgreSQL | Una sola venta posible de B2, sin retención parcial de B3. |
| C05, C12 | Integración con reloj controlado | Liberar por cambio, cancelación o vencimiento. Recuperar un apartado sin extenderlo. |
| C06, C08 | Contrato con eventos simulados y repetidos | Ninguna confirmación por envío, una sola orden y el mismo código al repetir el éxito. |
| C09, C10 | Integración con evidencias de pago controladas | Pago tardío o incoherente deja incidencia y no reasigna plazas. |
| C11 | Integración con dos titulares | Consultar o cancelar una reserva ajena no revela datos ni altera el inventario. |

Probar los filtros con entradas estructuradas y luego con los textos de WhatsApp en el agente. Conservar evidencia independiente de ambas pruebas. Medir el percentil 95 en 100 consultas de disponibilidad con 10 clientes simultáneos. Objetivo de hasta 1 segundo para el servicio. Documentar fallos y entorno. Los resultados simulados no acreditan C01.

## 6. Secuencia y dependencias

| Etapa | Depende de | Evidencia para revisar |
| --- | --- | --- |
| 1. Preparar catálogo y contratos | Aprobación del plan | Versiones fijadas, verificación de tipos y pruebas operativas. F1 a F5 reproducibles. |
| 2. Probar triaje y mensajes | 1 | Transcripciones de C13 a C20 y C22. Comprobar que buscar no aparta y que una consulta fallida se puede repetir. |
| 3. Probar disponibilidad y apartados | 1, en paralelo con 2 si se autoriza | C02 a C05, C11 y C12 sin orden, con inventario independiente y prueba concurrente. |
| 4. Verificar canal y nodo de pagos | Entorno aislado y permiso para las pruebas externas | Evidencia del checkout, aprobación, rechazo, metadatos y vencimiento. Puede adelantarse sin depender del servicio. |
| 5. Integrar cobro y recuperación | 2, 3 y 4 | C06 a C10, C12 con orden incierta y C21. Comprobar repetición, fallos, cambios y expiración. |
| 6. Demostrar la compra | 5 | C01 en WhatsApp, rechazo de C07 y matriz C01–C22 con versiones, evidencia depurada y resultados. |

Trabajar en una rama de desarrollo independiente y revisar cada entrega antes de avanzar. Solicitar autorización antes de publicar flujos, conectar cuentas o enviar mensajes de prueba.

### Extensión aprobada el 13 de diciembre de 2026 · Demo con inventario compartido

La segunda demo conservará el triaje en Brain Studio. Un nodo API invocará una función protegida de Jelou. PostgreSQL en Supabase Free será la única autoridad sobre las butacas. Se dará prioridad a reutilizar las transacciones del servicio con `pg`. Si el entorno alojado impide la conexión directa, evaluar una llamada HTTPS a una función SQL transaccional por operación. Nunca dividir un apartado entre llamadas independientes.

Secuencia aprobada para revisión por subetapa. 5.1 comprueba compatibilidad local. 5.2 prepara Supabase Free aislado. 5.3 adapta el servicio. 5.4 persiste el pago ficticio. 5.5 conecta una demo V2 separada. 5.6 comprueba el recorrido y la concurrencia. El usuario autorizó continuar en ramas sucesivas con PR en borrador, desplegar solo en V2, usar una credencial restringida y aplicar la migración de pago ficticio en Supabase Free. Restaurar los permisos temporales al terminar. T007 y la acreditación real de T008 permanecen abiertos.

**T008-F4 · Subetapa 5.4.** Depende de T008-F3. C05, C09, C11 y C12 en simulación. El titular pasa de apartado a pago ficticio pendiente y obtiene una sola resolución. Aprobar conserva ambas butacas y produce un comprobante de prueba estable. Rechazar o vencer libera las plazas. Se verifica el tiempo después de esperar por los bloqueos. No se contacta con el proveedor.

**Comprobación.** Ejercitar la firma del simulador desde Brain Studio y separarla del canal físico. Probar titular ajeno, reintentos, estados terminales y una disputa durante el vencimiento con PostgreSQL. Revisar las políticas y la migración antes de aplicarla en el proyecto gratuito.

**T008-F5 · Subetapa 5.5.** Conectar solo el flujo oculto V2 al servicio protegido. Conservar triaje por texto, selección, cambio, cancelación, consulta y pago ficticio. Las credenciales de inventario permanecen en la función. Verificar la identidad en cada turno.

**T008-F6 · Subetapa 5.6.** Verificar el recorrido en el simulador, la persistencia en el inventario y la concurrencia. Registrar alcance y limitaciones, cerrar el acceso de edición temporal y entregar instrucciones reproducibles.

### T008-F7 · Agente de cartelera en la V2 oculta

Se concreta la responsabilidad conversacional de los apartados 2 y 3 con el [bloque AI Agent de Jelou](https://docs.jelou.ai/guides/nodos/ai-agent). Configurarlo en el lienzo, sin herramientas de escritura. Mantener el flujo predeterminado, el origen de la firma, la función y sus permisos. El nodo de IA interpreta las consultas libres y sugiere preferencias. El código solo admite campos de búsqueda acotados. La cartelera y los textos de reserva proceden del recorrido validado de V2. El agente no recibe claves ni referencias privadas como parte de sus instrucciones.

1. **C23 y C24.** Probar el contrato de interpretación con entradas sintéticas, una duda y la búsqueda por horario. Contrastar las opciones con la cartelera. La propuesta nunca selecciona una función por el usuario.
2. **C25 y C26.** Verificar exclusión de operaciones sensibles y rechazo de una sugerencia mal formada o antigua. Comprobar la salida de error y expiración. Preservar las reglas de la V2 en ausencia de IA.
3. **Comprobación alojada.** Revisar el grafo exportado, ejecutar «Probar» dentro del límite autorizado y comprobar la traza del agente. Conservar solo evidencia depurada. Ante una regresión, restaurar los enlaces y el código de la copia privada de la V2, sin tocar inventario, secretos ni otros flujos.

## 7. Riesgos y decisiones pendientes

| Prioridad | Señal e impacto | Respuesta |
| --- | --- | --- |
| 1 | El canal abre un navegador externo o faltan datos fiables del cobro. No se puede acreditar C01. | Comprobarlo en la etapa 4. Si falta evidencia, mantener la incidencia y no confirmar automáticamente. |
| 2 | El checkout dura más que el apartado de diez minutos. Un cliente podría pagar tarde. | Contrastar vencimientos antes de enviar el botón. No iniciar el cobro si la ventana no es compatible. |
| 3 | Una opción vieja o dos compradores disputan una butaca. | Validar versión de búsqueda y titular. Volver a comprobar inventario al apartar el conjunto. |
| 4 | El agente completa datos ausentes o interpreta «mañana» como una franja. | Probar cada modificación por separado y contrastar los resultados exactos con C13–C20. |

**Validación obligatoria de la fase 1.** Antes de integrar, confirmar el espacio aislado, el canal, PEN y el vencimiento disponible. Para cerrar C01 y C07, demostrar el pago embebido, la aprobación y el rechazo en WhatsApp de prueba. Si hay que revertir una prueba, detener nuevas órdenes, conciliar las pendientes y restaurar la versión anterior del flujo.

**Alcance futuro.** La puesta en producción, la elección del país comercial, los reembolsos reales y la atención operativa se decidirán en una revisión independiente. La demo no mueve dinero.

## Tareas y evidencia

Los riesgos corresponden a las rutas previstas con rsc 4.2.4. Se vuelven a medir con el diff real. La primera entrega abarca T001 y T002. Cada entrega requiere revisión antes de la siguiente. Los identificadores C se refieren a los [criterios de la especificación](../specs/reserva-cine-whatsapp.md#criterios-de-aceptación).

| ID | [P] | Tarea | Comprobación | Depende de | Criterios | Riesgo |
| --- | --- | --- | --- | --- | --- | --- |
| T001 | | Fijar herramientas y escribir las pruebas del catálogo | Con el contrato vacío, `npm test` falla por resultados distintos de F1–F5, sin fallos de carga. | — | C13–C20 | 1 |
| T002 | | Implementar la consulta de cartelera | `npm run verify` pasa y `npm run demo` muestra las cinco funciones en orden con ocho plazas iniciales. | T001 | C02, C04, C13–C20 | 1 |
| T003 | | Probar e interpretar preferencias acumulativas | Reproducir los mensajes C13–C20 en orden. Contrastar IDs, preguntas, correcciones y cantidades. | T002 | C13–C20 | 1 |
| T004 | | Presentar resultados y elecciones vigentes | Ver que una lista anterior se rechaza, que un cambio no aparta y que los mensajes sin emojis conservan su significado. | T003 | C14, C17, C21, C22 | 1 |
| T005 | | Modelar inventario, apartados y vencimiento | Ejecutar dos conexiones de prueba a PostgreSQL contra B2. Solo una puede retenerla y nunca queda B3 retenida parcialmente. Comprobar cambio, cancelación y caducidad sin orden. | T002 | C02–C05, C12 | 2 |
| T006 | | Autenticar al titular del apartado | Repetir con otro contacto una consulta y una cancelación. No obtiene datos ni altera el apartado. | T005 | C11 | 2 |
| T007 | | Validar el canal aislado con autorización | Capturar sin datos sensibles el checkout en WhatsApp de prueba, vencimiento y respuestas de aprobación y rechazo. | Permiso externo | C01, C07 | 1 |
| T008 | | Integrar la acreditación y recuperación del cobro | Comprobar rechazo, repetición, retraso, referencia incorrecta y pérdida de respuesta. Una sola orden, sin venta ante incertidumbre. | T004, T006, T007 | C01, C06–C10, C12, C21 | 2 |
| T009 | | Cerrar la demostración de fase 1 | Ejecutar la verificación local y contrastar las 22 evidencias, incluido el pago en el dispositivo. Adjuntar medición de disponibilidad, reversión y revisión humana. | T001–T008 | C01–C22 | 1 |

### Interfaces de entrega

**T008-F3 · Subetapa 5.3.** Depende de T008-F1 y T008-F2. C02, C03, C05, C11 y C12 sin orden. Adaptar catálogo, apartado, estado, cambio y cancelación al contrato de Jelou Functions. Verificar el origen y la firma de cada operación antes de adquirir una conexión. Usar el inventario privado por transacción con permisos mínimos, plazo compartido y TLS con verificación de servidor.

**Comprobación.** Validar el paquete aislado con el CLI y probar el manejador con el SDK y PostgreSQL temporal. Rechazar identidad o selección alterada, firma vencida y certificado inválido. Comprobar disputa por dos plazas, recuperación con la misma clave y reversión tras fallo. La prueba alojada queda pendiente de autorización y comprobación del origen real en Brain.

**T008-F2 · Subetapa 5.2.** Depende de T008-F1. C02, C03, C05, C11 y C12 sin orden. Consume el contrato de inventario de T005 y la identidad verificada de T006. Produce una migración transaccional para un proyecto Supabase Free nuevo, con esquema privado, cartelera de referencia y rol de servicio sin inicio de sesión. Reservar el acceso directo al backend. Activar seguridad por fila y limitar las escrituras por columna. Sin cambios de canal o pagos.

**Comprobación.** Probar en PostgreSQL temporal que las cinco funciones y 40 plazas coinciden con la referencia, que el servicio conserva un apartado y bloquea al segundo comprador, y que los roles de la API carecen de acceso. Verificar los límites de escritura y la reversión ante fallo. Antes de aplicar en remoto, comprobar organización gratuita, cupo, destino nuevo y aislamiento. Verificar después datos, permisos y exigencia de conexión cifrada. Distinguir resultados locales de alojados.

**T008-F1 · Subetapa 5.1.** Depende de T005 y T006. C03, C11, C12 sin orden y medición de disponibilidad. Consume el contexto sintético del SDK, `ChannelAuth.sign`, `reservationService` y el clúster efímero de pruebas. Produce un diagnóstico local sin datos personales y una medición reproducible. El cliente no puede elegir el titular en el cuerpo. La identidad por empresa, canal y usuario permanece estable al cambiar la petición. Rechazar identificadores ausentes o inválidos.

**Comprobación.** Validar con el CLI de Jelou, ejecutar el SDK local y comprobar el controlador PostgreSQL, la firma, dos compradores en competencia, la recuperación tras reintento y el aislamiento del titular. Medir 100 consultas con 10 clientes, cero errores y percentil 95 de hasta 1000 ms. Registrar por separado los límites del simulador y las pruebas remotas pendientes. No modificar los flujos actuales ni conectar pagos.

**T008-D · Demo aislada aprobada el 13 de diciembre.** Para probar el recorrido en Studio mientras se resuelve T007, crear «Cine WhatsApp Demo» oculto, sin cambios al predeterminado o al flujo QA. Reutilizar catálogo y triaje, con estado ficticio individual por contacto, sin llamadas a inventario ni proveedor. El apartado dura 10 minutos. Solo tras elegir «pagar» se puede simular aprobación, rechazo o vencimiento. Debe poder recuperarse el comprobante ficticio con «mi reserva». Probar en el chat de «Probar» y verificar que el grafo carece de nodos de cobro y conexiones externas. Esta prueba no cierra T007, la acreditación real de T008 ni los criterios de dispositivo de T009.

- **T001 y T002.** El servicio recibe filtros estructurados opcionales, instantánea de disponibilidad por función y reloj. Devuelve funciones ordenadas, títulos por aclarar, error de entrada o catálogo indisponible. No escribe en el inventario. El contrato no interpreta frases.
- **T003 y T004.** Entrada de texto o botón, contacto y versión. Salida de preferencias, pregunta pendiente y opciones identificadas. La autoridad para validar el cupo sigue en el servicio.
- **T005 y T006.** La identidad verificada limita el acceso a la reserva. El inventario transaccional concede el conjunto de asientos completo o ninguno.
- **T007 y T008.** El nodo emite un resultado que el servicio contrasta con el intento, operación, moneda, importe y vigencia. Un fallo de comprobación impide acreditar.
- **T009.** Matriz de resultados observados, versión de código y flujo, con distinción entre canal real de prueba y simulación.

### T008-F9 · Reserva con Mercado Pago nativo de prueba

Aplicar la aclaración aprobada de C27–C29 sin activar pagos comerciales. Primero, conceder el permiso de emisión únicamente en la transición atómica de apartado a pendiente. Después, adaptar el grafo privado de la V2 con la configuración DEMO de QA. Derivar el importe del inventario, correlacionar el enlace con el intento y reservar las transiciones finales a las salidas oficiales con evidencia suficiente. Ante incertidumbre, informar de revisión. Verificar con datos de prueba, validar y simular el despliegue. Contrastar ambos destinos con las copias anteriores antes de activar. Probar con IA solo tras la integración y una sola vez.

### Carga de revisión

Separar catálogo, conversación, inventario, titularidad, pruebas de canal, cobro y demostración. Para el catálogo se estiman 300–400 líneas manuales en 10–12 archivos, más el archivo de dependencias generado. Revisar por separado el desglose de documentos. Presupuesto de referencia de 400 líneas y 12 archivos por revisión. Tres tareas previstas de nivel 2 requieren panel y decisión humana. Sin ejecución paralela de etapas salvo nueva autorización.

## Ejecución adicional autorizada el 14 de diciembre de 2026

En la rama actual, seguir el orden de prioridades aprobado, con trabajo autónomo y revisión antes de fusionar. Conservar los identificadores históricos de funciones. No guardar eventos sin depurar ni datos de tarjeta.

1. P0 · C30 y C31. Reproducir el formato de aprobación con datos ficticios, verificar límites e identidad, cubrir las dos formas de elegir butacas y las respuestas a errores.
2. P1 · C31 y C32. Probar el mapa, propuestas, correcciones, lectura de fechas y cantidades, retorno y conservación del contexto.
3. P2 · C33 y C34. Añadir funciones a Supabase sin modificar las anteriores, ampliar el bloque AI Agent, diseñar filtros cerrados y verificar con dobles locales.
4. P3 · C35. Generar el comprobante de demostración, validar su lectura y probar posventa y recuperación del titular.
5. Revisar cambios, compilar, probar sin créditos y comprobar la publicación limitada a V2. Solo entonces realizar la prueba única con el modelo. Registrar evidencias, límites y reversión. Mantener la rama sin fusionar.

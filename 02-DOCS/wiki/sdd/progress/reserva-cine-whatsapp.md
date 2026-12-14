# Avance de la fase 1 · Reserva de cine por WhatsApp

## 12 de diciembre de 2026 · Etapa 1 de 6

**Rama** `feat/cine-catalogo` · [Plan aprobado](../plans/reserva-cine-whatsapp.md) · [Matriz de cobertura](../analysis/reserva-cine-whatsapp.md).

- [x] **T001.** Se fijaron las herramientas y se probaron las expectativas frente al catálogo vacío. Fallaron 20 de 22 pruebas por resultados incorrectos, sin errores de importación. Las dos consultas que esperaban cero resultados pasaron.
- [x] **T002.** `npm run verify` ejecutó Biome, compilación estricta y 24 pruebas con éxito. `npm run demo` devolvió F1–F5 ordenadas, cada una con ocho plazas y precio unitario de PEN 20,00.

### Evidencia y revisión

El catálogo consulta datos estructurados. Se comprueban partes de C02, C04 y C13–C20. Ninguna prueba local demuestra el recorrido completo desde el chat. Se usaron las guías de implementación, revisión, verificación y TypeScript de rsc. El análisis de riesgo del catálogo fue nivel 1.

| Revisión | Evidencia | Resolución |
| --- | --- | --- |
| Primera, `56378bd` | 22 pruebas iniciales en verde. La variante de F3 en mayúsculas sin tildes se omitía. Una B2 repetida contaba como dos plazas. | Las pruebas nuevas reprodujeron ambos fallos antes de corregir el código. |
| Segunda, `fc64e81` | Agrupar por la misma clave de título y eliminar plazas repetidas sin alterar la fuente. Sin hallazgos en el nuevo diff. | Pasaron 24 de 24 pruebas y la ejecución compilada con zona horaria de Tokio. La auditoría de npm informó cero vulnerabilidades conocidas. |

### Límites y reversión

Sin base de datos, cuentas, despliegue ni cargos. Para descartar el catálogo basta dejar la rama sin integrar. Si se integra, revertir el PR sin modificar ningún servicio externo.

El PR #3 se integró en `main` con autorización del usuario. Su commit de integración es `f0b1bb7`.

## 12 de diciembre de 2026 · Etapa 2 de 6

**Rama** `feat/cine-triaje` · [Demo y transcripciones](../../stack/triaje.md) · [Pruebas de conversación](../../../../test/triage.test.ts)

- [x] **T003.** C13–C20 se reproducen con la cartelera fija y un reloj de Lima. Se conservan preferencias y aclaraciones entre turnos. Las 16 primeras pruebas de conversación fallaron con la respuesta vacía inicial.
- [x] **T004.** Se verifican los botones vigentes, la separación de sesiones, el reintento, el cambio de cupo y la lectura sin emojis. Las cinco primeras pruebas de mensajes fallaron frente a funciones vacías. C21 cubre aquí las decisiones del chat. En C22 solo se comprueban plantillas con datos sintéticos.

### Evidencia de conversación

| Revisión | Reproducción | Corrección observada |
| --- | --- | --- |
| Primera, `ce02f08` | 99 pruebas en verde. Dos revisiones detectaron 13 casos, 12 distintos, que fallaron al añadir las pruebas. | `8883ebe` resuelve las 12 regresiones, entre ellas cantidad junto a la hora, intervalos pendientes, números de opción, negativas y reintentos. Pasaron 111 pruebas. |
| Segunda, `8883ebe` | Dos combinaciones reproducibles en C18 y C19. Tres pruebas nuevas fallaron al cambiar el orden de cantidad, franja y fecha o corregir la película tras un «no». Se añadió otra para la redacción de una hora sin resultados. | `08d859a` distingue día y franja al aclarar la hora, conserva el resto al rechazar una propuesta y mejora el mensaje sin coincidencias. Pasaron 115 pruebas. |
| Tercera, `08d859a` | Un fallo acotado a la respuesta a una alternativa. Dos pruebas reprodujeron una hora interpretada al revés y una corrección descartada. | `ee752cd` separa el rechazo de la alternativa afirmativa. Se comprobaron siete respuestas distintas y pasaron las 117 pruebas. |

Se revisaron los criterios C18 y C19 ante los fallos sucesivos. Las reglas de datos parciales y correcciones ya cubrían estas combinaciones. Se amplió la demostración sin cambiar lo aprobado. La [decisión](../decisions.md) detalla los ejemplos.

La verificación local con `npm run verify` incluye Biome, TypeScript estricto y 117 pruebas. La ejecución del código compilado con la zona horaria de Tokio dio el mismo resultado. Las transcripciones se contrastaron con la salida de la demo y las plantillas de estados. La [revisión de etapa](../reviews/reserva-cine-whatsapp.md) resume el alcance y la evidencia.

### Límites y reversión de la etapa 2

El intérprete local usa reglas y memoria del proceso. Se comprobó la derivación a consulta y la petición de cambio con estados simulados. Siguen pendientes el control de titularidad y la liberación efectiva de butacas, la integración en Brain Studio y la comprobación del pago. Se puede cerrar el PR o revertir su integración sin migrar datos ni despublicar servicios.

El usuario aprobó el PR #4. El commit `7c446d7` integró el triaje en `main`.

## 12 de diciembre de 2026 · Etapa 3 de 6

**Rama** `codex/cine-apartados` · [Guía de la demo](../../stack/apartados.md) · [Pruebas de integración](../../../../test/reservations.test.ts)

- [x] **T005.** Disponibilidad por función, una o dos plazas en la misma transacción, referencia recuperable, cambio, cancelación y vencimiento sin orden de pago.
- [x] **T006.** Solicitudes firmadas en el adaptador local. Lectura y cambios restringidos al propietario del mismo canal y contacto. Falta acreditar el origen de los eventos de la cuenta real de pruebas.
- [ ] **T007.** Validar en un canal aislado la apertura dentro de WhatsApp y las respuestas del nodo de pagos.
- [ ] **T008 y T009.** Acreditación, recuperación durante el pago y demostración de extremo a extremo.

### Evidencia observada

Los diez escenarios iniciales de PostgreSQL fallaron con el esquema creado y el servicio vacío. También se observaron fallos con las implementaciones vacías del chat y de la firma. Tras las correcciones de la [revisión técnica](../reviews/reserva-cine-whatsapp.md), `npm run verify` pasó Biome, TypeScript estricto y 153 pruebas, sin omisiones.

Se amplió la evidencia de C12 sin modificar el criterio. Cuando se pierde una respuesta, el estado de una operación anterior ya cerrada no resuelve el nuevo intento. La prueba distingue ambos incluso con las mismas butacas. Un vencimiento del intento actual permite explorar de nuevo.

| Caso | Resultado |
| --- | --- |
| C02 | Apartar A1 en F1 por PEN 20,00 no afecta A1 en F2. Una variación a 2515 céntimos por butaca produjo 5030 por dos y se conservó al cambiar el precio. |
| C03 | Se observaron dos conexiones en espera por B2. Ganó la solicitud individual. La de dos plazas recibió alternativas y B3 quedó libre. Un fallo forzado al persistir la clave revirtió las dos asignaciones. |
| C04 | Se rechazaron selecciones vacías, repetidas, inexistentes o de tres plazas. Una función llena devolvió cero opciones. |
| C05 y C21 sin pago | La primera elección de una pareja no retiene nada. Cambiar de día descarta el borrador. El cambio o cancelación de un apartado requiere confirmación en el chat. Repetir una operación sobre la referencia antigua conserva la nueva. |
| C11 | Otra identidad y el mismo contacto en otro canal recibieron la misma respuesta ante referencias ajenas e inexistentes. Se rechazó una solicitud alterada. |
| C12 sin orden | Reabrir el chat recuperó la misma referencia y plazo. Un milisegundo antes del límite seguía vigente. Al llegar al límite se liberó sin ampliar el plazo. Una función que comenzó durante la espera rechazó el apartado. |

**Rendimiento local.** En Windows x64 con Node.js 24.15.0 y PostgreSQL 17.12, `npm run benchmark` midió 100 consultas firmadas con 10 clientes concurrentes. Hubo 0 errores. El percentil 95 fue 140,93 ms y el lote tardó 300,57 ms. Objetivo local de hasta 1000 ms. Incluye la consulta al servicio y excluye el arranque de PostgreSQL, WhatsApp y la pasarela. Es una medición de la cartelera pequeña de prueba.

**Reversión.** Cerrar el PR o revertir su integración. Los comandos de prueba crean su propio clúster y lo eliminan al terminar normalmente. No hay datos de negocio migrados, flujos publicados ni cargos.

El PR #5 se integró en `main` con autorización del usuario. Su commit de integración es `10c3178`.

## 12 de diciembre de 2026 · Etapa 4 de 6 en curso

**Rama** `codex/cine-canal-pruebas` · [Prueba de canal](../../stack/canal-pruebas.md) · [Flujo QA-1](../../../../01-TOOLS/JELOU/README.md).

- [x] La demo local confirmó F2, B2 y B3 por PEN 40,00. A las 17:10 de Lima venció el apartado iniciado a las 17:00. `npm run verify` pasó formato, tipos y 153 pruebas sin omisiones.
- [x] Se configuró Mercado Pago de prueba para Perú y se creó un flujo independiente con cinco mensajes de resultado. Se verificó que «Ocultar workflow» está activado.
- [x] Se verificó un solo tester y el remitente del sandbox. Inicio pasa por una pregunta y un control de texto y memoria. Se observaron ocho conexiones y la cancelación en el simulador. Cinco pruebas fallaron con el script vacío y pasaron tras implementarlo. Pasaron las 158 pruebas tanto en TypeScript como en JavaScript compilado.
- [ ] **T007.** Comprobar en WhatsApp la apertura integrada, el retorno al chat, la aprobación, el rechazo, los metadatos y los vencimientos. C01 y C07 siguen abiertos. Hasta esta revisión solo se probó el chat integrado del editor, sin órdenes ni mensajes externos.

## 13 de diciembre de 2026 · Etapa 5, demo aislada

**Rama** `codex/cine-demo-jelou` · [Guía del simulador](../../../../01-TOOLS/JELOU/README.md).

- [x] **T008-D.** Tras crear la demo vacía se ocultó antes de cargar la lógica. El CLI de Jelou 5.2.0 validó el archivo sin advertencias ni errores. La carga limitada a la demo se autopublicó. El flujo sigue oculto y «Mi primer workflow» sigue predeterminado. Se retiró el permiso temporal de escritura y se comprobaron los cinco permisos originales y su caducidad.
- [x] **Simulador de Brain Studio.** La búsqueda de dos entradas para La última señal hoy por la noche devolvió la función de las 20:30. B2 y B3 por S/ 40,00 dieron un apartado de diez minutos. La aprobación generó una referencia ficticia que se recuperó con «mi reserva». En pruebas independientes, rechazo y vencimiento explícito dejaron la conversación sin apartado. Se volvió al inicio. El límite de diez minutos exactos se verificó con reloj controlado en las pruebas locales.
- [x] **Verificación local.** Pasaron formato, tipos y 177 pruebas con `npm run verify`. Las 177 también pasaron compiladas. La auditoría de dependencias no indicó vulnerabilidades. Se añadieron casos para conservar los filtros y las aclaraciones tras un saludo, invalidar confirmaciones anteriores, explicar por qué una butaca es inválida, consultar una selección parcial y evitar liberar un apartado mientras se simula el pago.
- [x] **Comparación final.** El nodo remoto coincide con el paquete local. En una sesión larga, B2 y la consulta siguiente quedaron sin respuesta. Al reiniciar el simulador, se repitió el recorrido hasta el vencimiento y se verificó la ausencia de apartado. La causa queda sin determinar.

## Decision queue

- [blocking] Q56 — Antes de fusionar la unión con Mercado Pago, revisar los plazos, la correlación de resultados y la política de recuperación en T008-F9. La aprobación de una operación nativa y el rechazo requieren evidencia independiente de la prueba local.

- [blocking] Q55 — Revisar el origen del simulador, la firma y el flujo exportado antes de integrar. Contrastar la comprobación alojada de C18 y C21 y el límite de sesiones documentado en T008-F6.

- [blocking] Q54 — Revisar la migración, la separación del simulador y la operación de vencimiento antes de integrar el pago ficticio. Véanse los resultados de la subetapa 5.4, T008-F4.

**T008-F3 · blocking · Nivel 2 por autenticación.** ¿Integrar tras revisión humana o solicitar ajustes? Recomiendo revisar el [origen firmado](../../../../01-TOOLS/JELOU/README.md#contrato-de-confianza-v1), TLS y los límites de la transacción antes de integrar. Mantener deshabilitado el acceso alojado hasta verificar la identidad real de Brain, la custodia del secreto y la conexión a Supabase con un usuario de aplicación independiente.

**T008-F2 · blocking · Nivel 2 por migración.** ¿Integrar la rama o solicitar ajustes? Revisar permisos, acceso a la API y [reversión](../../stack/postgresdb.md#comprobar-antes-de-conectar) en el PR #9. Recomiendo revisión humana antes de integrar y mantener Jelou desconectado hasta verificar su identidad y la conexión cifrada en 5.3.

**T008-D · Revisión humana antes de integrar, nivel 1.** La tercera ronda identificó una pérdida de contexto al consultar la reserva. Se corrigió y se verificó con pruebas locales y la aclaración de las 20:00 en Studio. Revisar el caso C19 en el PR antes de integrarlo. El [registro de decisiones](../decisions.md) y las [pruebas](../../../../test/cine-demo.test.ts) detallan qué conservar. No se autoriza integración automática.

**T007 y C01/C07 siguen abiertos.** El canal físico no respondió al código del proyecto. La incidencia se gestiona por separado. No repetir pruebas reales por cuenta de la demo ni usar el enlace público como restricción de acceso.

**Integración real de T008.** En la cuenta nueva, el ensayo QA de Mercado Pago requirió 30 minutos frente a los 10 del apartado. Quedó pendiente aclarar el indicador `live_mode` observado en el ensayo de pasarela y validar el vencimiento con evidencia del proveedor antes de conectar el inventario. La simulación de T008-D no acredita pagos ni la entrega de T009.

## 13 de diciembre de 2026 · Subetapa 5.1, compatibilidad local

**T008-F1** · Base `90ca1d3` de la demo. [Guía reproducible](../../../../01-TOOLS/JELOU/README.md#compatibilidad-de-la-demo-v2--solo-local) y [prueba del SDK](../../../../01-TOOLS/JELOU/compatibilidad/prueba.ts).

- **Identidad, C11.** La prueba inicial falló por ausencia de titular. Las siguientes detectaron que se aceptaban el identificador cero y campos de identidad en el cuerpo. Tras la corrección se rechazaron los casos inválidos. Otro usuario, bot o empresa no pudo consultar ni cancelar la reserva.
- **Concurrencia y recuperación, C03 y C12 sin orden.** La reversión restauró B3 tras una interrupción. B2 frente a B2 y B3 produjo un ganador y un conflicto. Con otra petición del mismo titular se recuperaron la referencia y el plazo originales.
- **HTTP local.** Jelou CLI 5.2.0 validó sin advertencias. El servidor devolvió 200 para salud y cuerpo vacío, cargó el controlador y rechazó con 400 un campo de usuario. El contexto carecía de titular válido incluso con cabeceras ficticias. Se detuvo el servidor. El ensayo de base de datos se ejecutó por separado con el SDK de Jelou 1.6.1 y titulares simulados.
- **Disponibilidad.** Windows x64, PostgreSQL 17.12 efímero, `pg` 8.23.1 y Deno 2.9.9. En dos ejecuciones instrumentadas se observaron diez titulares activos simultáneos, 100 consultas por lote, 0 errores y percentiles 95 de 55,05 y 56,31 ms. La referencia independiente en Node.js 24.15.0 dio 48,50 ms. No se comparan velocidades entre runtimes. No se incluye tráfico HTTP, WhatsApp ni conexión alojada.
- **Controles.** Formato, tipos, análisis estático, 177 pruebas de Node y 177 compiladas correctas. Sin vulnerabilidades conocidas en las auditorías de npm y Deno. No se modificaron cuentas, permisos, flujos o cobros. Para revertir la prueba basta con cerrar el PR o revertir su integración.
- **Revisión de nivel 1.** Se confirmaron dos lagunas de las pruebas. Ahora se observan dos sesiones esperando por B2 antes de liberar el bloqueo y se cuentan titulares, lecturas y concurrencia. El lanzador falló sin esas métricas. También rechazó tres variantes en copias temporales que omitían la lectura, usaban un único cliente o evitaban la disputa por B2.
- **Límite de identidad.** El mismo ensayo HTTP en memoria con el runtime del SDK dio contexto inválido con `client` y válido con `user`. Falta comprobar el origen autenticado y la estabilidad de la identidad en Brain, además de la conexión cifrada con Supabase. La prueba local no habilita acceso al inventario desde el canal.

## 13 de diciembre de 2026 · Subetapa 5.2, inventario compartido

**T008-F2** · Base `4e578e2` de la subetapa 5.1. [Migración](../../../../supabase/migrations/20261213210000_cine_demo.sql) y [comprobación de permisos](../../../../test/supabase.test.ts).

- [x] **Prueba local.** Falló sin las cuatro tablas y después con permisos de solo lectura. Tras limitar la escritura por columna, un único comprador obtuvo B2 en F3 y B3 quedó libre. Se comprobaron reintento, cambio, cancelación, rechazo a otro titular, vencimiento exacto y reasignación, además de la reversión ante fallo y el rechazo a repetir la migración.
- [x] **Controles.** Pasaron 179 pruebas en TypeScript y 179 compiladas, formato, tipos y controles locales de Supabase. Auditoría npm sin vulnerabilidades conocidas. PostgreSQL 17.12 ejecutó el SQL. El verificador auxiliar omitió SQLFluff y la consulta externa de estadísticas.
- [x] **Revisión.** Tres rondas, siete observaciones, seis únicas confirmadas y cinco corregidas. Las pruebas detectaron siete regresiones inducidas en memoria. Comprobaron que otro comprador no pudiera tomar B2 un milisegundo antes del vencimiento ni después de una reasignación válida. Queda automatizar la comprobación de `MAINTAIN`. Se verificó por separado en local y en Supabase para las 16 combinaciones de tabla y rol.
- [x] **Proyecto Free.** Se creó una sola instancia Nano, sin facturación. El formulario mostraba São Paulo y la base principal quedó en Oregón. Se verificaron SSL obligatorio después de recargar, sesión SQL cifrada, API de datos desactivada y protección automática por fila. El destino tenía cero tablas públicas y estaban disponibles el esquema y el rol.
- [x] **Lectura remota tras confirmar la transacción.** PostgreSQL 17.12, cuatro tablas con protección por fila, ocho políticas, cinco funciones de Lima a PEN 20 por butaca y 40 plazas libres. Cero reservas y solicitudes. Los tres roles de API carecen de acceso. La consulta de permisos confirmó las escrituras previstas de `cine_runtime`. Las pruebas de reservas se realizaron en local. Falta comprobar la conexión desde Jelou.

## 13 de diciembre de 2026 · Subetapa 5.3, adaptación local del servicio

**T008-F3** · Rama `codex/cine-servicio-jelou` sobre `6559c52` del PR #9. [Adaptador](../../../../01-TOOLS/JELOU/compatibilidad/servicio.ts), [contrato y reproducción](../../../../01-TOOLS/JELOU/README.md#servicio-de-reservas-de-la-demo-v2--prueba-local). Se aplicaron las guías de implementación, revisión, TypeScript, PostgreSQL y Supabase. Revisión de nivel 2 por autenticación.

- [x] **Autorización y contrato.** La prueba inicial devolvió `unavailable` en lugar de `unauthorized`. Tras implementar el control, una petición sin firma, vencida o modificada se rechaza antes de solicitar conexión. Se comprobó un canal ajeno con firma válida para ese canal. En el servidor local de Jelou, la petición sin firma obtuvo HTTP 200 con `kind: "unauthorized"`. El cuerpo con usuario adicional y el comando desconocido obtuvieron 400. OpenAPI describió los cinco comandos. Se detuvo el servidor.
- [x] **Inventario y titular.** En PostgreSQL 17.12 efímero, el servicio consultó cinco funciones. Dos titulares solicitaron B2 y B3 para F2. Uno obtuvo ambas por PEN 40,00 durante diez minutos y el otro recibió conflicto. El reintento conservó referencia y plazo. Se rechazaron la consulta y las dos modificaciones del otro titular. El titular pudo cambiar de apartado y cancelar el siguiente.
- [x] **Permisos y fallos.** El ensayo inicial detectó el rol de inicio, la ruta pública y consultas sin límite. Otro fallo mostró que PostgreSQL puede responder `ROLLBACK` al intentar confirmar. Se verificaron el rol y la ruta locales a cada transacción, la espera por un bloqueo, el plazo acumulado de seis segundos incluida la espera de conexión, la reversión, el descarte de la sesión y la recuperación. Las pruebas de TLS comprobaron cifrado y rechazo por autoridad no confiable y nombre incorrecto al reutilizar el proveedor de conexiones.
- [x] **Controles.** Node 24, 180 pruebas en TypeScript y las mismas 180 compiladas. Formato, análisis estático y tipos correctos. CLI de Jelou 5.2.0 sin advertencias. SDK 1.6.1, Deno 2.9.9 y OpenSSL 3. La sonda independiente de la 5.1 registró 100 consultas, diez clientes simultáneos, cero errores y p95 de 32,16 ms. Ese tiempo excluye la red alojada. Las auditorías de npm y Deno no señalaron vulnerabilidades. Los controles auxiliares pasaron con dos omisiones, SQLFluff y estadísticas de una base externa.
- [x] **Revisión.** Se corrigieron las pruebas del canal firmado, el uso del mismo constructor de conexiones y la exportación del contrato. Otra ronda reforzó los campos obligatorios por comando y la renovación al retirar la autoridad de certificación o cambiar el servidor. Las pruebas detectaron las variantes defectuosas en copias temporales. El cambio supera la referencia de 400 líneas y 12 archivos. Revisar primero el servicio y la transacción, luego las pruebas y la documentación.
- [x] **Cierre de las pruebas.** Tres rondas, siete observaciones y seis únicas, cinco verificadas por revisores y una menor reproducida directamente. Se corrigieron las seis. La última observación motivó probar la sustitución de una CA por otra en la misma conexión con una raíz pública de Node, sin ampliar permisos de Deno. Una variante que solo compara la presencia del certificado falló. Se repitieron ambas integraciones locales con éxito. La última ampliación de pruebas queda para revisión humana junto al PR.
- [ ] **Trayecto alojado.** Verificar identidad estable y autenticada en Brain, custodia de claves, conexión al pool compartido de Supabase y tiempos reales. No se desplegó la función, no se crearon credenciales remotas ni se modificó el proyecto de Jelou. La demo actual sigue independiente. No hay pagos ni emisión de entradas en esta subetapa.

**T008-F4** · Rama `codex/cine-pago-simulado` sobre el PR #10. La nueva migración presupone la de la 5.2 y se ejecuta en una transacción.

- [x] El contrato inicial rechazaba las cuatro operaciones ficticias. La prueba del esquema de Jelou falló por las cuatro variantes ausentes. El servicio comprueba la firma, la compañía y la sesión del tester antes de consultar el inventario. Se rechazan cambios de sesión, referencia, operación y plazo.
- [x] El simulador envió «Hola» al diagnóstico oculto. Studio generó una firma y la función protegida confirmó la identidad de simulación. La identidad del SDK recibida por HTTP solo incluía la compañía. La firma cubre una huella del UUID obtenida en Studio, el origen y el instante, sin teléfono.
- [x] Los ensayos de PostgreSQL verificaron bloqueo de ambas butacas, reloj tras espera, reintentos, un solo comprobante y liberación al rechazar o vencer. La integración del SDK sobre TLS devolvió cinco funciones y un solo ganador en la disputa. El recuento independiente dio tres reservas y una confirmada.
- [ ] Conectar el inventario y probar el recorrido alojado en V2. T007 y T008 reales permanecen pendientes.

### Recuperación de la subetapa 5.4

La sesión interrumpida dejó cuatro archivos con cambios locales. Se recuperaron en `371cdaf` y `76e9b43`. La primera ejecución reprodujo el pago que volvía a confirmarse después de vencer y la aceptación de un pago vencido directamente en PostgreSQL. Con las políticas por fila, el bloqueo de lectura ocultaba resultados ya confirmados.

- [x] **C05, C09 y C12 simulados.** La base comprueba las butacas y el plazo tras adquirir los bloqueos. El servicio alojado usa la hora de PostgreSQL. El reloj de la función solo valida la petición. La lectura de resultados terminales conserva un comprobante y no necesita permiso para modificar la fila.
- [x] **C11.** Otro titular no puede consultar o aprobar el apartado. Una consulta particular puede recuperar su reserva aunque otra función tenga bloqueada una operación vencida. El catálogo comprueba de nuevo el plazo después de esperar.
- [x] **Revisión y evidencia.** Cinco observaciones de la segunda ronda correspondieron a cuatro problemas confirmados. Se corrigieron el doble reloj, la espera entre titulares, la hora obsoleta y la falta de una prueba de persistencia sin competidor. En la tercera ronda se observaron dos problemas. Se añadió una lectura directa del segundo vencimiento antes de cualquier reintento. Dos carteleras concurrentes ahora bloquean primero el pago que vence antes, incluso si se creó después. La revisión de corrección se interrumpió después de informar del caso. La corrección final queda para revisión humana. Pasaron 197 pruebas desde TypeScript y 197 compiladas. Biome, compilación estricta, Deno y validación del paquete de Jelou sin advertencias. El ensayo local cifrado devolvió cinco funciones, un ganador y una sola confirmación. La auditoría de npm no informó vulnerabilidades conocidas.
- [x] **Comprobación previa en Supabase Free.** Antes de la activación se observaron cinco funciones, 40 butacas libres, cero reservas, el rol de servicio sin acceso directo y la ausencia de la columna de pago y del usuario de aplicación. Estos resultados no demuestran todavía una conexión desde Jelou.

**Reversión.** Antes de activar, descartar el borrador. Si se aplicó la migración, mantener desconectado el flujo y revisar una corrección hacia delante. No borrar el inventario ni los resultados de pago.

## 13 de diciembre de 2026 · Subetapa 5.5, conversación de Studio V2

**T008-F5** · Rama `codex/cine-studio-v2` sobre el borrador #11. [Instrucciones de prueba y reversión](../../../../01-TOOLS/JELOU/README.md#conversación-de-studio-v2-con-inventario-compartido).

- [x] **Prueba inicial.** El flujo vacío no cumplió las dos pruebas del grafo. Se agregó un nodo que prepara la petición y otro que presenta el resultado. El inventario recibe una sola operación por turno. La clave de reintento se conserva antes del envío. Se probaron dos sesiones distintas, pérdida de respuesta, conflicto por B2 y B3, pago pendiente, comprobante único y recuperación tras limpiar la memoria.
- [x] **Revisión local.** La consulta de una compra y el cambio de función comparten el reconocimiento de frases con el triaje. Al agotarse la función se propone «ver todo». La prueba del cambio a mañana excluye las 15:30 y 20:30, y exige la función de las 18:00. Una reserva terminal anterior no se confunde con el intento pendiente.
- [x] **C18 y C21.** Al ejecutar los tres mensajes de C18 en V2 se obtuvieron F2, F4 y después F4 con F5. Se conservaron las dos entradas y la franja nocturna. Solo se consultó el catálogo. Con una reserva activa, «Quiero cambiar mi reserva para mañana» pide confirmación. «Quiero una nueva búsqueda» seguida de «sí» limpia los filtros. «No quiero cambiar de función» cierra la confirmación y un «sí» posterior conserva las plazas.
- [x] **Cierre de revisión local.** La tercera ronda sobre `b505a7d` detectó cuatro problemas sin bloqueo. Las pruebas de regresión distinguen «Mi reserva. No quiero cambiar» de «No, mejor mañana» y «No sé, muéstrame todo». Una búsqueda nueva sin preferencias muestra ambos días. Al pedirla «para dos mañana» se descartan los filtros anteriores y se conservan solo los dos datos nuevos. El ajuste posterior al panel queda para revisión humana en Q55.
- [x] **Controles.** Pasaron 211 pruebas de TypeScript y las mismas 211 compiladas. La CLI de Jelou validó el flujo sin advertencias ni errores y la simulación de publicación propuso seis cambios en un único flujo de V2. La activación se ensayó en otra base local con credenciales desechables. El rol de aplicación no pudo leer tablas antes de asumir el rol restringido. Repetir el alta falló sin aplicar cambios.
- [x] **Activación.** Se comprobó la migración y el usuario de aplicación en Supabase. Las pruebas del servicio alojado se describen en T008-F6.

## 13 de diciembre de 2026 · Subetapa 5.6, comprobación de la demo alojada

**T008-F6** · Rama `codex/cine-verificacion-v2` sobre el borrador #12. El ensayo usa la versión `26d744a`, la función de reservas de prueba y la copia oculta Cine WhatsApp Demo V2. La publicación automática de Jelou aplicó seis operaciones en ese único flujo.

- [x] **Activación y cifrado.** El usuario ejecutó la activación en el proyecto gratuito. Se verificaron cinco funciones, 40 plazas libres y ninguna reserva inicial. El usuario de aplicación puede asumir el rol restringido y carece de lectura directa de las funciones. Los dos primeros intentos en Studio devolvieron `unavailable`. La prueba de diagnóstico detectó una autoridad no confiable. Se validó el nombre del pool con TLS 1.3 y se instaló la [autoridad pública del proyecto](../../../../01-TOOLS/JELOU/README.md#certificado-del-inventario-en-jelou) en la función. Se eliminó el archivo temporal de activación.
- [x] **Preferencias y cambio.** Studio mostró F2, después F4 y finalmente F4 y F5 al corregir el día y quitar la película. Se conservaron dos entradas por S/ 40,00. Con B2 y B3 apartadas en F2, «otra función», «Mi reserva. No quiero cambiar» y «sí» conservaron ambas plazas. Con el pago simulado pendiente, «otra función» volvió a mostrar el mismo pago.
- [x] **Liberaciones.** Una consulta agregada en PostgreSQL verificó 38 plazas libres al apartar y 40 tras rechazar. En un segundo recorrido se observaron 38 plazas con el pago pendiente y 40 tras simular el vencimiento. La consulta evalúa el estado de la reserva y su plazo, porque los punteros de las butacas pueden conservar la referencia de una reserva cerrada.
- [x] **Concurrencia y titularidad.** Se inició un ensayo temporal en la función alojada tras simular el vencimiento. Dos titulares sintéticos distintos pidieron simultáneamente B2 y B3 frente a B2 en F1. Se usó el mismo servicio transaccional y el mismo rol restringido. Ganó la pareja. El otro intento recibió conflicto y su consulta de la referencia ajena devolvió `not_found`. Las dos solicitudes tardaron 1,261 segundos en conjunto. Se canceló el apartado ganador. La base registró tres titulares entre este ensayo y el chat, un conflicto, una cancelación, un rechazo y un vencimiento.
- **Límite del simulador.** Dos ventanas del mismo usuario dieron identificadores de ejecución distintos pero recuperaron el mismo apartado. Al enviar B2 simultáneamente, una ventana mostró el aviso de fallo y la otra aceptó B2. Se ensayó por separado la concurrencia del servicio. No se acredita una carrera de extremo a extremo entre dos cuentas de Studio. La prueba de proyecto de la CLI sin identificador compatible fue rechazada por el flujo. No se ampliaron permisos para el probador de la terminal.
- [x] **Servicio definitivo.** Tras retirar el ensayo, Jelou confirmó el mismo manifiesto del paquete de diez archivos validado localmente. En Studio, «Quiero una nueva búsqueda para dos mañana», «sí» y «cartelera» liberaron el apartado anterior y mostraron únicamente los tres horarios del día 19 para dos entradas. PostgreSQL registró el cambio y las 40 plazas libres.
- [x] **Comprobante y persistencia.** Se apartaron A1 y A2 en F2. «Pagar» y «aprobar» generaron un comprobante ficticio por S/ 40,00. Tras reiniciar el simulador, «¿Puedo ver mi reserva?» y otra aprobación devolvieron el mismo comprobante. PostgreSQL mostró una sola reserva confirmada, dos plazas ocupadas por ella, 38 libres, B2 y B3 disponibles y ningún apartado activo pendiente. Se conservan la confirmación y el historial de pruebas.
- [x] **Tiempos.** Desde el envío hasta que apareció la respuesta en Studio, los primeros 15 turnos consecutivos del servicio definitivo tardaron entre 1,751 y 4,139 segundos. La mediana fue de 2,4 segundos. La muestra incluye los cambios de filtro, la confirmación y la recuperación. Incluye la interfaz y la red. No mide el canal físico ni es comparable con la carga local de consultas sin interfaz.
- [x] **Permisos.** La clave de verificación volvió a tener únicamente lectura de flujos, lectura y ejecución de herramientas, lectura de funciones y lectura del marketplace. Se retiraron escritura de flujos, escritura y despliegue de funciones, lectura y escritura de secretos. Al abrir de nuevo la configuración se verificaron esos cinco permisos originales. Después del cambio, «mi reserva» recuperó el mismo comprobante y «nueva búsqueda» dejó el chat preparado para otra prueba.
- [x] **Controles locales.** Pasaron 211 pruebas de TypeScript y las mismas 211 compiladas, el formato y el tipado. La auditoría de npm no informó vulnerabilidades conocidas.

**Alcance pendiente.** T007 sigue abierto para el canal físico. La acreditación de pagos reales de T008 y las pruebas de dispositivo de T009 requieren evidencia aparte. Revisar las fechas antes de volver a demostrar el servicio. Las funciones de esta cartelera empiezan el 18 y el 19 de diciembre de 2026, hora de Lima.

**T008-F7 · Agente nativo en Brain Studio, 13 de diciembre de 2026.** En la rama `codex/cine-agente-studio`, sobre el borrador #13, se instaló la guía `building-agents` y se configuró AI Agent desde el lienzo de Cine WhatsApp Demo V2. La publicación automática solo afectó a la copia oculta. Ver [los pasos de comprobación](../../../../01-TOOLS/JELOU/README.md#agente-de-cartelera-de-la-v2-oculta).

- [x] **Prueba única en Probar.** Con la entrada temporal Inicio → AI Agent → Preparar turno, se envió «Mi pareja y yo salimos de la oficina mañana después de las siete de la noche, ¿qué función nos recomiendas?». En Detallado, GPT-6 Luna invocó `end_function`, dejó `cineIntencion.resumen` en «dos entradas mañana después de las 19:00» y terminó con `Success`. El chat ofreció La última ola, 19 dic. a las 20:30, sala 1, dos entradas por S/ 40,00, y preguntó si se elegía la función. No se seleccionaron plazas. La prueba acreditó la extracción. Aún no se había instalado el lector del resumen.
- [x] **Integración posterior.** Se restauró Inicio → Preparar turno. Se agregaron el desvío condicional tras el inventario, la entrada acotada al agente y la validación del resumen en la salida de éxito. Se contrastaron los 10 nodos y los 17 enlaces en la exportación privada con el modelo local. Se conservan la ruta de reserva y la firma de V2.
- [x] **Pruebas locales.** Los dobles del agente cubrieron cupo insuficiente, cambios de precio, preferencias ambiguas, salida inválida, expiración y error. PostgreSQL efímero confirmó B2 y B3 con comprobante ficticio y un solo paso simulado por IA. Pasaron las 221 pruebas desde TypeScript y las mismas 221 compiladas con zona horaria de Tokio, Biome y el tipado estricto. La auditoría de npm informó cero vulnerabilidades conocidas.
- [x] **Revisión de preferencias y concurrencia.** La entrada definitiva añade una marca efímera a la consulta. Solo se usa un resumen con esa misma marca. Si se pierden filtros explícitos o se contradice una cantidad, se conserva la interpretación original. Se verificaron localmente «por la tarde», grupos de tres, «recomendarías», consultas con emoji y marcas equivocadas o ausentes, «una noche de cine» y filtros inventados para una consulta sin preferencias. La exportación final vuelve a coincidir con las pruebas.

**T008-F8 · Segunda prueba autorizada en Probar, 13 de diciembre de 2026.** Se probó la V2 oculta de `535c948` en la conversación integrada y se corrigió el lector del resumen en el mismo borrador.

- [x] **Ejecución alojada.** Nueve mensajes desde «Nueva búsqueda» hasta «mi reserva». En Detallado se observaron nueve pasos por el inventario, una ejecución de AI Agent y una de Validar filtros. La pregunta de la primera prueba produjo el mismo resumen para dos entradas, esta vez con la marca correcta. El lector solo entendía el formato plano. Mostró S/ 20,00 por entrada y, tras «Sí», preguntó la cantidad.
- [x] **Reserva simulada.** Se respondió «2». Las plazas disponibles eran A1, A2, A3, A4, B1 y B4. Se apartaron A2 y A3 para La última ola, sala 1, 19 de diciembre de 2026 a las 20:30 en Lima, por S/ 40,00. «Pagar» mostró el estado pendiente y «aprobar» confirmó la reserva de prueba. «Mi reserva» recuperó la misma referencia. Las dos plazas quedan confirmadas en el inventario de demostración.
- [x] **Corrección localizada.** Se reprodujo el fallo con la estructura anidada observada y se actualizó únicamente Validar filtros en el lienzo. La copia guardada de los 10 nodos y los 17 enlaces coincidió con el código local. Las 223 pruebas pasaron desde TypeScript y compiladas. Las pruebas de regresión comprueban el total inicial, el paso a elegir butacas sin repetir la cantidad y el rechazo de nueve salidas inválidas.
- [ ] **Pendiente.** El formato corregido se verificó localmente y por comparación de la exportación. Queda por observarlo en una nueva ejecución autorizada del modelo. El canal físico y la acreditación de pagos reales se verifican aparte.

**T008-F9 · Integración nativa de Mercado Pago, 13 de diciembre de 2026.**

- [x] **Implementación local.** Desde los dos borradores privados se generó una V2 de 18 nodos y 36 conexiones. La versión inicial de las pruebas detectó que el texto aprobaba la compra y que faltaban el enlace y las ramas de validación. Los casos de una y dos butacas comprueban S/ 20 y S/ 40, recuperación sin nueva orden, firma, respuesta tardía, hora de Lima y rechazo de evidencia incoherente. Se emplearon respuestas ficticias.
- [x] **Revisión.** Las tres revisiones detectaron problemas de concurrencia, repetición de eventos, protección de la plantilla, vencimientos, cobertura de las conexiones de pago y de IA, y compatibilidad con apartados previos. Se añadieron pruebas de regresión y se corrigieron los problemas identificados. PostgreSQL sigue controlando el plazo. No se cambió el esquema.
- [x] **Controles.** Pasaron 236 pruebas de TypeScript y las mismas 236 compiladas con zona horaria de Tokio, tipado, Biome, formato Deno e integración local del servicio con PostgreSQL y TLS. La auditoría de dependencias no informó vulnerabilidades conocidas. La comprobación y la simulación de despliegue del servicio pasaron. La validación del flujo no presentó errores. Las dos advertencias se refieren a herramientas de calendario y división de mensajes del agente. La fecha de la demo se resuelve por código y la salida del agente es silenciosa.
- [x] **Activación.** Tras la autorización y el ajuste de permisos por el titular, se comprobó que el servicio anterior coincidía con sus fuentes. Se activó el nuevo paquete de diez archivos. El único flujo modificado fue Cine WhatsApp Demo V2. La descarga posterior confirmó 18 nodos, 36 enlaces, el contenido de los ocho nodos de código, cinco salidas de Mercado Pago y la configuración DEMO en soles. El flujo sigue oculto y separado del predeterminado.
- [x] **Prueba alojada.** El probador de workflows de Jelou recibió siete mensajes en una sesión. La captura de la terminal no incluyó todos los mensajes, así que se cotejó el registro de ejecución del servidor. Los 53 pasos incluyeron una ejecución de AI Agent, una de Validar filtros y una de Mercado Pago. Tras el saludo, la única recomendación obtuvo «dos entradas mañana después de las 19:00». Al aceptar, se eligieron A1 y B1 para La última ola, sala 1, el 19 de diciembre a las 20:30 de Lima. La última butaca originó un apartado por S/ 40,00 y `pagar` lo pasó a pendiente. La respuesta del nodo confirmó el mismo importe, moneda, entorno DEMO y referencia. Se observó la rama «Mensaje de pago enviado» y el código «Enlace de prueba». Al enviar `mi reserva`, el texto entregado por el bot contenía la misma URL nativa y el mismo vencimiento. Una consulta de la página devolvió HTTP 200 y el título «Pago - MercadoPago». No se enviaron datos bancarios. No se volvió a ejecutar el modelo.
- [ ] **Pendiente.** La entrega visual de la primera respuesta de `pagar` en «Probar» se verificará con el navegador disponible. La aprobación y el rechazo de la pasarela solo se probaron con datos controlados. Si la respuesta final difiere del contrato verificado, el intento queda en revisión. T007, el canal físico y la acreditación de una transacción siguen abiertos. Se indicó al titular retirar los permisos temporales.

## Ampliación de conversación y cartelera en V2 · 14 de diciembre de 2026

Se siguieron las prioridades P0 a P3 en la rama de revisión. Se mantuvieron ocultos los ensayos en Brain Studio y no se modificó el flujo predeterminado. Las horas observadas corresponden a Lima. La cartelera de la demo toma el 18 de diciembre como hoy.

- [x] **P0 · C30 y C31.** El enlace de prueba y la notificación se contrastan con el importe y la referencia del inventario. Se distingue el envío de la aprobación y se mantiene el límite real de diez minutos. La selección de dos butacas admite ambos códigos en el mismo mensaje o en dos turnos y solicita un único apartado.
- [x] **P1 · C31 y C32.** Se probaron gestos de navegación, mapas, propuestas sin retención, cambios de cantidad, confirmación de cancelaciones, títulos negados y persistencia de edad tras una búsqueda sin resultados. En Probar, «Quiero dos entradas para una película de Marvel hoy» ofreció Avengers Endgame. «Dale» abrió el mapa y «Dos juntas en el centro» sugirió A2 y A3. «A3 y A4» apartó las dos por S/ 40. El tiempo restante y la hora de salida se consultaron sin IA.
- [x] **P2 · C33 y C34.** Se aplicó la migración de cartelera en la base de demostración de Supabase. Se observaron cinco fichas nuevas, quince funciones en total y 120 butacas. Se conservaron las cinco funciones históricas. Las fichas nuevas corresponden a Avengers Endgame, Star Wars, Jurassic Park, Titanic y Toy Story. El nodo nativo se reserva para recomendaciones subjetivas, con control de datos, límite de uso y reutilización de resúmenes.
- [x] **P3 · C35.** Los casos locales cubren el comprobante de una reserva confirmada del titular, las consultas y la ayuda posterior. El QR es de demostración y se representa en texto. Su lectura depende del cliente. Ninguna reserva en revisión emite el comprobante.
- [x] **Pruebas determinísticas.** Antes del turno de IA se verificaron 275 pruebas en fuente y compiladas. Una ejecución intermedia del archivo de cartelera se interrumpió. Pasó al aislarla y en las ejecuciones completas siguientes. Tras añadir el caso observado de orden de filtros pasaron 276 de 276 en cada versión, con comprobaciones de formato y tipos. Se comprobó la carga limitada a la V2 en el servidor.
- [x] **Turno único de IA.** A las 00:46, «Tuve un día pesado, quiero distraerme con algo ligero hoy» activó una sola vez AI Agent y Validar filtros. El modelo respondió «hoy Toy Story». El filtro original esperaba el título antes del día y se mostró la cartelera completa. Se reprodujo el fallo, se admitieron permutaciones de los cuatro campos permitidos y se mantuvo el rechazo de duplicados y datos ajenos. Tras publicar el único nodo modificado, se reprodujeron localmente el resumen y las quince funciones de esa ejecución con código contrastado con la V2. Se obtuvo únicamente Toy Story a las 17:45, sala 2, S/ 20 por entrada. El mismo texto «hoy Toy Story» enviado como consulta determinística en Probar mostró esa función sin otro turno de IA.
- [x] **Ensayo de pago autorizado.** Un clic en el formulario de prueba de Mercado Pago por S/ 40 produjo un aviso de acreditación. El evento de éxito llegó a Jelou a las 00:35:14, antes de vencer el apartado. La presencia de `live_mode=true` en la respuesta de la pasarela era incompatible con el validador previo. La reserva quedó en revisión. Al consultar tras vencer se liberaron las plazas. No se reintentó ni se confirmó retroactivamente.
- [x] **Reproducción local del evento.** Se sustituyeron identificadores y se omitieron datos personales y de tarjeta. Se contrastaron las dos copias de metadatos, la ejecución, el titular, la cuenta ficticia, el vendedor del enlace, la captura, el importe, la moneda y los tiempos. Los cinco formatos ensayados aceptaron únicamente la simulación vinculada dentro del plazo y dejaron el intento tardío en revisión. La firma interna relaciona el intento con el enlace emitido. No reemplaza una verificación comercial del proveedor.
- [ ] **Pendiente de comprobación independiente.** El ensayo alojado con otro pago de prueba tras la corrección, el rechazo real de la pasarela de pruebas y la lectura del QR en WhatsApp físico siguen pendientes. La validación posterior del modelo se hizo con su respuesta capturada, sin un turno adicional. La revisión de la rama queda abierta antes de cualquier fusión.

La reversión se realiza recuperando la exportación privada anterior y verificando el destino antes de publicar. Conservar las funciones de Supabase que tengan reservas. [Guía de verificación](../../../../01-TOOLS/JELOU/README.md).

# Historial de decisiones

## 2026-12-12 · Alcance autorizado

El usuario aprobó el flujo por ramas y PR, la fusión del PR 1 y la preparación de la propuesta en `docs/project-constitution`. Se descartaron cambios de producto directamente en `main`. La aprobación de la instalación no ratifica esta especificación ni activa publicación o cobros.

## 2026-12-12 · Alternativas para decidir con la especificación

| Tema | Propuesta y motivo | Alternativa y coste |
| --- | --- | --- |
| Experiencia | Cine con una o dos butacas. Permite demostrar conflicto y compra conjunta con pocos datos. | Aerolínea requiere definir pasajeros, tramos y tarifas para que la reserva sea creíble. |
| Selección | Lista de ocho plazas, una por turno. Funciona con texto y conserva el identificador. | Un plano visual exige presentación adicional y una alternativa accesible. |
| Inventario | Un servicio transaccional con PostgreSQL. Prueba la exclusión entre compradores y la compra de dos plazas juntas. | Todo dentro de Jelou reduciría despliegues. Antes habría que demostrar exclusión y atomicidad sobre dos plazas. |
| Pago | Nodo de Mercado Pago en modo de prueba de Jelou. El importe viene de la reserva. | Una cuenta propia de desarrollo exige credenciales de prueba. El cobro real queda fuera de alcance. |
| Vencimiento | Usar el instante de verificación con la butaca aún apartada. Un éxito tardío genera una incidencia. | Aceptar solo la hora del proveedor podría desplazar al siguiente titular. |
| Error incierto | Bloquear otro cobro del mismo comprador para esa función hasta aclarar la operación. | Reintentar al agotarse el tiempo podría crear cargos duplicados. |

Al redactar la propuesta, estas opciones quedaron pendientes de aprobación. La [evidencia técnica](../stack/jelou.md) identifica las que necesitan validación en la cuenta.

## 2026-12-12 · Aprobación de la base y triaje de WhatsApp

El usuario aprobó la propuesta base y eligió ejecución interactiva. Se ratificaron la constitución v1.0.0 y la guía de revisión. La aprobación permite planificar. El plan ampliado sigue pendiente de revisión antes de implementar.

| Decisión | Motivo | Alternativa descartada |
| --- | --- | --- |
| Leer todo el mensaje antes de preguntar por día, hora y película. | Aprovechar lo que el comprador ya sabe, incluso en frases parciales. | Un cuestionario fijo obliga a repetir preferencias. |
| Conservar los filtros que no cambian. Pedir permiso para ampliar una búsqueda sin resultados. | «Mejor mañana» cambia el día y mantiene película, hora y cantidad. | Reiniciar el recorrido hace perder selecciones. |
| Usar dos películas, cinco funciones y dos fechas en la prueba. | Demostrar filtros combinados, títulos ambiguos y franjas con límites. | Con el único título original cualquier búsqueda por película parecía funcionar. |
| Permitir emojis opcionales en las respuestas de WhatsApp. | Distinguir los pasos sin perder el significado al leer solo el texto. | Habilitar emojis globalmente modificaría las respuestas del asistente, los commits y rsc. |

Los cortes horarios y la cartelera de ejemplo se proponen en la [especificación ampliada](specs/reserva-cine-whatsapp.md). La disponibilidad de un canal de prueba sigue por comprobar.

## 2026-12-12 · Aprobación del plan ampliado

El usuario aprobó las suposiciones, el plan y la recomendación de demostrar el pago exclusivamente en pruebas. La verificación del canal y de los resultados del proveedor sigue siendo necesaria para terminar la fase 1. La operación con dinero real, el país comercial, las devoluciones y el soporte quedan fuera. Se mantiene la revisión interactiva por etapa.

## 2026-12-12 · Catálogo local, T001 y T002

Se eligió una consulta con reloj e inventario explícitos para reproducir la demo sin depender de la fecha del equipo ni de credenciales. El triaje interpretará las frases en una etapa separada. La consulta preserva la escritura del título al presentarlo, agrupa variantes para buscar y cuenta butacas distintas. Las pruebas de [la primera entrega](progress/reserva-cine-whatsapp.md) detectan regresiones en ambas reglas.

El usuario autorizó añadir la skill TypeScript a rsc. Los [comandos y versiones](../stack/catalogo.md) usan el ejecutor de pruebas de Node 24 y Biome para limitar las herramientas adicionales.

## 2026-12-12 · Triaje local, T003 y T004

El usuario autorizó integrar el catálogo y continuar la etapa 2. La [demo](../stack/triaje.md) separa la interpretación local de las respuestas y de la comprobación de disponibilidad. Permite repetir las mismas solicitudes sin publicar el flujo en Brain Studio.

Cada lista tiene una versión nueva y solo se acepta en su canal y contacto de origen. En una lista numerada, «2» elige la segunda opción. Al preguntar la cantidad, «2» pide dos entradas. La versión y el estado de compra se entregan por separado del texto.

Se mantienen C18 y C19. Para comprobar que se conserva el contexto, las pruebas comparan una petición completa con la misma petición dividida y en distinto orden. Al aclarar una hora, «mañana» como respuesta aislada significa la franja matinal. En «mañana por la noche» indica el día siguiente. Ante una negativa con otro título, se rechaza la alternativa propuesta y se aplica la corrección explícita.

En T003 y T004, la respuesta negativa a una sugerencia conserva los filtros. Si incluye una corrección con «mejor», «prefiero» u otra expresión afirmativa reconocida, se procesa solo esa parte. Si falta una alternativa clara, se pide precisión.

## 2026-12-12 · Inventario y titularidad, T005 y T006

El usuario autorizó integrar el triaje, desarrollar la etapa 3 y añadir la guía `postgresdb` de rsc para revisar las transacciones.

Se eligió un [clúster temporal de PostgreSQL](../stack/apartados.md) para reproducir esperas reales entre conexiones sin instalar un servicio permanente ni depender de Docker. El inventario tiene una fila por función y butaca. Un apartado sigue siendo válido hasta el primero de dos límites, diez minutos o el inicio de la función. El servicio consulta el reloj tras adquirir los bloqueos.

La demo permite un apartado activo por identidad de canal y contacto. Un cambio exige confirmación. Las selecciones incompletas siguen en la conversación y se descartan al corregir las preferencias. Cada solicitud de apartado conserva su clave para resolver reintentos. El servicio calcula el total en céntimos y conserva el importe original al recuperar la referencia.

La firma de la solicitud es un contrato interno de prueba entre un adaptador de confianza y el servicio. Los dos clientes ficticios están separados por identidad y comparten el mismo inventario. Sigue pendiente confirmar el mecanismo de identidad que ofrecerá la cuenta de Jelou. Antes de usar cualquier canal externo se requiere autorización explícita, un proyecto aislado y credenciales de prueba.

## 2026-12-12 · Preparación del canal, T007

El usuario aprobó integrar la etapa 3 y continuar en modo interactivo. El plan de Jelou no permite crear otro proyecto. El usuario autorizó aislar **Cine WhatsApp QA** dentro de **Mi primer proyecto**, conservar el flujo original y usar únicamente el canal compartido Sandbox. Se eligió «Probar con Jelou» para Mercado Pago en Perú, PEN, sin credenciales comerciales propias. El titular dará de alta su propio WhatsApp.

La autorización de prueba se limita a ese único tester, tras comprobar el aislamiento y la vigencia. El máximo es de tres órdenes simuladas de PEN 40,00, para aprobación, rechazo y vencimiento. El ensayo no toca el inventario. El límite mínimo observado en el editor impide garantizar que el botón expire antes del apartado. Se conserva el plazo de diez minutos del servicio y se mantiene pendiente la [decisión de integración](../stack/canal-pruebas.md#desfase-entre-el-botón-y-el-apartado).

## 2026-12-13 · T008-D, demostración aislada en Studio

El usuario autorizó una demostración oculta e independiente, con pago ficticio, sin servicios externos. Tras crear el flujo vacío, se ocultó antes de cargar código. La autorización temporal de escritura se utilizó solo para la demo y se retiró al terminar. Se comprobó que la clave recuperó sus cinco permisos y la caducidad inicial.

La simulación conserva filtros, cantidad y hora por aclarar durante una consulta de estado o un saludo. Descarta la confirmación de una lista o de una relajación de filtros para que un «sí» nunca responda a una propuesta anterior. La tercera ronda detectó la pérdida de las aclaraciones C19 al descartar cualquier pregunta. La corrección distingue estos estados sin cambiar la lógica de cobros ni el inventario. Se verificaron ambos recorridos con memoria serializada entre turnos.

## 2026-12-13 · T008-F1, compatibilidad de Jelou Functions

El usuario aprobó Jelou Functions y Supabase Free para la segunda demo, empezando por una prueba local en una rama separada. El inventario necesita transacciones entre contactos. Se mantiene PostgreSQL porque la memoria por contacto carece de esa garantía y no se verificó una instancia nativa gratuita. Se conserva la demo original como alternativa independiente.

Se ensayará primero la conexión directa con `pg` para reutilizar la lógica existente. La alternativa es una única operación SQL atómica vía HTTPS. Antes de decidir el transporte definitivo falta verificar conectividad, TLS, latencia y permisos en el entorno alojado. El [nodo API](https://docs.jelou.ai/guides/nodos/api) limita el tiempo total. La espera de conexión, los bloqueos y las consultas deben compartir un presupuesto inferior a ese límite.

El CLI local 5.2.0 simula un campo `client`. El SDK 1.6.1 espera `user`. La sonda rechaza un contexto incompleto y jamás usa el teléfono ni el identificador de la petición como sustitutos. Los casos con titulares distintos usan contextos sintéticos explícitos. Queda por comprobar la identidad estable y autenticada del canal en Brain antes de permitir operaciones de reserva.

## 2026-12-13 · T008-F2, inventario privado en Supabase Free

Se conserva la única instancia Free en Oregón (`us-west-2`) para evitar consumir otro cupo. Medir la latencia desde Jelou antes de evaluar un traslado. El [esquema privado y el rol sin inicio de sesión](../stack/postgresdb.md) aíslan el inventario de la API pública. Se aplicó el archivo por el editor SQL con la sesión autorizada, sin compartir credenciales. Antes del próximo despliegue por CLI, verificar destino y equivalencia con la versión `20261213210000`. El editor omite el [historial de migraciones](https://supabase.com/docs/guides/deployment/database-migrations). Si falta la versión, registrarla como aplicada sin repetir el SQL.

## 2026-12-13 · T008-F3, servicio de reservas para Jelou Functions

El usuario autorizó adaptar el servicio en una rama dependiente de la 5.2. La [firma por operación](../../../01-TOOLS/JELOU/README.md#contrato-de-confianza-v1) vincula el comando con el contexto del SDK y una marca de tiempo. El [nodo Código](https://docs.jelou.ai/guides/nodos/codigo) documenta HMAC. Se requiere comprobar la custodia del secreto y la procedencia de los identificadores en Brain antes de conectar el inventario.

Se usa un máximo de tres conexiones por instancia y se comparte un plazo de seis segundos desde la adquisición de conexión hasta la confirmación. El límite configurado de la función es de ocho segundos, dentro de los diez del [nodo API en Free](https://docs.jelou.ai/guides/nodos/api). Los permisos y el esquema se fijan dentro de cada transacción. Si se pierde la respuesta del servidor al confirmar, se descarta la conexión y se conserva la clave de reintento. La latencia de red alojada sigue sin medir.

**T008-F3 · Revisión.** Se sustituyó la entrada opaca del SDK por un esquema explícito de cinco comandos y se mantuvo el validador compartido. Las pruebas verifican los campos obligatorios de cada variante y firman también un origen ajeno. El constructor compartido se comprueba con TLS real en local, incluida la retirada o sustitución de la autoridad de certificación y el cambio de nombre DNS. La revisión humana de autenticación sigue pendiente.

## 2026-12-13 · T008-F4, tiempo y resolución del pago de prueba

PostgreSQL decide los plazos del inventario alojado. Antes de ofrecer una butaca liberada se guarda el vencimiento del pago pendiente. Una aprobación que ya ganó la disputa conserva la plaza. El estado de otro titular solo interviene al calcular la disponibilidad compartida. Al consultar una compra se lee su resultado sin intentar bloquear una fila que el rol ya no puede modificar.

El simulador utiliza su propio origen y una huella por sesión. Los comandos de pago ficticio están excluidos del canal físico. El usuario autorizó ramas sucesivas y borradores, una conexión restringida a la demo gratuita y la restauración de los permisos temporales al terminar. Quedan fuera los cargos reales y la integración automática.

## 2026-12-13 · T008-F5, conversación aislada en Studio

La conversación solicita una sola operación por turno y conserva la clave del apartado antes de llamar a la función. Tras reiniciar, la consulta usa la sesión de Studio y la referencia que devuelve el servicio. La fecha ficticia de la cartelera se conserva para las búsquedas relativas. La hora de vencimiento se toma del inventario. Para mostrar los detalles de una reserva recuperada se usan las cinco funciones de referencia y se comprueba que las butacas, el importe y la moneda coincidan. Si la cartelera cambia habrá que actualizar esos metadatos.

## 2026-12-13 · T008-F8, la recomendación vuelve a pedir la cantidad

En la V2 de `535c948`, la respuesta «dos entradas mañana después de las 19:00» pasó por el agente con la marca del turno correcta. En el segundo ensayo, `saveInMemory.content` tenía un esquema de objeto y el valor estaba en `properties.resumen.const`. La lectura directa de `resumen` devolvió un valor ausente, lo que conservó la búsqueda con el mensaje original. Las reglas reconocieron la función, pero el chat mostró «Precio por entrada · S/ 20,00» y preguntó «¿Una o dos entradas?».

El primer ensayo y los datos simulados de las pruebas anteriores usaban solo el formato plano. Al alternar únicamente la forma de la respuesta se reprodujo el fallo localmente. La corrección reconoce ambas formas cerradas y comprueba la marca y el contenido con las mismas reglas. Nunca evalúa el esquema como código. La prueba `node --test --test-name-pattern "resumen anidado" test/studio-agent.test.ts` comprueba la oferta inicial por S/ 40,00, la selección de butacas sin repetir la cantidad y las respuestas que deben descartarse.

## 2026-12-13 · T008-F9, pasarela DEMO en V2

El usuario eligió mantener la rama actual, habilitar el enlace de prueba solo en la V2 oculta y conservar los diez minutos máximos de apartado aunque el botón dure treinta. Autorizó una única prueba con IA tras la unión y pidió revisión antes de fusionar.

Se reutiliza la transición transaccional del inventario para conceder una sola vez el permiso de emisión. La clave del apartado lleva el prefijo `mp_` para distinguir los nuevos intentos. El servicio mantiene un apartado heredado disponible para cancelación si carece de esa marca. Los pagos vencidos sin resolver bloquean al titular solo en esa función. Se correlaciona cada respuesta nativa por la referencia del apartado y la orden. Se mantiene la exigencia de validar en el canal oficial las salidas de aprobación y rechazo de T007.

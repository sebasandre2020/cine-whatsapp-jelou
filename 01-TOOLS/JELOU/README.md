# Cine en Brain Studio

> **Estado de esta publicación.** El recorrido integrado se probó en el simulador de Brain Studio. Las instrucciones de las demos iniciales y los pendientes de cada ensayo se mantienen como registro histórico. Para empezar, consulta la [configuración de la copia pública](../../README.md#configurar-una-instalación-propia).

## V2 con Mercado Pago nativo en modo DEMO

La [bitácora de fase 1](../../02-DOCS/wiki/sdd/progress/reserva-cine-whatsapp.md) distingue lo probado localmente de lo activado en Jelou. En la V2 integrada, la pasarela resuelve el pago. Las instrucciones de `aprobar`, `rechazar` y `vencer` de la demo inicial corresponden al simulador ficticio.

1. Empieza con una búsqueda por título o una recomendación. La IA solo interpreta la petición inicial si corresponde. La función de inventario valida el precio, las plazas y el reloj.
2. Elige la función y una o dos plazas disponibles. Con el apartado vigente, escribe `pagar`. Solo la primera transición a pendiente concede permiso para emitir una orden. El nodo de Mercado Pago usa el total, la referencia y el resumen de esa reserva. El comprador de la pasarela es ficticio y el canal físico queda excluido.
3. El mensaje incluye el enlace devuelto por Jelou si la salida de envío coincide con la reserva y el entorno de prueba. `mi reserva` recupera el enlace del mismo intento mientras siga disponible. No lo uses después del plazo de las butacas, aunque el botón siga visible.
4. Solo las salidas oficiales de aprobación y rechazo con evidencia completa pueden resolver el intento. El envío del enlace, un texto del usuario o una captura no confirman la compra. Un resultado desconocido queda en revisión. Una aprobación tardía no recupera la butaca. Cuando una orden vence sin resolución, el servicio impide otra compra de ese mismo titular para la misma función. La revisión se mantiene sin desbloqueo automático.

### Reconstrucción y límites

La orden `node src/studio-integrate.ts <v2> <qa> <destino>` genera en un archivo privado nuevo el flujo combinado a partir de las copias de V2 anterior y QA obtenidas con la herramienta de Jelou. Solo admite el destino oculto y la configuración DEMO de Perú. El [generador](../../src/studio-integrate.ts) conserva las conexiones del agente y configura su salida estructurada. Mantener fuera de Git las exportaciones privadas de la cuenta.

Para revertir, restaurar el grafo anterior y el despliegue previo de la función. Resolver o dejar vencer los intentos pendientes antes de volver a un flujo que permite resolver pagos por texto.

El [ensayo inicial de QA](../../02-DOCS/wiki/ftd/prueba-pago-nativo-jelou.md) mostró el formato del enlace. El contrato final de la operación se probó con datos controlados. Si el proveedor no aporta entorno DEMO, referencia de la orden, operación, estado, moneda e importe correspondientes, el flujo solicita revisión. El detalle del intento se conserva como máximo un día por escritura en la memoria de Studio y el inventario mantiene el bloqueo por vencimiento. El canal físico y los cobros comerciales están fuera de esta demostración.

## Cine WhatsApp Demo · Prueba desde el simulador

En **Mi primer proyecto** abre **Cine WhatsApp Demo** y pulsa **Probar**. Escribe en **Mensaje**, al pie del teléfono simulado. Deja el campo de teléfono vacío. El QR y «Comenzar» corresponden al canal físico.

Envía cada texto por separado y espera la respuesta antes de continuar.

| Mensaje | Respuesta esperada |
| --- | --- |
| `Hola` | Saludo con la fecha ficticia. Para explorar puedes escribir `cartelera`. |
| `Dos para La última señal hoy por la noche` | Una función del 18 de diciembre de 2026 a las 20:30 en Lima, sala 1. Dos entradas por S/ 40,00. |
| `sí` | Lista de butacas libres. |
| `B2` y después `B3` | Elige una butaca por mensaje. Tras la segunda, el agente presenta el resumen con un apartado de diez minutos. |
| `pagar` | Pago ficticio pendiente. Se ofrecen los tres resultados simulados. |
| `aprobar` | Comprobante de prueba con una referencia que empieza por `DEMO-`. |
| `mi reserva` | Mismo comprobante durante la sesión. |
| `nueva búsqueda` | Regreso al saludo para repetir la prueba. |

Para probar un rechazo o un vencimiento, repite hasta `pagar` y escribe `rechazar` o `vencer`. Después, `mi reserva` debe indicar que no hay un apartado activo. Antes de pedir el pago puedes escribir `cancelar` y confirmar con `sí`. Mientras está pendiente, solo se puede consultar el pago o simular un resultado. Para comprobar el triaje sin indicar un título, prueba `Mañana entre las 6 y las 9 de la noche` y luego `la de las 20:30`.

La cartelera usa el 18 de diciembre como fecha de referencia. El reloj del apartado sí avanza en tiempo real y se comprueba en el siguiente mensaje. La memoria de la demo se configura por contacto con una vigencia de una hora desde el último turno. Cada conversación simula su propio inventario. El flujo no usa PostgreSQL, no genera órdenes de Mercado Pago, no cobra y no emite entradas. Evita escribir datos personales.

En una sesión prolongada del simulador quedaron dos turnos sin respuesta. Si sucede, pulsa **Reiniciar** en el teléfono de prueba y escribe `nueva búsqueda`. Si aún hay un pago simulado pendiente, consulta `mi reserva` y resuélvelo antes de empezar de nuevo.

### Reconstrucción y verificación

1. Desde la raíz con Node 24 y las dependencias instaladas, `npm run studio` empaqueta [el adaptador](../../src/studio-node.ts) y [la conversación](../../src/cine-demo.ts). Genera el fragmento local `dist/cine-demo.json` con cuatro nodos y seis conexiones, sin identificadores de cuenta. `node --test test/studio.test.ts test/cine-demo.test.ts` prueba el código empaquetado y la lógica.
2. Trabaja sobre una copia privada de la definición **vacía** de la demo oculta. Conserva su nodo de inicio y los metadatos del destino. Añade los nodos del fragmento y usa sus conexiones sustituyendo la referencia `START` de la primera conexión por el identificador de inicio de la copia. Usa la descripción «Simulador interno de reservas de cine con butacas y pago ficticio, solo en Probar.». No dupliques nodos si el flujo ya está instalado.
3. Comprueba el nombre, la visibilidad oculta y el predeterminado antes de cargar el flujo. Con el CLI de Jelou, valida el archivo y revisa la simulación de carga limitada al identificador de este workflow. Guardar puede autopublicar. La revisión remota debe mostrar Inicio, Código, Pregunta y dos mensajes terminales. Prueba los tres desenlaces solo en el simulador.
4. Si se necesita revertir la demo, conserva su estado oculto y restaura exclusivamente su copia previa tras revisar el destino y los cambios. Mantén las exportaciones y la configuración privada del CLI fuera del repositorio.

## Cine WhatsApp QA · Definición histórica del flujo de ensayo

El procedimiento que sigue corresponde a QA-1. Las pruebas de canal físico y de pasarela quedan pendientes de revisión. La demo de arriba funciona de manera independiente.

Configuración observada en Brain Studio el 12 de diciembre de 2026. Esta ficha permite revisar y reconstruir la versión **QA-1** sin compartir la instalación de la cuenta. QA-1 es un alias local. La [bitácora de pruebas](../../02-DOCS/wiki/stack/canal-pruebas.md) separa el diseño, las observaciones del editor y la evidencia pendiente del teléfono.

## Entrada

En **Mi primer proyecto**, abrir **Cine WhatsApp QA**. El canal es WhatsApp y «Ocultar workflow» sigue activo para excluir el ensayo del [enrutamiento automático](https://docs.jelou.ai/guides/getting-started/ai-routing). Conservar el flujo predeterminado. Usar **Probar** dentro del flujo de QA y seleccionar al único tester del sandbox. El enlace público del espacio no restringe el acceso a ese tester.

1. Inicio lleva a una pregunta con el resumen y el importe de prueba. La respuesta se guarda en `cineQaRespuestaA01`. Se activó el filtro de tarjetas en Pregunta y Código. No introducir datos privados en la respuesta.
2. La salida «La pregunta se respondió» ejecuta [el código de entrada](entrada-qa.js). Solo una respuesta de tipo `TEXT` con `cine qa`, ignorando mayúsculas y espacios en los extremos, puede llegar al pago. Las salidas de interrupción y vencimiento quedan sin conexión al pago.
3. El [nodo Código](https://docs.jelou.ai/guides/nodos/codigo) consulta el [mensaje actual](https://docs.jelou.ai/guides/variables/message) y marca `cineQaA01` como usado antes de pasar por la salida de éxito. La negativa, los fallos de acceso a memoria y los intentos secuenciales repetidos llevan al mensaje de error configurado. El simulador confirmó el caso «cancelar».
4. La marca depende de la memoria del contacto. No cubre ejecuciones simultáneas ni pérdida de memoria. Probar un solo intento y revisar su estado antes de cambiar tanto la marca como los metadatos para el caso siguiente. Nunca repetir una orden de resultado desconocido.

La pregunta de WhatsApp pide confirmación explícita.

> 🎬 Cine de prueba · La última señal
> 18 dic. 2026 · 20:30, Lima · Sala 1
> B2 y B3 · Total S/ 40,00
>
> Simulación sin cargo real ni emisión de entradas. El botón de pago durará 10 minutos desde el envío. Para iniciar una sola prueba, escribe cine qa. Para salir, escribe cancelar.

El mensaje de salida segura es «No se inició una nueva simulación. Si ya recibiste un botón de pago, espera a que revisemos el resultado».

## Nodo de prueba

| Campo del editor | Valor de QA-1 |
| --- | --- |
| Integración | Mercado Pago · Demo · Probar con Jelou · Perú |
| Experiencia y canal | Pago WebView · whatsapp |
| Motivo | Prueba de cine F2 · La última señal · B2 y B3 |
| Monto | 40 PEN, sin sumar impuestos al importe ficticio. Verificar el total en el teléfono. |
| Expiración | 10, el mínimo que ofrece el selector. Pendiente medir el vencimiento de la orden, el botón y una pantalla ya abierta. |
| Metadatos | `qa-cine-a01` solo para el primer intento. Sustituir antes de cada nuevo caso y comprobar su retorno. |
| Comprador | Usuario ficticio de Perú de la [guía del nodo](https://docs.jelou.ai/guides/integraciones/pagos/proveedores/mercado-pago/uso-y-configuracion). Confirmar que la modalidad Demo lo acepta. Comprobar el destinatario en el entorno privado. |
| Guardar respuesta | Sin variable de memoria adicional. Inspeccionar las salidas en la sesión de prueba sin copiar la respuesta íntegra. |

El nodo presenta este texto de WhatsApp con el botón **Simular pago**.

> 🎬 Cine de prueba · La última señal
> 18 dic. 2026 · 20:30, Lima · Sala 1. Butacas B2 y B3. Total S/ 40,00. Solo simulación. El botón vence en 10 minutos desde el envío.
> Sin cargo real ni emisión de entradas.

## Salidas conectadas

Cada salida termina en su propio mensaje. No hay escrituras de inventario, reintentos, llamadas al servicio ni emisión de entradas.

| Salida del nodo | Texto de WhatsApp |
| --- | --- |
| Pago exitoso | ✅ Mercado Pago indicó aprobación en la prueba. No se cobró dinero ni se emitieron entradas. |
| Pago pendiente | ⏳ El pago de prueba sigue pendiente. Espera la verificación antes de volver a intentarlo. |
| Mensaje de pago enviado | Abre el botón solo si muestra S/ 40,00 y estás en el modo de prueba. El envío del botón no confirma el pago. |
| Pago fallido | El pago de prueba no se completó. Revisaremos si hubo un rechazo definitivo. Por ahora, no vuelvas a pagar. |
| Error | No pudimos verificar el resultado de la prueba. Revisaremos el estado antes de otro intento. |

## Verificación y permisos

1. Recargar el editor y confirmar modo Demo, país, divisa, monto, expiración y metadatos. Comprobar los ocho enlaces, tres hasta el pago y cinco a mensajes. Revisar que el flujo siga oculto. Desde la raíz, `node --test test/entrada-qa.test.ts` ejecuta las [pruebas locales del script](../../test/entrada-qa.test.ts) con memoria simulada.
2. El titular controla el acceso a Jelou y el alta del único tester. La [prueba de Mercado Pago](https://docs.jelou.ai/guides/integraciones/pagos/modo-prueba) usa credenciales administradas por Jelou. No se necesita una clave de la cuenta del comercio para esta configuración.
3. No hay una sesión del CLI enlazada al repositorio. La [consulta local de contratos](https://docs.jelou.ai/guides/cli/workflows) con `jelou workflow node-spec MCP` identifica el formato del tipo de nodo. Para validar un archivo exportado se requiere la definición real en una ubicación privada. No guardar en Git el archivo bruto, los identificadores de instalación ni la carpeta de estado del CLI.

## Compatibilidad de la demo V2 · Solo local

La [sonda de Jelou Functions](compatibilidad/index.ts) acepta un objeto vacío y devuelve indicadores de contexto y controlador. Sin lector inyectado, `available` vale `null`. Nunca interpreta esa respuesta como falta de butacas. La [prueba de integración](compatibilidad/prueba.ts) inyecta el servicio local en el mismo manejador. Usa dos compradores ficticios y una base nueva por ejecución. No requiere iniciar sesión, publicar ni usar la clave de una cuenta.

Requisitos de esta prueba en Windows con Node.js 24 y las dependencias del proyecto instaladas. Tener Deno 2.9.9 y el CLI de Jelou 5.2.0 en el PATH de la terminal. Si falta PostgreSQL local, `npm.cmd run pg:windows` prepara el binario de prueba dentro de `.rsc`. Desde la raíz, estos comandos descargan las versiones fijadas, verifican el proyecto de Functions y ejecutan la prueba.

```powershell
Push-Location 01-TOOLS/JELOU/compatibilidad
try {
    deno cache --frozen index.ts prueba.ts
    deno check --frozen index.ts prueba.ts
    deno fmt --check
    deno lint
    jelou functions check
} finally {
    Pop-Location
}
node test/functions.ts
```

El [lanzador](../../test/functions.ts) limita la conexión de Deno al puerto temporal de PostgreSQL en el equipo. Verifica 100 consultas con diez clientes y falla si hay errores o si el percentil 95 supera un segundo. Es independiente de las pruebas de Node. El tiempo incluye el contexto ficticio, la firma y la transacción. Excluye el arranque del clúster, HTTP, Brain y la red externa.

Para comprobar HTTP, ejecutar `jelou functions dev --host 127.0.0.1 --no-watch` en una copia temporal de `index.ts`, `jelou.json`, `deno.json`, `deno.lock` y `package.json`, sin secretos. El [servidor local del CLI](https://docs.jelou.ai/guides/functions/cli) indica su puerto. Comprobar que GET `/__health` y POST `/` con JSON `{}` responden 200. POST `/` con `{"user":7}` debe responder 400. Detener el servidor con Ctrl+C. No desplegar esta carpeta de pruebas.

El [contexto de Jelou](https://docs.jelou.ai/guides/functions/context) se modela con el [SDK de pruebas](https://docs.jelou.ai/guides/functions/testing). La sonda requiere identificadores numéricos positivos de empresa y usuario, además de canal e identificador de bot. Esta hipótesis sigue pendiente de contrastar con Brain. Si el contexto falta, no se consulta el inventario. Nunca usar el cuerpo del mensaje ni cabeceras sin autenticar para identificar al titular.

## Servicio de reservas de la demo V2 · Prueba local

El [adaptador](compatibilidad/servicio.ts) recibe una operación por POST. El [lanzador](../../test/functions.ts) usa las versiones del apartado anterior, PostgreSQL 17 y OpenSSL 3 en el PATH. Desde la raíz, estos comandos verifican el código y prueban el paquete que se entregaría al CLI. No requieren cuenta ni acceso a Supabase.

```powershell
Push-Location 01-TOOLS/JELOU/compatibilidad
try {
    deno cache --frozen servicio.ts prueba-servicio.ts
    deno check --frozen servicio.ts prueba-servicio.ts
    deno fmt --check
    deno lint
} finally {
    Pop-Location
}
node --test test/hosted.test.ts
node test/functions.ts --servicio
```

La primera prueba comprueba el alcance de los permisos, el bloqueo y el plazo de la transacción. La segunda genera una [copia aislada](../../test/support/package.ts) bajo `.rsc`, aplica la migración a una base efímera y pasa al proceso Deno el puerto, la contraseña local y el certificado de prueba por la entrada estándar. La autoridad de certificación solo vale para esta prueba. Deno solo puede abrir conexiones al puerto local asignado.

Se esperan `tls: true`, cinco funciones de cine y un ganador. En la carpeta indicada al final, `deno check --frozen index.ts` comprueba tipos y `jelou functions check` valida el paquete sin publicarlo. La carpeta original de compatibilidad contiene la sonda y las pruebas. Nunca desplegarla.

### Contrato de confianza v1

- La [autenticación de Jelou](https://docs.jelou.ai/guides/functions/autenticacion) se combina con una firma por petición. El [contexto](https://docs.jelou.ai/guides/functions/context) debe identificar al usuario, la empresa, el bot de WhatsApp y el flujo. El emisor de confianza debe obtenerlos de la plataforma. No tomar estos valores del mensaje ni de variables que el comprador pueda editar.
- El cuerpo solo admite `{"command": …}` según [Command](../../src/auth.ts). El encabezado `x-cine-time` contiene la hora Unix en milisegundos como texto decimal. La firma `x-cine-signature` es el HMAC-SHA256 en hexadecimal minúsculo del UTF-8 de `JSON.stringify(["cine-v1", time, company.id, bot.channel, bot.id, user.id, skillId, kind, ...args])`. La clave se usa como texto. Solo se aceptan edades desde 0 hasta menos de 60 segundos.
- `catalog` usa `[]`. Para `hold` los argumentos son `[showId, seats, key]`. Para `status` son `[reference]` o `[null]`. Para `change` y `cancel` se exige `[reference]`. Al reintentar un apartado, renovar la firma y conservar la misma clave y selección. El servicio recupera la referencia y el vencimiento originales. No devuelve la clave interna.
- Validar `kind` incluso con HTTP 200. `unauthorized` detiene la operación, `not_found` no identifica reservas ajenas y `unavailable` exige recuperar el resultado antes de volver a reservar. Una consulta de catálogo nunca confirma una compra.

### Requisitos pendientes para alojar la demo

Solo tras aprobación específica. En el entorno privado de la función, `CINE_ORIGIN` es el JSON compacto de `[company.id, bot.id, skillId]`. `CINE_SIGNING_KEY` y `CINE_OWNER_KEY` son dos secretos aleatorios distintos de 32 bytes representados en hexadecimal minúsculo. Solo el primero se comparte con el emisor de confianza. Cambiar el segundo altera la identidad seudónima de las reservas existentes. Comprobar primero en Brain el acceso seguro a la clave de firma, el contexto estable y la ausencia de secretos en los registros. Si falta alguna garantía, mantener la función desconectada.

Usar el [pool de transacciones de Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres) en el puerto 6543. Tomar `CINE_PG_HOST` de Connect en Oregón y usar `CINE_PG_USER` con el formato `cine_app.<referencia>` y su propio `CINE_PG_PASSWORD`. El usuario de aplicación necesita `LOGIN NOINHERIT` y poder asumir `cine_runtime` dentro de una transacción. No usar la cuenta administradora. Validar la [cadena de confianza y el nombre DNS del servidor](https://supabase.com/docs/guides/platform/ssl-enforcement) desde el runtime real.

Si el runtime requiere la autoridad de certificación de Supabase, configurar `CINE_PG_CA` con el certificado PEM obtenido en el panel del proyecto. Cuando se omite, se usa la confianza predeterminada del runtime. Conservar siempre la verificación del nombre del servidor.

El reloj de prueba avanza desde el 18 de diciembre de 2026. En el servicio se usa la hora del servidor. Antes de una demo alojada, revisar que la cartelera de la migración siga vigente. Para revertir esta subetapa basta descartar la rama o revertir el PR. No se crearon usuarios remotos, secretos ni funciones alojadas.

## Conversación de Studio V2 con inventario compartido

La demo V2 es independiente de la primera. El [generador](../../src/studio-v2.ts) conserva los enlaces y las posiciones del diagnóstico de V2. Rechaza un flujo predeterminado, visible o con otra topología. En cada turno genera una operación firmada, invoca la función y traduce el resultado a texto. Solo el simulador puede solicitar resultados ficticios. No se contacta con un proveedor de pagos.

Para comprobar la conversación sin cuentas, ejecutar desde la raíz los [casos de texto](../../test/studio-v2-turn.test.ts) y los [casos con dos sesiones y PostgreSQL efímero](../../test/studio-v2.test.ts). El segundo archivo ejecuta los scripts empaquetados y comprueba por separado la firma, el cuerpo y las cabeceras. El transporte HTTP se simula. La prueba no acredita la interpolación de variables del editor alojado.

```powershell
node --test test/studio-v2-turn.test.ts test/studio-v2.test.ts
```

Para generar una copia local, usar como entrada la exportación privada del diagnóstico de V2 en el formato de Jelou CLI. El segundo argumento identifica compañía y flujo de simulación, separados por un punto. El tercero ha de ser un archivo nuevo fuera de Git. El ejemplo usa un origen ficticio. El segundo comando revisa el archivo sin publicar.

```powershell
node src/studio-v2.ts .rsc/sonda.whatsapp.json 1.22 .rsc/vista-v2.whatsapp.json
jelou workflow validate --file .rsc/vista-v2.whatsapp.json
```

**Recorrido en el simulador.** La cartelera interpreta «hoy» como 18 de diciembre de 2026. El apartado dura diez minutos reales como máximo y termina antes si empieza la función. Verificar que las fechas de la base sigan vigentes.

1. Escribir «Dos para La última señal hoy por la noche» y confirmar la función de las 20:30 con «sí».
2. Elegir dos butacas disponibles, una por mensaje. Comprobar que el total sea S/ 40,00 y que aparezca la hora límite en Lima.
3. Escribir «pagar» y comprobar que el estado sea pendiente. «Aprobar» genera un comprobante ficticio. «Rechazar» y «vencer» deben liberar las plazas en ensayos separados.
4. Reiniciar el chat y escribir «¿Puedo ver mi reserva?». Debe recuperarse el mismo comprobante. Si se pierde la respuesta al apartar, «reintentar» conserva la misma clave.

**Activación y reversión.** Validar primero la migración y el usuario restringido en el proyecto gratuito. Verificar que la función protegida accede por TLS al inventario antes de dar por válida la demo. Cambiar solo la copia oculta de V2, sin alterar el flujo predeterminado. Si falla, restaurar la sonda de V2 y la versión de diagnóstico de la función. Mantener el inventario y sus reservas. Al terminar la comprobación alojada, devolver los permisos temporales a su alcance original.

### Certificado del inventario en Jelou

En la prueba alojada, el entorno de la función devolvió `SELF_SIGNED_CERT_IN_CHAIN` al conectar con el pool de transacciones. La [guía de Supabase sobre TLS](https://supabase.com/docs/guides/platform/ssl-enforcement) explica cómo obtener la autoridad de certificación del proyecto y comprobar el nombre del servidor.

1. Abrir Database → Settings → SSL configuration en el proyecto gratuito. Descargar el certificado público con **Download certificate**. Comprobar la vigencia y que valide el nombre del pool de transacciones indicado en **Connect**.
2. En la función de la demo, usar el archivo PEM completo como valor de `CINE_PG_CA`, incluidos los saltos de línea. La opción `--from-file` de Jelou permite leerlo desde el archivo descargado. Conservar la comprobación del certificado y del nombre del servidor.
3. Volver a desplegar el paquete de servicio validado para que Jelou aplique la configuración. Probar «cartelera» y contrastar la respuesta con las funciones vigentes en PostgreSQL. Una respuesta HTTP 200 con `kind: unavailable` sigue siendo un fallo.

## Agente de cartelera de la V2 oculta

El bloque **AI Agent** de Brain Studio interpreta peticiones como «Mi pareja y yo salimos de la oficina mañana después de las siete de la noche, ¿qué función nos recomiendas?». El reloj de la demo toma el 18 de diciembre de 2026 como hoy en Lima. El precio y las plazas se leen en cada búsqueda.

1. **Preparar turno** firma las solicitudes de inventario. Admite recomendaciones al buscar o comparar opciones sin un apartado ni una selección de butacas. Las consultas directas de títulos, Marvel, acción, Pixar, duración, edad, pago y asientos se resuelven mediante reglas. El control de datos sensibles reduce la exposición, pero no anonimiza cualquier frase. Usar únicamente datos ficticios.
2. **Inventario de prueba** consulta el servicio. **Condicional** toma la salida Recomendación si `cineUsarIA` vale `si`. El resto va directamente a **Mostrar resultado**.
3. **AI Agent** recibe `cineConsulta` y una marca efímera de nueve dígitos. Debe terminar en un turno con `end_function`. No tiene herramientas ni memoria de conversaciones anteriores habilitadas. Studio guarda `saveInMemory.content` en `cineIntencion`. En Probar se observaron dos formatos. El texto puede venir en `resumen` o en `properties.resumen.const` dentro de un esquema cerrado. Se espera la marca, el separador `|` y el resumen.
4. **Validar filtros** solo se ejecuta en caso de éxito. Admite una cantidad de una o dos entradas, un título de la demo, hoy o mañana y una condición horaria de 24 horas. También admite «cartelera». Ignora respuestas con otras propiedades o con una marca ausente o ajena. Si hay error, expiración o salida inválida, se conserva la consulta original.
5. **Mostrar resultado** contrasta los filtros con la cartelera. Conserva el resultado original si el resumen pierde o contradice una preferencia que ya se había reconocido. El comprador elige explícitamente. Las operaciones sobre plazas y pagos simulados siguen en el servicio existente.

### Verificación sin consumo de IA

Desde la raíz, `node --test test/studio-agent.test.ts test/verify-studio-agent.test.ts` ejecuta el recorrido local con respuestas controladas y comprueba que el verificador detecte cambios en el grafo. Requiere el PostgreSQL local de pruebas para el recorrido con apartado.

Para contrastar una exportación privada, guardar únicamente el objeto del workflow de la V2 oculta en una carpeta ignorada por Git. `node src/verify-studio-agent.ts <archivo> <origen>` lee esa copia y compara su código, enlaces, instrucciones, contexto y herramientas con el modelo local. El origen es el identificador de proyecto y flujo usado al compilar la sonda. El verificador no ejecuta el JavaScript descargado. Conservar la copia anterior como respaldo.

### Cartelera, selección y pago en Probar

La [migración de cartelera](../../supabase/migrations/20261214001000_cine_cartelera.sql) añade diez funciones a las cinco iniciales. Aplica la sentencia completa tras las dos migraciones anteriores. Las pruebas PostgreSQL comparan las filas con [las fichas de la demo](../../src/films.ts), que también se integran en el código de Studio. Si cambian los títulos o las salas hay que actualizar ambos y volver a compilar. El inventario compartido determina la disponibilidad, los importes y los vencimientos. Las edades y las versiones de audio son orientativas de la demo.

1. Abre **Cine WhatsApp Demo V2 → Probar → Detallado**. El reloj de cartelera toma el 18 de diciembre de 2026 como hoy. El apartado usa diez minutos reales de reloj del inventario.
2. Escribe «Nueva búsqueda», «Dos entradas para una película de Marvel hoy» y «Dale». La respuesta muestra el mapa actualizado. Pide «dos juntas en el centro» o indica dos códigos libres juntos. Una propuesta espera «sí». Una elección explícita como «A3 y A4» solicita el apartado de ambas en una sola operación.
3. «¿Cuánto tiempo me queda?» conserva el vencimiento. Para liberar un apartado antes del pago, escribe «cancelar» y confirma con «sí». La compra de prueba solo comienza al solicitar el pago expresamente.
4. «Quiero pagar» debe emitir una sola orden DEMO en soles. «Mi reserva» recupera el estado. La palabra «aprobar» no confirma la operación. La pasarela tiene que devolver la orden y la referencia correctas antes del vencimiento. Ante datos incompletos o tardíos el chat solicita revisión. No volver a pagar. Solo un estado confirmado por inventario muestra el comprobante QR ficticio. Su lectura en formato de texto depende de la fuente monoespaciada del cliente.
5. Para la comprobación con IA, desde una búsqueda sin selección, escribe «Tuve un día pesado, quiero distraerme con algo ligero hoy». Revisa **AI Agent** y **Validar filtros**. El sistema vuelve a contrastar la sugerencia con las funciones disponibles. Limita las consultas a tres por sesión mediante un contador de memoria con caducidad de una hora y reutiliza un resumen válido de la misma consulta y contexto durante diez minutos. El contador ayuda a controlar el consumo de turnos sucesivos y no constituye un límite de facturación de la cuenta.

El filtro de IA admite el título y el día en cualquier orden. Por ejemplo, «hoy Toy Story» y «Toy Story hoy» se normalizan al mismo resumen. Los campos duplicados, la marca de otro turno o instrucciones fuera del vocabulario se descartan. Para reproducir la respuesta observada sin consumir créditos, `node --test test/studio-agent.test.ts` usa datos controlados.

La pasarela de esta demo devolvió un indicador `live_mode=true` junto al descriptor ficticio. En la rama de éxito del nodo nativo solo se admite ese caso cuando la simulación está vinculada por una firma interna al intento, comprador ficticio, vendedor, ejecución y orden de prueba. También se comprueban importe, moneda, captura, ausencia de devoluciones y plazo. Esta comprobación está destinada únicamente al simulador. Requiere otra prueba alojada para comprobar el recorrido completo hasta el QR. Ante una discrepancia, conservar la referencia y evitar otro pago para el mismo intento.

Para reconstruir una exportación privada de la V2 de 18 nodos, `node src/studio-refresh.ts <origen> <destino>` valida los enlaces y la configuración y crea un archivo nuevo. Conserva ambas copias fuera de Git. Verifica la simulación de publicación antes de activar solo la V2 oculta. Para revertir, restaura la copia privada anterior de la V2 y comprueba la compatibilidad de la cartelera antes de reanudar pruebas. Nunca elimines funciones con reservas para deshacer el cambio.

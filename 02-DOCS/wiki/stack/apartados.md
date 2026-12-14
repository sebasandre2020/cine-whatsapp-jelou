# Probar apartados de cine en PostgreSQL

La demo incluye [triaje](triaje.md), selección de butacas y recuperación de un apartado por su titular. Cada ejecución crea una base de prueba nueva con cinco funciones de cine. Al terminar, se detiene el servidor y se elimina el directorio temporal. Puedes reabrir el chat durante la demo y consultar el mismo apartado. Al salir de la demo se descartan los datos.

## Preparación

Ejecuta los comandos desde la raíz del proyecto con Node.js 24 y npm 11. En PowerShell puedes usar `npm.cmd` en lugar de `npm`.

| Comando | Qué hace |
| --- | --- |
| `npm ci --ignore-scripts` | Instala las dependencias fijadas en Git, incluido el controlador de PostgreSQL. |
| `npm run pg:windows` | Opcional en Windows x64. Instala PostgreSQL 17.12 de prueba en la caché local ignorada por Git. El paquete de distribución es `@embedded-postgres/windows-x64@17.12.0-beta.19`. |
| `npm run seats` | Abre la demo con dos compradores y reloj controlado. |
| `npm run verify` | Comprueba estilo, tipos, pruebas unitarias e integración en PostgreSQL. Falla si faltan los ejecutables o no se puede conectar. |
| `npm run benchmark` | Mide 100 consultas de disponibilidad del servicio con diez clientes concurrentes. |

Si ya tienes PostgreSQL, define `PG_BIN` con la carpeta de `initdb`, `pg_ctl` y `postgres`. También se pueden instalar en el directorio de comandos del sistema. En Linux ejecuta la prueba como un usuario sin privilegios. Se requiere abrir conexiones a la interfaz local `127.0.0.1`. No se necesitan Docker, credenciales de otra base, WhatsApp ni una cuenta de pagos.

[El entorno temporal](../../../test/support/postgres.ts) utiliza un puerto libre, una contraseña aleatoria y autenticación SCRAM. Solo carga datos ficticios. El usuario administrador del clúster temporal sirve exclusivamente para inicializar y probar la demo. Un despliegue requerirá credenciales separadas y privilegios mínimos.

## Recorrido de prueba

En la terminal de la demo, escribe lo siguiente, una línea por turno. El reloj comienza a las 17:00 del 18 de diciembre de 2026 en Lima.

| Entrada | Qué comprobar |
| --- | --- |
| Dos para La última señal hoy por la noche | F2, 20:30 y dos entradas por S/ 40,00. |
| Sí | Pregunta por la primera butaca y muestra las disponibles. |
| B2 | Pide una segunda butaca. B2 todavía está libre para otros compradores. |
| B3 | Muestra el apartado de prueba, ambas butacas, referencia, total y vencimiento a las 17:10. |
| `/b` y luego «mi reserva» | Cambia al cliente B. No devuelve datos del cliente A. |
| `/a`, `/reabrir` y luego «mi reserva» | Reabre el chat del cliente A y recupera la misma referencia y hora límite. |
| `/10` y luego «mi reserva» | Avanza diez minutos. A las 17:10 ya venció el apartado y las dos butacas están disponibles. |
| `/salir` | Detiene el entorno temporal. |

Para comprobar la cancelación, escribe «cancelar» y después «sí» antes de adelantar el reloj. «Cambiar» requiere confirmación y permite elegir de nuevo. Si se pierde la respuesta a la solicitud, «reintentar» recupera el estado con la misma clave. El resumen es un apartado de prueba. El pago y la emisión de entradas quedan pendientes.

## Contrato local de la etapa 3

[El adaptador de prueba](../../../test/booking-demo.ts) selecciona la identidad de A o B y firma el comando completo con [ChannelAuth](../../../src/auth.ts). Se usa HMAC-SHA256, un código que permite comprobar la integridad con una clave compartida. El contrato local de versión 1 admite solicitudes de menos de 60 segundos. Una clave aleatoria vive solo durante la demo. El servicio deriva un identificador de titular del canal y el contacto. Las tablas no almacenan mensajes ni datos de contacto. El mecanismo real para acreditar el origen de los eventos de Jelou necesita validación independiente.

| Comando firmado | Acción del [servicio](../../../src/reservations.ts) |
| --- | --- |
| `catalog` | Devuelve precios, fechas y butacas libres. Excluye los cupos de funciones iniciadas. |
| `hold` | Recibe función, una o dos plazas y clave de solicitud. El precio y el vencimiento proceden del servicio. Un conflicto devuelve alternativas. |
| `status` | Recupera una referencia del titular o su última reserva. Una referencia ajena y una inexistente reciben la misma respuesta. |
| `change` y `cancel` | Cierran solo el apartado vigente del titular, por referencia, después de la confirmación en el chat. |

Los [resultados](../../../src/contracts.ts) tienen códigos estables. `key_reused` rechaza otra selección con una clave ya usada. `already_held` dirige al apartado activo. `unavailable` exige consultar o repetir con la misma clave porque el resultado puede haberse guardado. El campo interno `requestKey` permite distinguir el cierre de una solicitud previa del vencimiento del apartado actual. No se muestra al comprador.

## Concurrencia y vencimiento

Una transacción usa [una sola conexión](https://node-postgres.com/features/transactions). El servicio serializa los cambios por titular y bloquea las filas de la función y las butacas en orden de código. Después de esperar, vuelve a leer la disponibilidad con el [aislamiento Read Committed de PostgreSQL](https://www.postgresql.org/docs/17/transaction-iso.html). De este modo incorpora los cambios confirmados durante la espera. Las filas de [inventario](../../../src/inventory.ts), la referencia y la clave de la operación se actualizan en la misma transacción.

El reloj se consulta después de adquirir los bloqueos. El apartado vence al cumplirse diez minutos o al empezar la función, lo que ocurra primero. En el instante límite la plaza ya puede reasignarse. Un apartado cerrado o vencido se conserva como historial y deja de descontar plazas. Consultar la referencia anterior no modifica la nueva.

[Las pruebas de integración](../../../test/reservations.test.ts) mantienen B2 bloqueada hasta observar dos conexiones en espera. Al liberarla, una solicitud obtiene B2 y la otra recibe alternativas que incluyen B3. Otra prueba provoca un fallo al guardar la clave, después de asignar las plazas, y comprueba la reversión completa. También se adelanta el reloj durante una espera hasta el inicio de la función.

Consulta los [resultados medidos](../sdd/progress/reserva-cine-whatsapp.md) y la [revisión](../sdd/reviews/reserva-cine-whatsapp.md) antes de integrar la etapa.

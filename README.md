# Cine por WhatsApp con Jelou

Aplicación de demostración para buscar una función de cine, apartar una o dos butacas, pagar con Mercado Pago en modo de prueba y recuperar el comprobante desde el chat de Brain Studio.

**Alcance verificado.** La V2 se probó en el simulador de WhatsApp de Brain Studio. El formulario de Mercado Pago se abre fuera del chat y el resultado vuelve al flujo. El QR es ficticio. La validación en el canal físico de WhatsApp sigue pendiente.

[Documentación técnica](02-DOCS/wiki/index.md) · [Integración con Jelou](01-TOOLS/JELOU/README.md) · [Especificación funcional](02-DOCS/wiki/sdd/specs/reserva-cine-whatsapp.md) · [Migraciones](supabase/migrations/)

## Cómo funciona

En una búsqueda como «Quiero dos entradas para Avengers mañana», el flujo reconoce la película, la cantidad y el día. Si el cliente pide una recomendación abierta, el agente puede proponer filtros. El flujo los valida contra la cartelera antes de mostrar resultados.

```mermaid
flowchart LR
    U["Chat de prueba"] <--> B["Brain Studio"]
    B -->|"Preferencia abierta"| A["AI Agent"]
    A -->|"Propuesta de filtros"| B
    B -->|"POST firmado"| F["Jelou Functions"]
    F -->|"Disponibilidad y estado"| B
    F <--> P[("PostgreSQL en Supabase")]
    B -->|"Orden de prueba"| M["Mercado Pago DEMO"]
    M -->|"Resultado del pago"| B
```

- **Elección.** El cliente puede enviar dos códigos juntos o pedir una pareja contigua. Una propuesta espera confirmación y deja libres las plazas.
- **Apartado.** PostgreSQL verifica ambas butacas en una transacción. El plazo máximo es de diez minutos y termina antes si empieza la función.
- **Pago.** El bloque nativo recibe el importe del inventario. El botón puede durar treinta minutos. Su vigencia no amplía el plazo del apartado. Los resultados tardíos o sin evidencia suficiente pasan a revisión.
- **Comprobante.** Tras validar el pago y la asignación de las butacas, el chat muestra el QR de prueba. «Mi reserva» consulta la operación más reciente del titular.

## Inicio rápido

Usa Node.js 24 y npm 11. Los siguientes comandos instalan las dependencias, muestran la cartelera de ejemplo y abren la conversación local.

```sh
npm ci
npm run demo
npm run chat
```

En la terminal, prueba `Dos para La última señal hoy por la noche`. Escribe `salir` para terminar. Esta demo de consola llega hasta la elección de función y cantidad. La V2 de Brain Studio incorpora la cartelera ampliada, el agente y el pago de prueba.

### Inventario y pruebas locales

La suite usa PostgreSQL temporal en la interfaz local. En Windows, `npm run pg:windows` instala los binarios de prueba dentro de `.rsc/`. En otros sistemas, instala PostgreSQL 17 y coloca `initdb`, `pg_ctl` y `postgres` en `PATH`, o define `PG_BIN` con el directorio que los contiene. Ejecuta las pruebas con un usuario sin privilegios de administrador del sistema en Linux.

| Comando | Resultado |
|---|---|
| `npm run seats` | Abre una demo de apartados con dos compradores y una base de datos temporal. |
| `npm test` | Ejecuta las pruebas de Node.js con datos ficticios. |
| `npm run verify` | Revisa el formato y el código con Biome, compila TypeScript y ejecuta las pruebas. |

La [guía de apartados](02-DOCS/wiki/stack/apartados.md) detalla las pruebas de concurrencia y expiración. La suite local funciona sin credenciales de Jelou, pagos ni llamadas al modelo.

## Configurar una instalación propia

Esta publicación incluye código, pruebas y documentación. Las credenciales, los identificadores de instalación y las exportaciones de cuenta se conservan fuera del repositorio.

1. **Datos.** Prepara un proyecto de pruebas siguiendo la [guía de PostgreSQL](02-DOCS/wiki/stack/postgresdb.md). Revisa las [tres migraciones SQL](supabase/migrations/) en orden de fecha antes de aplicarlas. La cartelera de ejemplo usa el 18 y el 19 de diciembre de 2026 en Lima. El inventario comprueba el reloj de la base de datos. Para otras fechas, adapta también las [funciones de cine](src/films.ts), la [fecha simulada](src/fixture.ts) y las pruebas asociadas.
2. **Servicio.** El [servicio en Deno](01-TOOLS/JELOU/compatibilidad/servicio.ts) valida la petición y conecta con PostgreSQL mediante `pg`. Configura los secretos de tu entorno en Jelou. La [guía de integración](01-TOOLS/JELOU/README.md) explica el contrato de firma, el acceso al inventario y el empaquetado.
3. **Flujo.** La URL de despliegue se sustituyó en esta copia por `https://cine-reservas-demo.example.invalid`. Antes de generar una V2 para tu entorno, sustituye ese valor por la URL HTTPS de tu propia función de pruebas en `src/` y `test/`. Conserva la validación estricta del destino y vuelve a ejecutar `npm run verify`.
4. **Brain Studio.** Configura la integración nativa de Mercado Pago en entorno DEMO, país PE y moneda PEN. Las herramientas de integración y actualización requieren exportaciones privadas compatibles de tu proyecto. Comprueba la configuración del modelo y los límites de consumo de tu cuenta antes de probar la rama de IA.

## Mapa del código

| Componente | Archivos de entrada |
|---|---|
| Flujo de Brain Studio y agente | [Construcción de la V2](src/studio-v2.ts), [agente y filtros](src/studio-agent.ts), [integración](src/studio-integrate.ts) |
| Conversación y elección de butacas | [Turnos](src/studio-v2-turn.ts), [preferencias](src/preferences.ts), [asientos](src/seats.ts) |
| Inventario y titularidad | [Reservas](src/reservations.ts), [transacciones](src/inventory.ts), [identidad](src/auth.ts) |
| Pago y comprobante | [Bloque nativo](src/studio-mercado.ts), [validación](src/studio-checkout.ts), [salidas](src/studio-payment-output.ts), [QR](src/ticket.ts) |
| Verificación | [Pruebas automatizadas](test/), [criterios de revisión](REVIEW.md) |

Las [decisiones de diseño](02-DOCS/wiki/sdd/decisions.md) y la [bitácora del desarrollo](02-DOCS/wiki/sdd/progress/reserva-cine-whatsapp.md) describen las etapas previas. Los identificadores de versiones anteriores pertenecen al historial de trabajo original.

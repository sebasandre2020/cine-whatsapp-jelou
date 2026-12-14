# Cine por WhatsApp con Jelou

**Español** · [English](README.en.md)

[![Ver la demo en YouTube (en español)](assets/youtube-es.svg)](https://youtu.be/Gw6umJOOuGs)

![Jelou Brain Studio](https://img.shields.io/badge/Jelou-Brain_Studio-006D77?style=flat)
![WhatsApp](https://img.shields.io/badge/WhatsApp-167D50?style=flat&logo=whatsapp&logoColor=white)
![OpenAI](https://img.shields.io/badge/OpenAI-232F3E?style=flat)
![Mercado Pago DEMO](https://img.shields.io/badge/Mercado_Pago-DEMO-0077B6?style=flat&logo=mercadopago&logoColor=white)
<br>
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat&logo=typescript&logoColor=white)
![Node.js 24](https://img.shields.io/badge/Node.js-24-417E38?style=flat&logo=nodedotjs&logoColor=white)
![Deno](https://img.shields.io/badge/Deno-181818?style=flat&logo=deno&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-167653?style=flat&logo=supabase&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-336791?style=flat&logo=postgresql&logoColor=white)

Un asistente de cine para buscar una función, elegir una o dos butacas y pagar con Mercado Pago en modo de prueba. La conversación ocurre en el chat de WhatsApp integrado en Brain Studio. El formulario de pago se abre en Mercado Pago. Una vez confirmada la reserva, el comprobante con el QR de prueba llega al chat.

## Índice

- [Cómo funciona](#cómo-funciona)
- [Tecnologías y arquitectura](#tecnologías-y-arquitectura)
- [Limitaciones](#limitaciones)
- [Inicio rápido](#inicio-rápido)
- [Inventario y pruebas locales](#inventario-y-pruebas-locales)
- [Configurar una instalación propia](#configurar-una-instalación-propia)
- [Mapa del código](#mapa-del-código)

## Cómo funciona

En Brain Studio, el cliente puede escribir `Quiero dos entradas para Avengers mañana`. El flujo reconoce el título, la cantidad y el día mediante reglas. Ante una petición abierta como `Quiero distraerme con algo ligero hoy`, el agente puede proponer filtros que el flujo contrasta con la cartelera.

| Etapa | Qué ocurre en el chat |
|---|---|
| Elegir una función | El cliente consulta el horario, la sala y el precio. Al aceptar la función, ve las plazas disponibles. |
| Seleccionar butacas | Puede enviar `B2 y B3` en un solo mensaje o pedir `Dos juntas en el centro`. La sugerencia espera confirmación. |
| Apartar | PostgreSQL comprueba las dos plazas en una transacción. Si otra persona tomó una, el sistema descarta el apartado completo y actualiza la disponibilidad. |
| Pagar | Con `Quiero pagar`, el flujo solicita el enlace por el importe del apartado. Mercado Pago devuelve el resultado a Brain Studio. |
| Recuperar el comprobante | `Mi reserva` consulta la última operación del titular. Si está confirmada, el chat vuelve a generar el QR con la misma referencia. |

## Tecnologías y arquitectura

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

| Tecnología | Responsabilidad |
|---|---|
| Jelou Brain Studio y WhatsApp | Gestionar la conversación y mostrar las respuestas en el simulador integrado. |
| AI Agent de Jelou con OpenAI | Interpretar preferencias abiertas de películas. Las reglas y el inventario controlan las reservas y los pagos. |
| TypeScript, Node.js 24 y esbuild | Implementar la lógica, probarla localmente y empaquetarla como JavaScript para Brain Studio. |
| Jelou Functions, Deno, Zod y `pg` | Validar los comandos y su firma, y conectar el servicio de reservas con PostgreSQL. |
| Supabase y PostgreSQL | Guardar la cartelera, comprobar la disponibilidad y actualizar las reservas de forma transaccional. |
| Mercado Pago y `uqr` | Procesar el pago de prueba mediante el bloque nativo y generar el QR a partir de la referencia confirmada. |

## Limitaciones

- **Canal de WhatsApp.** Durante el desarrollo de la demo, el canal de WhatsApp para aplicaciones sandbox gratuitas estaba inactivo. Por ese motivo, las pruebas se realizaron en el **chat de WhatsApp integrado en Brain Studio**, desde el botón **Probar**. Queda pendiente validar el recorrido en la aplicación de WhatsApp.
- **Pagos de prueba.** La integración utiliza Mercado Pago en modo DEMO para Perú, en soles (PEN). El comprobante y el QR son ficticios y carecen de validez como entrada al cine.
- **Vencimientos.** Las butacas se apartan hasta diez minutos o hasta el inicio de la función, lo que ocurra primero. El botón de pago puede durar treinta minutos. Si la aprobación llega tarde o faltan datos para verificarla, el pago queda en revisión.
- **Cartelera fija.** Los ejemplos usan el 18 y 19 de diciembre de 2026 en Lima. El inventario consulta el reloj de la base de datos, por lo que hay que actualizar las fechas para apartar butacas después de esas funciones.

## Inicio rápido

Usa Node.js 24 y npm 11. Los siguientes comandos instalan las dependencias, muestran la cartelera de ejemplo y abren la conversación local.

```sh
npm ci
npm run demo
npm run chat
```

En la terminal, prueba `Dos para La última señal hoy por la noche`. Escribe `salir` para terminar. Esta demo de consola llega hasta la elección de función y cantidad. La V2 de Brain Studio incorpora la cartelera ampliada, el agente y el pago de prueba.

## Inventario y pruebas locales

La suite usa PostgreSQL temporal en la interfaz local. En Windows, `npm run pg:windows` instala los binarios de prueba dentro de `.rsc/`. En otros sistemas, instala PostgreSQL 17 y coloca `initdb`, `pg_ctl` y `postgres` en `PATH`, o define `PG_BIN` con el directorio que los contiene. Ejecuta las pruebas con un usuario sin privilegios de administrador del sistema en Linux.

| Comando | Resultado |
|---|---|
| `npm run seats` | Abre una demo de apartados con dos compradores y una base de datos temporal. |
| `npm test` | Ejecuta las pruebas de Node.js con datos ficticios. |
| `npm run verify` | Revisa el formato y el código con Biome, compila TypeScript y ejecuta las pruebas. |

La [guía de apartados](02-DOCS/wiki/stack/apartados.md) detalla las pruebas de concurrencia y expiración. La suite local funciona sin credenciales de Jelou, pagos ni llamadas al modelo.

## Configurar una instalación propia

Esta publicación incluye código, pruebas y documentación. Las credenciales, los identificadores de instalación y las exportaciones de cuenta se conservan fuera del repositorio.

1. **Datos.** Prepara un proyecto de pruebas siguiendo la [guía de PostgreSQL](02-DOCS/wiki/stack/postgresdb.md). Revisa las [tres migraciones SQL](supabase/migrations/) en orden de fecha antes de aplicarlas. Para cambiar las fechas, actualiza también las [funciones de cine](src/films.ts), la [fecha simulada](src/fixture.ts) y las pruebas asociadas.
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

[Documentación técnica](02-DOCS/wiki/index.md) · [Integración con Jelou](01-TOOLS/JELOU/README.md) · [Especificación funcional](02-DOCS/wiki/sdd/specs/reserva-cine-whatsapp.md) · [Migraciones](supabase/migrations/)

Las [decisiones de diseño](02-DOCS/wiki/sdd/decisions.md) y la [bitácora del desarrollo](02-DOCS/wiki/sdd/progress/reserva-cine-whatsapp.md) describen las etapas previas. Los identificadores de versiones anteriores pertenecen al historial de trabajo original.

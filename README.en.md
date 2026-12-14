# Movie tickets on WhatsApp with Jelou

[Español](README.md) · **English**

[![Watch the demo on YouTube (in Spanish)](assets/youtube-en.svg)](https://youtu.be/Gw6umJOOuGs)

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

A movie booking assistant that lets customers find a showtime, select one or two seats, and pay through Mercado Pago in test mode. The conversation takes place in Brain Studio’s built-in WhatsApp chat. The checkout form opens in Mercado Pago. Once the booking is confirmed, the customer receives a receipt with a test QR code in the chat.

## Table of contents

- [How it works](#how-it-works)
- [Technology and architecture](#technology-and-architecture)
- [Limitations](#limitations)
- [Quick start](#quick-start)
- [Inventory and local tests](#inventory-and-local-tests)
- [Setting up your own environment](#setting-up-your-own-environment)
- [Code map](#code-map)

## How it works

The assistant understands Spanish. The examples below include the Spanish text to enter in the chat and its English meaning.

For `Quiero dos entradas para Avengers mañana` (“I want two tickets for Avengers tomorrow”), rules identify the movie, ticket count, and date. For an open-ended request like `Quiero distraerme con algo ligero hoy` (“I’d like to unwind with something light today”), the AI agent can suggest filters. The workflow checks them against the available screenings.

| Stage | What happens in the chat |
|---|---|
| Choose a screening | The customer checks the showtime, auditorium, and price. Selecting the screening brings up the seat map. |
| Select seats | The customer can send `B2 y B3` (“B2 and B3”) together or ask for `Dos juntas en el centro` (“Two seats together in the middle”). A suggested pair requires confirmation. |
| Hold seats | PostgreSQL checks both seats in one transaction. If someone else has taken one, the entire request is declined and the workflow refreshes availability. |
| Pay | With `Quiero pagar` (“I want to pay”), the workflow requests a checkout link for the amount on the hold. Mercado Pago sends the result back to Brain Studio. |
| Retrieve the receipt | `Mi reserva` (“My booking”) retrieves the customer’s latest reservation. If confirmed, the chat regenerates the QR code using the same reference. |

## Technology and architecture

```mermaid
flowchart LR
    U["Test chat"] <--> B["Brain Studio"]
    B -->|"Open-ended request"| A["AI Agent"]
    A -->|"Suggested filters"| B
    B -->|"Signed POST"| F["Jelou Functions"]
    F -->|"Availability and status"| B
    F <--> P[("PostgreSQL on Supabase")]
    B -->|"Test order"| M["Mercado Pago DEMO"]
    M -->|"Payment result"| B
```

| Technology | Responsibility |
|---|---|
| Jelou Brain Studio and WhatsApp | Manage the conversation and display responses in the built-in simulator. |
| Jelou AI Agent with OpenAI | Interpret open-ended movie preferences. Rules and the inventory service control bookings and payments. |
| TypeScript, Node.js 24, and esbuild | Implement the logic, test it locally, and bundle it as JavaScript for Brain Studio. |
| Jelou Functions, Deno, Zod, and `pg` | Validate commands and signatures, then connect the booking service to PostgreSQL. |
| Supabase and PostgreSQL | Store showtimes, check availability, and update reservations in a transaction. |
| Mercado Pago and `uqr` | Process the test payment through the native integration and generate a QR code from the confirmed booking reference. |

## Limitations

- **WhatsApp channel.** The WhatsApp channel for free sandbox applications was inactive when this demo was developed. Testing therefore took place in **Brain Studio’s built-in WhatsApp chat** using the **Probar** (Test) button. The end-to-end flow in the WhatsApp app remains unverified.
- **Test payments.** The integration uses Mercado Pago’s DEMO environment for Peru in Peruvian soles (PEN). The receipt and QR code are test artifacts and cannot be used for admission.
- **Expiration.** A seat hold lasts up to ten minutes or until the screening starts, whichever comes first. The payment button can remain available for thirty minutes. Late approvals and payments with insufficient verification data go to review.
- **Fixed schedule.** Sample screenings are set for December 18 and 19, 2026, in Lima. The inventory service uses the database clock, so update the dates before testing holds after those screenings have passed.

## Quick start

Use Node.js 24 and npm 11. Run these commands to install dependencies, display the sample schedule, and start a local chat.

```sh
npm ci
npm run demo
npm run chat
```

In the terminal, try `Dos para La última señal hoy por la noche` (“Two tickets for La última señal tonight”). Type `salir` to quit. The console demo ends after the customer chooses a screening and ticket count. The Brain Studio V2 workflow includes the expanded schedule, AI agent, and test checkout.

## Inventory and local tests

The test suite runs a temporary PostgreSQL instance on the loopback interface. On Windows, `npm run pg:windows` installs the test binaries under `.rsc/`. On other systems, install PostgreSQL 17 and put `initdb`, `pg_ctl`, and `postgres` on your `PATH`, or set `PG_BIN` to their directory. On Linux, run the tests as a non-root user.

| Command | Result |
|---|---|
| `npm run seats` | Opens a seat-hold demo with two customers and a temporary database. |
| `npm test` | Runs the Node.js test suite with fictional data. |
| `npm run verify` | Checks formatting and code quality with Biome, compiles TypeScript, and runs the tests. |

The [seat-hold guide](02-DOCS/wiki/stack/apartados.md) covers concurrency and expiration tests. Local tests run without Jelou credentials, payments, or model calls.

## Setting up your own environment

This repository contains code, tests, and documentation. Credentials, installation identifiers, and account exports are kept private.

1. **Database.** Prepare a test project using the [PostgreSQL guide](02-DOCS/wiki/stack/postgresdb.md). Review the [three SQL migrations](supabase/migrations/) in chronological order before applying them. If you change the dates, update the [screenings](src/films.ts), [simulated date](src/fixture.ts), and related tests as well.
2. **Service.** The [Deno service](01-TOOLS/JELOU/compatibilidad/servicio.ts) validates requests and connects to PostgreSQL through `pg`. Configure your environment secrets in Jelou. The [integration guide](01-TOOLS/JELOU/README.md) covers request signing, inventory access, and packaging.
3. **Workflow.** This public copy uses `https://cine-reservas-demo.example.invalid` as a placeholder. Before generating a V2 workflow for your environment, replace that value in `src/` and `test/` with the HTTPS URL of your own test function. Keep strict destination validation in place and rerun `npm run verify`.
4. **Brain Studio.** Configure the native Mercado Pago integration for the DEMO environment, country PE, and currency PEN. The integration and update tools require compatible private exports from your project. Check your account’s model settings and usage limits before testing the AI branch.

## Code map

| Component | Entry points |
|---|---|
| Brain Studio workflow and agent | [V2 builder](src/studio-v2.ts), [agent and filters](src/studio-agent.ts), [integration](src/studio-integrate.ts) |
| Conversation and seat selection | [Turns](src/studio-v2-turn.ts), [preferences](src/preferences.ts), [seats](src/seats.ts) |
| Inventory and ownership | [Reservations](src/reservations.ts), [transactions](src/inventory.ts), [identity](src/auth.ts) |
| Payment and receipt | [Native integration](src/studio-mercado.ts), [validation](src/studio-checkout.ts), [payment events](src/studio-payment-output.ts), [QR code](src/ticket.ts) |
| Verification | [Automated tests](test/), [review criteria](REVIEW.md) |

[Technical documentation](02-DOCS/wiki/index.md) · [Jelou integration](01-TOOLS/JELOU/README.md) · [Functional specification](02-DOCS/wiki/sdd/specs/reserva-cine-whatsapp.md) · [Migrations](supabase/migrations/)

The supporting documents are in Spanish. The [design decisions](02-DOCS/wiki/sdd/decisions.md) and [development log](02-DOCS/wiki/sdd/progress/reserva-cine-whatsapp.md) describe earlier stages. Previous revision identifiers refer to the original development history.

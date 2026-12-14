# Ejecutar el catálogo local

La [cartelera de referencia](../sdd/specs/reserva-cine-whatsapp.md#cartelera-de-referencia) permite validar búsquedas sin conectarse a WhatsApp ni realizar reservas. El reloj simula el 18 de diciembre de 2026 a las 17:00 de Lima.

## Reproducción

Desde la raíz del repositorio, usar Node.js 24.15.0 y npm 11.12.1. En Windows, `npm.cmd` sirve para invocar npm desde PowerShell. Las pruebas completas requieren [PostgreSQL local](apartados.md#preparación). La demo del catálogo funciona por separado.

| Comando | Resultado |
| --- | --- |
| `npm ci --ignore-scripts` | Instala las dependencias fijadas en el archivo de bloqueo, sin ejecutar scripts de instalación. |
| `npm run demo` | Muestra las cinco funciones, sus fechas, horarios, títulos, plazas y precios. |
| `npm run verify` | Comprueba formato y análisis estático con Biome, compila TypeScript y ejecuta las pruebas con el motor de Node. |
| `npm test` | Ejecuta únicamente las pruebas locales en TypeScript. |

## Ejemplo de consulta estructurada

Este comando, desde la raíz, busca en la cartelera el 19 de diciembre desde las 18:00 para dos personas. Debe devolver F4 y F5.

```sh
node --input-type=module -e "import {searchShows} from './src/catalog.ts'; import {demoCatalog, DEMO_INSTANT} from './src/fixture.ts'; console.log(searchShows(demoCatalog(), {day:'2026-12-19',from:{time:'18:00',inclusive:true},quantity:2},new Date(DEMO_INSTANT)))"
```

El [contrato de consulta](../../../src/catalog.ts) recibe una instantánea de las butacas libres de cada función. Elige por hora de inicio en Lima. Distingue cuatro respuestas, resultados que pueden estar vacíos, títulos ambiguos, filtro inválido o catálogo indisponible. La [cartelera ficticia](../../../src/fixture.ts) crea un conjunto independiente de butacas por función. El importe se representa en céntimos.

El código usa TypeScript 5.9.3 con módulos NodeNext, `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` y sintaxis de tipos que Node puede retirar. El compilador emite JavaScript en `dist/`. No hay dependencias de ejecución externas. La interpretación de texto libre y la selección conversacional corresponden a la siguiente etapa.

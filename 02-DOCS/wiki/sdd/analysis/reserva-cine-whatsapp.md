---
type: analysis
timestamp: 2026-12-13T21:05:00Z
---

# Coherencia de la fase 1 · 13 de diciembre de 2026

**GATE: PASS** · 0 críticos, 0 altos, 1 medio. Revisión documental del [plan aprobado y sus tareas](../plans/reserva-cine-whatsapp.md), la [especificación](../specs/reserva-cine-whatsapp.md) y la [constitución](../constitution.md). No demuestra que se hayan ejecutado las pruebas.

| Requisito | Plan | Tarea | Cobertura prevista |
| --- | --- | --- | --- |
| C01, C06–C10 · Cobro y recuperación | §§3–5, 7 | T007–T009 | Aprobación y rechazo en dispositivo. Demoras y repetición controladas. |
| C02–C05 · Cupo y apartados | §§3–5 | T002, T005 | El catálogo filtra. La transacción se verifica con dos conexiones. |
| C11, C12 · Titular y caducidad | §§3–5 | T005, T006, T008 | Separar cuando hay orden incierta de cuando no se emitió. |
| C03, C11, C12 sin orden · Compatibilidad de la demo V2 | §6 y principio 8 | T008-F1 | Usar contactos ficticios, PostgreSQL efímero y medición local. El SDK local no acredita la autenticación ni la conectividad alojadas. |
| C02, C03, C05, C11 y C12 sin orden · Inventario privado | §§0, 4 y 6 | T008-F2 | Comprobar migración, privilegios y operaciones con PostgreSQL efímero. En la nube verificar el proyecto Free aislado, los datos y el cifrado antes de conectar el servicio. |
| C02, C03, C05, C11 y C12 sin orden · Servicio | §§0, 3, 4 y 6 | T008-F3 | Probar [permisos y plazos](../../../../test/hosted.test.ts) y [firma, TLS y acceso por titular](../../../../01-TOOLS/JELOU/compatibilidad/prueba-servicio.ts) en local. Falta validar el trayecto alojado. |
| C05, C09, C11 y C12 en simulación | §§3, 4 y 6 | T008-F4 | Las [pruebas de pago ficticio](../../../../test/demo-pay.test.ts) verifican el estado terminal y el inventario tras la espera. |
| C03, C08, C11–C22 en simulación | §§2–6 | T008-F5 y T008-F6 | [Pruebas locales del grafo](../../../../test/studio-v2.test.ts) y [comprobación alojada de V2](../progress/reserva-cine-whatsapp.md#13-de-diciembre-de-2026--subetapa-56-comprobación-de-la-demo-alojada). En Studio se probó el chat de un usuario. La disputa entre dos titulares sintéticos se comprobó en el servicio alojado. |
| C13–C20 · Triaje | §§2–5 | T001–T004 | Filtros estructurados separados de la comprensión conversacional. |
| C21, C22 · Cambios y mensajes | §§3–5 | T004, T008, T009 | Opciones vigentes, estados y lectura sin iconos. |
| C23–C26 · Agente nativo | §§2, 3 y extensión de la demo | T008-F7 | Probar una petición coloquial, una duda, rechazo de resultados inválidos, aislamiento de operaciones y participación real del bloque en Studio. |

Los principios de calidad y privacidad aplican a cada etapa. La etapa local no requiere datos personales ni conexiones externas. No se detectaron tareas sin requisito, contradicciones ni duplicaciones. T009 verifica el conjunto tras las entregas parciales.

| Nº | Gravedad | Tipo | Origen | Contraste | Resolución |
| --- | --- | --- | --- | --- | --- |
| 1 | Media | Dependencia externa | Especificación C01 y C07 | Plan §7 | T007 debe observar los resultados del proveedor y la ventana del botón. Si faltan, detener T008. |

La incertidumbre externa no impide desarrollar el catálogo. Revisar cada entrega antes de continuar.

**Revisión de T008-F7.** La recomendación usa únicamente horarios y títulos verificables. El catálogo carece de sinopsis o géneros. La política de mantener al servicio como única autoridad es compatible con el nuevo bloque. El agente conversacional puede esperar un turno adicional. Verificar en el simulador el paso al flujo de reserva y la ausencia de mensajes duplicados. La prueba del canal físico queda separada.

**Revisión de T008-F9.** La autorización para DEMO resuelve el desfase de plazos únicamente en el simulador. El servidor sigue denegando una confirmación fuera de plazo. T007 y la acreditación real de T008 siguen abiertas. Usar una referencia por apartado, una única transición inicial en la base de datos y una salida de revisión si falta evidencia. La prueba del formulario en QA no demuestra la recepción del resultado de una transacción.

### Conversación y catálogo · C30–C35

| Control | Evidencia reproducible |
| --- | --- |
| C30 · aprobación | El registro de Probar mostraba el resultado bajo `value.paymentLinkResponse.gateway_response`. La ejecución posterior al plazo debe seguir en revisión. Las pruebas de checkout cubren forma interna, envoltorios, rama, orden, referencia, moneda, captura, devolución, vencimiento y duplicado. |
| C31 · elección | Una selección libre de dos butacas crea un solo intento. Si falla una, no se reserva la otra. Las sugerencias no retienen inventario. La prueba de competencia se ejecuta en PostgreSQL. |
| C32 · contexto | Confirmar un cambio requiere la respuesta posterior explícita. Una pregunta, un rechazo o un turno intermedio la invalidan. Los ensayos cubren filtros, número de entradas, correcciones y consultas de hora y precio. |
| C33 · cartelera | La migración contrasta datos y no reemplaza filas. Las fichas se verifican junto con los horarios de la demo. Los metadatos son una copia compilada para Studio y se deben publicar con sus datos de origen. |
| C34 · agente | La entrada se limita a consultas de cine. Solo se usa una propuesta de catálogo con marca correcta, formato válido, filtros compatibles y título disponible. Las pruebas simulan salidas incorrectas y repeticiones. El contador de memoria limita llamadas secuenciales y no impone un tope global si hay varias sesiones. |
| C35 · QR | La lectura del inventario del titular debe proporcionar una reserva confirmada y un comprobante coherente. El generador codifica la referencia de demostración sin transmitir datos a otro proveedor. |

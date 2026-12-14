# Revisión de jelou-test-v2

Guía ratificada con la [constitución](02-DOCS/wiki/sdd/constitution.md). Comenzar el informe con el total de hallazgos y el desglose por gravedad. Citar archivo, escenario reproducible, resultado observado y criterio afectado. Limitar los comentarios de estilo a tres.

## Qué bloquea la entrega

- El triaje pierde preferencias, repite preguntas ya resueltas, ofrece funciones fuera de filtro o aparta plazas sin selección. Un emoji es la única indicación del estado.
- Dos compras pueden obtener la misma butaca para la misma función, o una compra parcial sobrevive a un conflicto.
- El chat puede cambiar precio, identidad o estado. Una operación repetida genera dos órdenes o dos confirmaciones.
- Enviar un botón, recibir una captura, un pago pendiente o una aprobación sin correspondencia emite entradas.
- Un cobro tardío se pierde, reasigna una butaca o invita a pagar otra vez sin verificar el cobro anterior.
- Se exponen secretos, enlaces de pago, datos personales o trazas sin depurar. Una prueba usa un canal o cobro productivo.

## Cómo revisar

Contrastar el cambio con los [criterios de fase 1](02-DOCS/wiki/sdd/specs/reserva-cine-whatsapp.md). Para cambios de inventario, exigir una carrera con dos compradores. Para cobros, exigir pruebas de repetición, demora y referencia errónea. Para el flujo, comprobar una conversación de WhatsApp de prueba con evidencias depuradas.

Revisar a mano cambios en pagos, autenticación, migraciones, despliegues, permisos de rsc y publicación del canal. Esta lista orienta la revisión. No instala reglas automáticas. Excluir copias locales de skills, cachés y dependencias generadas. Revisar siempre el flujo exportado y sus datos de prueba.

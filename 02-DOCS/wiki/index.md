# Cine WhatsApp · Documentación

La [V2 de Brain Studio](../../01-TOOLS/JELOU/README.md) usa un agente opcional, inventario compartido en Supabase y Mercado Pago en modo DEMO. La prueba integrada se realizó en «Probar». La validación del canal físico sigue pendiente.

El [README](../../README.md) describe la versión publicada. Los planes, revisiones y bitácoras reflejan distintas etapas del desarrollo. Los identificadores de revisiones anteriores corresponden al historial de trabajo original.

## Qué revisar primero

| Documento | Para qué sirve |
| --- | --- |
| [PostgreSQL en Supabase Free](stack/postgresdb.md) | Esquema privado, límites de acceso y validación de la base de prueba. |
| [Validar el canal de prueba](stack/canal-pruebas.md) | Entorno de Jelou, importe, vencimiento y evidencias de aprobación y rechazo. |
| [Prueba del pago nativo](ftd/prueba-pago-nativo-jelou.md) | Ensayo de la pasarela DEMO, apertura del formulario y límites del simulador. |
| [Probar los apartados](stack/apartados.md) | Demo con PostgreSQL temporal, recuperación, cancelación y medición local. |
| [Probar el chat](stack/triaje.md) | Ejecución local, transcripciones y propuesta para el flujo de Brain Studio. |
| [Plan de fase 1](sdd/plans/reserva-cine-whatsapp.md) | Contratos, etapas, dependencias y pruebas para revisar cada entrega. |
| [Experiencia de reserva](sdd/specs/reserva-cine-whatsapp.md) | Triaje por día, horario y película, diálogos de WhatsApp y 22 criterios de aceptación. |
| [Arquitectura](stack/arquitectura.md) | Reparto de responsabilidades entre chat, inventario y cobro, con diagrama de secuencia. |
| [Principios del proyecto](sdd/constitution.md) y [guía de revisión](../../REVIEW.md) | Estándares técnicos ratificados y evidencia para aprobar una entrega. |
| [Documentación técnica de Jelou](stack/jelou.md) | Fuentes oficiales, límites del canal y validaciones pendientes. |

## Registro de especificaciones y decisiones

- [Análisis de coherencia](sdd/analysis/reserva-cine-whatsapp.md) vincula los criterios con las tareas y las pruebas pendientes.
- [Decisiones y alternativas](sdd/decisions.md) distingue lo autorizado de las propuestas.
- [Avance y pruebas](sdd/progress/reserva-cine-whatsapp.md) recoge la entrega actual, sus límites y los siguientes pasos.

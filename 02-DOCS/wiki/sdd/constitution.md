---
type: constitution
title: Principios de jelou-test-v2
description: Criterios para revisar reservas, pagos y cambios del agente de WhatsApp.
tags: [sdd, constitution]
timestamp: 2026-12-12T15:20:40Z
topic: sdd
version: v1.0.0
ratified: 2026-12-12
---

# Principios de jelou-test-v2

Versión v1.0.0 ratificada el 12 de diciembre de 2026 junto con [REVIEW.md](../../../REVIEW.md).

## Mandato del proyecto

> agente de reservas con pago por WhatsApp. Construye en la plataforma de Jelou un agente (Brain Studio) para reservar asientos de cine o de aerolínea, con una experiencia que termine en un pago por WhatsApp . Tienes libertad para definir cómo resolverlo y presentarlo. Fase 1: cumplir con el objetivo principal especificado. Fase 2: implementar mejoras de seguridad, rendimiento y fluidez. Fase 3: implementar servicios complementarios

El onboarding clasificó el proyecto como software en crecimiento, sin stack previo y con cambios por ramas y pull requests.

## Plataforma y reservas

1. Construir el agente y el recorrido de WhatsApp en Brain Studio. Conservar en Git la definición revisable del flujo, sin identificadores privados ni credenciales.
2. Reservar y confirmar desde una única autoridad transaccional. Validar que dos clientes no puedan adquirir la misma butaca de una función. La [arquitectura propuesta](../stack/arquitectura.md) separa inventario y chat.
3. Calcular el total con precios del catálogo y unidades monetarias menores enteras. Exigir coincidencia de importe, moneda, orden y operación aprobada antes de emitir una entrada.
4. Al repetir una solicitud con igual clave y contenido, conservar la misma referencia y devolver su estado actual. Nunca volver a conceder un permiso de envío ni repetir efectos. Rechazar la misma clave con contenido distinto.

## Calidad y experiencia

5. Versionar los contratos de entrada y salida. Usar identificadores opacos y fechas con zona horaria. Devolver un código estable y una acción recuperable ante errores.
6. Antes de desarrollar el servicio, fijar versiones y dependencias, activar pruebas automatizadas y exigir formato, análisis estático y tipos estrictos sin errores. Cubrir casos límite antes de corregir defectos.
7. Mostrar función, zona horaria, butacas, total y vencimiento en texto antes del pago. Permitir consultar el estado sin depender de imágenes o color. Los emojis son opcionales solo en el texto de WhatsApp y nunca sustituyen información.
8. Medir con 100 consultas de disponibilidad y 10 clientes simultáneos en pruebas. Proponer un percentil 95 de hasta 1 segundo para el servicio, sin red de WhatsApp ni pasarela. Registrar el entorno y los errores.

## Seguridad y entrega

9. Autenticar las operaciones y verificar el titular en cada lectura o cambio. Mantener claves en secretos del entorno. Excluir datos de tarjeta, enlaces activos, teléfonos, correos y tokens de Git y evidencias.
10. Separar datos de prueba y producción. Cualquier cobro real o publicación externa requiere aprobación expresa y un procedimiento de reversión.
11. Integrar por PR a `main`. Usar commits sin emojis, con autoría de la persona responsable y sin atribución automática a IA. Exigir revisión humana en las áreas de [REVIEW.md](../../../REVIEW.md).
12. Registrar decisiones relevantes con fecha, alternativas y motivo en el [historial](decisions.md). Actualizar el [índice](../index.md) al añadir documentos.

## Definición de terminado

- [ ] Cada criterio afectado tiene un resultado observable y evidencia depurada. Ninguna prueba simulada se presenta como un pago en WhatsApp.
- [ ] Pasan las comprobaciones aplicables del servicio y del flujo. Se documentan versión, datos de prueba, resultado y reversión.
- [ ] Se revisaron concurrencia, privacidad y duplicados donde corresponda. El PR identifica riesgos y decisiones pendientes.

## Historial de cambios

| Fecha | Versión | Cambio | Motivo |
| --- | --- | --- | --- |
| 2026-12-12 | draft | Esqueleto de rsc durante el onboarding | Registrar el objetivo inicial. |
| 2026-12-12 | draft | Propuesta de principios y criterios de revisión | Hacer comprobables las reservas y los cobros antes de implementar. |
| 2026-12-12 | v1.0.0 | Aprobación de la propuesta por el usuario | Ratificar los principios y delimitar el uso de emojis a WhatsApp. |

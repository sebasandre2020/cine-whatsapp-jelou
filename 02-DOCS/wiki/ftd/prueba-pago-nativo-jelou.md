---
status: in-progress
---
# Mercado Pago nativo en el simulador de Brain Studio

## Intención

Comprobar si el simulador de Brain Studio permite completar un pago de cine mediante el bloque nativo de Mercado Pago.

## Alcance

Usar «Probar» en Cine WhatsApp QA con datos ficticios y la integración de prueba de Jelou. Mantener aislados el inventario, el agente, la V2 y el canal físico. No realizar cargos, usar datos de pago reales ni reintentar una orden sin conocer su estado.

## Lista de comprobación

- [x] Verificar en la cuenta actual el entorno, el importe y el recorrido del bloque.
- [x] Probar el recorrido mediante el probador de proyectos de Jelou y registrar hasta dónde llega.
- [x] Identificar qué evidencia existe de apertura del formulario y del resultado del pago.
- [ ] Comprobar la entrega de un botón o enlace pulsable en «Probar» desde la interfaz de Brain Studio.
- [ ] Validar el resultado de una transacción de prueba antes de conectar reservas.

## Evidencia

### Ensayo del 13 de diciembre de 2026, 22:15 de Lima

El flujo oculto Cine WhatsApp QA tenía nueve nodos y ocho conexiones. Se ejecutó el borrador de QA con un usuario ficticio del probador de proyectos de Jelou. La sesión se dirigió al flujo específico sin pasar por el enrutador. El navegador no permitió controlar la vista de «Probar». Ningún nodo del recorrido llama al agente de IA o al inventario.

| Comprobación | Resultado |
| --- | --- |
| Integración | Mercado Pago, Pago WebView, entorno DEMO, Perú, PEN. La [verificación nativa de Jelou](https://docs.jelou.ai/guides/cli/marketplace#jelou-payments) dio `PASS` y generó un enlace de verificación independiente. |
| Reserva ficticia | La última señal, butacas B2 y B3, total S/ 40,00. |
| Usuario sin teléfono | El campo `{{$user.phone}}` llegó vacío. La solicitud de enlace recibió HTTP 422 en `client.phone`. El flujo tomó la salida Error y evitó confirmar la compra. |
| Usuario con teléfono sintético | Al responder `cine qa`, la petición de pago recibió HTTP 200. El bloque tomó la salida «Mensaje de pago enviado». La respuesta indicó DEMO, Mercado Pago y 40 PEN. |
| Conversación | En los 47 eventos de la segunda sesión hubo dos mensajes de salida de tipo texto. El segundo pedía abrir el botón. En esos mensajes no apareció ningún botón ni enlace. Queda por verificar cómo los presenta la interfaz de Brain Studio. |
| Formulario | El campo `chat_payment.payment_link_url` de la salida del nodo contenía un enlace de Jelou. Abierto por separado, devolvió HTTP 200 y el título «Pago - MercadoPago». El usuario confirmó que vio el formulario por S/ 40 en el panel. |
| Pago | No se ingresaron datos de tarjeta ni se envió un pago. La [salida de envío](https://docs.jelou.ai/guides/integraciones/pagos/proveedores/mercado-pago/uso-y-configuracion) acredita la generación del enlace en este ensayo. La aprobación, el rechazo y el vencimiento siguen sin comprobarse. |

La validación estática del borrador señaló que Pregunta carece de salida para el vencimiento. También advirtió que Código usa el control de errores configurado en el nodo. Estos avisos no impidieron la ejecución en el probador. No se modificaron el borrador de QA, la V2 ni las reservas.

El botón de QA tiene una vigencia configurada de 30 minutos y el apartado dura 10 minutos. Falta medir la vigencia efectiva de la orden y aclarar el indicador de entorno observado en el [ensayo anterior](../sdd/progress/reserva-cine-whatsapp.md). Esta prueba no resuelve esos puntos.

## Siguiente paso

Comprobar en QA si «Guardar respuesta» permite incluir el enlace del mismo intento en el mensaje de salida cuando el simulador no muestre el botón. Verificarlo con un usuario de prueba que tenga teléfono y sin generar otra orden para suplir un botón ausente.

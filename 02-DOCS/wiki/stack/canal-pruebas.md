# Prueba privada de pago en WhatsApp

[Etapa 4 de 6](../sdd/plans/reserva-cine-whatsapp.md#6-secuencia-y-dependencias) · T007 · 12 de diciembre de 2026

## Entorno comprobado

- **Brain Studio.** La prueba inicial utilizó un flujo de QA separado del flujo de reservas.
- **WhatsApp.** Se configuró el entorno de pruebas. La demostración de la V2 se realizó en el simulador integrado de Brain Studio.
- **Mercado Pago.** Se seleccionó «Probar con Jelou», Perú y PEN. Al preparar otro entorno, comprueba las condiciones del [modo de prueba](https://docs.jelou.ai/guides/integraciones/pagos/modo-prueba).
- **Herramienta.** El [CLI de Jelou](https://docs.jelou.ai/guides/cli) 5.2.0 permite inspeccionar contratos localmente. Según `jelou workflow node-spec MCP`, los pagos del Marketplace usan una herramienta nativa envuelta en un nodo MCP. La ficha de Mercado Pago ofrece **Pago WebView**. El contrato de `PAYMENT` corresponde a otra integración y el CLI lo marca como no disponible para crear nodos. No inventar identificadores ni versiones de la instalación.

### Flujo preparado en Brain Studio

La [definición depurada de QA-1](../../../01-TOOLS/JELOU/README.md) recoge el texto y las conexiones. Al recargar el editor se comprobaron Perú, PEN, monto 40, Pago WebView, el modo de prueba con credenciales de Jelou, el botón «Simular pago» y los metadatos del primer intento. Los cinco resultados están conectados a mensajes distintos. Se verificaron ocho conexiones al recargar. Inicio pasa por Pregunta y Código antes del nodo de pago. El ajuste «Ocultar workflow» sigue activado. No se solicitó una publicación manual.

### Prueba del 12 de diciembre en el simulador

En **Probar** se escribió «iniciar ensayo» sin destinatario. La pregunta mostró la película, hora, sala, B2 y B3 y S/ 40,00. Al escribir «cancelar», el simulador mostró la salida segura sin botón de pago. Esta prueba solo acredita la respuesta de cancelación del flujo en Studio.

Para el [ensayo en WhatsApp](https://docs.jelou.ai/guides/getting-started/tu-primer-workflow), abrir **Cine WhatsApp QA → Probar → Prueba directamente en WhatsApp**. El titular introduce únicamente su propio número con el prefijo del país y pulsa **Comenzar**. Cuando aparezca la pregunta en WhatsApp, responder `cine qa` una vez. Si se abre otro flujo, falta el modo de prueba o cambia el importe, detenerse. Evitar el QR y el [enlace público del proyecto](https://docs.jelou.ai/guides/getting-started/jelou-apps).

### Desfase entre el botón y el apartado

El selector observado solo ofrecía 10, 20, 30 y 60. El [tutorial del proveedor](https://docs.jelou.ai/guides/integraciones/pagos/implementando-tu-primer-cobro) expresa la duración en minutos. El mínimo del botón es igual al máximo del apartado y ambos relojes arrancan en momentos distintos.

- **Ensayo de canal.** Medir por separado la duración desde el envío en la demo, sin conectar el inventario. Registrar la hora de apertura, el momento de caducidad del botón, si una vista ya abierta aún permite pagar y el estado oficial de la orden. No introducir datos reales ni inferir el vencimiento de uno a partir del otro.
- **Integración bloqueada.** Antes de conectar una reserva, comprobar si el proveedor permite un límite absoluto o cancelar realmente la orden dentro del plazo, incluso con la vista abierta. Ocultar el botón no demuestra esa garantía. Si no existe un mecanismo compatible, revisar el plazo de apartado y la última hora de envío con el responsable. Se mantienen los diez minutos aprobados.

## Condiciones de la prueba

1. Revisar el destino, los [testers del sandbox](https://docs.jelou.ai/guides/cli/project), la [publicación automática](https://docs.jelou.ai/guides/empezando/publicar-versiones) y la ruta de entrada. Al [compartir en privado](https://docs.jelou.ai/guides/empezando/jelou-apps) se pueden publicar otros cambios pendientes y enviar un mensaje. Detenerse si hay cambios ajenos, otro destinatario, un canal productivo o un coste fuera del alcance.
2. Reproducir la [demo local](apartados.md) con la función F2 de **La última señal**, 18 de diciembre de 2026 a las 20:30 en Lima, sala 1, B2 y B3. El catálogo fija 2000 céntimos por butaca. Verificar que el total final sea **PEN 40,00** en el mensaje, la pantalla de pago y la respuesta. Conservar las unidades originales y contrastarlas con 4000 céntimos. Esta etapa usa un importe de prueba fijo y no vende entradas.
3. **En el ensayo sin inventario (T007)** medir el plazo observado desde el envío. El [nodo de Mercado Pago](https://docs.jelou.ai/guides/integraciones/pagos/proveedores/mercado-pago/uso-y-configuracion) mide la duración del botón desde el envío. **Al integrar el inventario (T008)** comprobar que la orden y el botón expiren a más tardar al vencer el apartado. El límite es el menor entre el inicio de función y diez minutos desde el apartado. Con reserva a las 17:00 y envío a las 17:02 quedan ocho minutos. Un botón de diez minutos ya excedería el plazo. No enviar el botón asociado a un apartado si el tiempo restante es insuficiente.
4. Abrir desde la aplicación móvil. La [vista de pago integrada](https://docs.jelou.ai/guides/integraciones/pagos/experiencias/checkout-webview) requiere WhatsApp Business verificada. Si abre un navegador externo, registrar la desviación y detener la prueba de C01. Utilizar únicamente los datos de prueba que ofrece Jelou.
5. Usar una referencia opaca distinta por intento. Contrastar en Jelou si los metadatos vuelven, si hay una identidad verificable del emisor y qué campos permiten correlacionar importe, moneda, orden, operación y estado. [Verificar pagos con el CLI](https://docs.jelou.ai/guides/cli/marketplace#jelou-payments) crea una orden pendiente. No ejecutarlo como consulta ni gastar una orden adicional para diagnosticar.

## Evidencia de teléfono y proveedor

Registrar solo el alias de ejecución, versión del flujo, horarios con zona, nombres de campos, presencia, unidades y coincidencias. Excluir datos personales, identificadores reales, tarjetas, enlaces, códigos QR, claves y respuestas completas. Recortar las capturas antes de compartirlas. Una marca de botón enviado no prueba aprobación.

| Caso | Comprobar en el dispositivo y en la respuesta | Resultado |
| --- | --- | --- |
| A · Aprobación | Pago dentro del chat, retorno a WhatsApp, importe y aprobación definitiva del mismo intento dentro del plazo. | Pendiente |
| R · Rechazo | Rechazo definitivo del proveedor y retorno sin entrada. La salida «Pago fallido» también cubre operaciones incompletas. | Pendiente |
| V · Vencimiento | Dejar vencer sin pagar. Comprobar que el botón y la orden ya no acepten el pago, y consultar el estado final. | Pendiente |

Ante incertidumbre, detener nuevos intentos y revisar la operación con el proveedor. Para revertir, suspender las pruebas, conciliar las órdenes abiertas y deshabilitar únicamente el flujo de prueba con autorización. No desconectar integraciones compartidas ni cambiar la configuración global. La confirmación de butacas y la recuperación ante duplicados se prueban en la etapa 5. C01 y C07 requieren además la demostración integrada.

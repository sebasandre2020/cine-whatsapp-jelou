# Cómo separar la conversación, las butacas y el cobro

**Propuesta para la fase 1.** Brain Studio gestiona la conversación y ejecuta el nodo de pago. Un único servicio de reservas mantiene el inventario compartido. Consulte las [fuentes y condiciones de prueba](jelou.md) y el [contrato funcional](../sdd/specs/reserva-cine-whatsapp.md).

```mermaid
sequenceDiagram
    participant C as Cliente en WhatsApp
    participant B as Agente y workflow de Brain Studio
    participant R as Servicio de reservas
    participant D as PostgreSQL
    participant P as Nodo Pagos de Mercado Pago
    C->>B: Dos para La última señal hoy después de las 19:00
    B->>B: Extraer preferencias y conservar datos previos
    opt Hay una ambigüedad relevante
        B-->>C: Aclarar solo ese dato
        C->>B: Precisar la preferencia
    end
    B->>R: Buscar por fecha, título, hora y cantidad conocidos
    R-->>B: Funciones disponibles con identificador y precio
    loop Si no hay resultados o el cliente cambia de idea
        B-->>C: Ofrecer ajustar un filtro
        C->>B: Cambiar o quitar una preferencia
        B->>R: Repetir la búsqueda con los filtros vigentes
        R-->>B: Nueva lista
    end
    B-->>C: Ofrecer la función de las 20:30
    C->>B: Confirmar la función
    B->>R: Actualizar la disponibilidad
    R-->>B: Butacas libres
    B-->>C: Elegir dos butacas
    C->>B: B2 y B3
    B->>R: Apartar el conjunto para este contacto
    R->>D: Bloquear, validar y guardar en una transacción
    alt Alguna butaca ya no está libre
        R-->>B: Conflicto sin apartado parcial
        B-->>C: Actualizar la lista
    else Apartado obtenido
        R-->>B: Referencia, total, moneda y límite
        B-->>C: Resumen · Pagar, cambiar o cancelar
        C->>B: Pagar
        B->>R: Autorizar un único intento de cobro
        R-->>B: Intento, referencia opaca e importe vigente
        B->>P: Solicitar cobro de prueba
        P-->>C: Botón de pago
        C->>P: Checkout dentro de WhatsApp
        P-->>B: Salida del nodo y evidencia
        B->>R: Comunicar resultado por canal autenticado
        R->>D: Validar y registrar la transición una sola vez
        R-->>B: Estado persistido y referencia
        B-->>C: Confirmación, pendiente o incidencia
    end
```

## Responsabilidades

| Componente propuesto | Qué decide | Límite |
| --- | --- | --- |
| Agente de IA en Brain Studio | Detecta intención, día, película, franja y cantidad en texto libre. Aclara el dato dudoso y conserva el resto. | No inventa funciones, no procesa tarjetas ni da por pagada una orden. |
| Workflow de WhatsApp | Presenta coincidencias ordenadas, admite texto u opciones y confirma la función. Muestra las butacas disponibles, omite la primera al elegir la segunda y permite pagar, cambiar o cancelar. | Usa los identificadores de la búsqueda vigente. Los botones antiguos no conceden derechos. |
| Servicio HTTPS en TypeScript estricto sobre Node.js 24 con npm | Valida canal y titular, recalcula precio, controla plazos, coordina pedidos y devuelve mensajes de estado estables. | Un servicio, sin microservicios adicionales. Versiones exactas y alojamiento pendientes del plan técnico. |
| PostgreSQL | Conserva ocupación, reservas, intentos, operaciones y registro de incidencias. | Autoridad única. Ni la memoria del chat ni una lista de disponibilidad garantizan la compra. |
| Nodo Pagos en modo de prueba | Presenta el checkout y entrega resultados del proveedor al flujo. | Un envío correcto solo entrega el botón. No hay autorización para activar producción. |

## Contratos propuestos

| Acción | Datos válidos | Resultado y controles |
| --- | --- | --- |
| Consultar catálogo | Día, título, intervalo de inicio y cantidad opcionales. Hora local de Lima. | Combinar filtros con cupo y vigencia. Devolver solo coincidencias con identificador, título, fecha, hora, precio y plazas. No bloquear inventario. |
| Apartar | Contacto del canal, función, 1 o 2 IDs distintos, clave de solicitud | Referencia, importe entero en centavos, moneda y vencimiento UTC. Para dos entradas de PEN 20,00, devolver 4000. Ante conflicto devolver alternativas. |
| Consultar o cancelar | Titular y referencia, o consulta de la última reserva propia | Estado actual. Cancelar solo si aún no se solicitó cobrar. Responder igual ante referencia ajena o inexistente. |
| Solicitar pago | Titular, referencia vigente y clave de solicitud | Un único permiso de envío, ligado a un intento. Convertir 4000 a PEN 40,00 al configurar el nodo. Una repetición recupera el estado y nunca vuelve al nodo de creación. |
| Registrar o conciliar resultado | Credencial de integración separada, intento, orden, operación, importe, moneda y estado de origen acreditado | Enlazar una operación a una sola reserva. Si falta evidencia, generar incidencia. La ruta de conversación no tiene permiso para acreditar pagos. |

**Inventario.** Propuesta de una fila por función y butaca con clave única. Bloquear las filas en orden estable, verificar vigencia y confirmar el conjunto en una transacción. Una operación concurrente debe comprobar otra vez el estado tras esperar. La caducidad se comprueba al leer y al escribir, incluso si la limpieza periódica se retrasa. Nunca mantener un bloqueo mientras se espera al comprador o a la red.

**Reloj y cobro.** Usar el reloj de la autoridad de reservas tras adquirir los bloqueos. En el instante de confirmar debe cumplirse `ahora < vence`. El nodo ofrece duraciones predefinidas. Validar la duración real del botón y el tiempo restante al solicitar el pago. Si no encajan, impedir el envío y ofrecer renovar antes de crear una orden. Si ningún valor es compatible, revisar el plazo de la propuesta. No asumir que caducar el botón cierra un checkout abierto.

## Resultados y recuperación

| Señal | Acción |
| --- | --- |
| El botón se envió | Conservar el apartado hasta su límite. Mostrar cómo consultar. |
| Pago pendiente, timeout o fallo de comunicación | Marcar resultado incierto. Recuperar el intento existente. Si la emisión pudo realizarse, no repetirla. |
| Rechazo definitivo comprobado | Cerrar el intento y liberar solo las butacas aún propias. Ofrecer una nueva selección. |
| Aprobación auténtica, íntegra y a tiempo | Validar orden, operación, titular vinculado, total y moneda. Persistir venta y código único antes de responder. |
| Evento repetido, tardío o contradictorio | Un duplicado exacto devuelve el resultado previo. Un éxito tardío o una contradicción abre revisión. Una confirmación anterior nunca retrocede por un mensaje pendiente. |

Una caída entre el envío y la respuesta deja una operación incierta. Si se perdió el permiso antes de crear el cobro, comprobar la ausencia de orden antes de cerrar el intento y ofrecer uno nuevo. Probar C08 perdiendo la respuesta tanto antes como después de la emisión. No se presupone que el nodo admita claves de idempotencia o que el proveedor reenvíe eventos.

Si el flujo no permite verificar el cobro de forma fiable, detener la confirmación automática. Para la demo, resolver incidencias con comprobación manual del registro del proveedor y referencias depuradas. Sin evidencia, mantener el caso abierto.

## Orden de validación

1. **Viabilidad del canal.** En un entorno autorizado y aislado, acreditar un checkout de prueba en WhatsApp y observar una aprobación y un rechazo. Verificar qué referencia devuelve el nodo y qué prueba su origen. Si falta, ajustar el diseño antes de integrar.
2. **Inventario.** Con reloj controlado, probar dos compradores concurrentes, apartados de dos asientos y expiración exacta. Simular duplicados y demoras sin consumir cobros de prueba.
3. **Recorrido completo.** Verificar los casos C01 a C22 con el agente de cine. Registrar versión del flujo, contacto ficticio, estado y pruebas sin datos sensibles. No declarar éxito por una prueba del editor.

El [plan de fase 1](../sdd/plans/reserva-cine-whatsapp.md) desarrolla los contratos de búsqueda, el orden del trabajo y las pruebas. El triaje se puede validar localmente mientras se verifica la viabilidad del canal.

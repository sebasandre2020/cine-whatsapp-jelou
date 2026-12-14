---
type: stack
title: Inventario de la segunda demo en Supabase Free
timestamp: 2026-12-13T21:35:00Z
---

# PostgreSQL para la segunda demo

La [migración inicial](../../../supabase/migrations/20261213210000_cine_demo.sql) prepara el esquema privado `cine_demo`. El [registro de avance](../sdd/progress/reserva-cine-whatsapp.md) distingue la validación local de la aplicación remota. La primera demo de Studio sigue usando memoria individual.

## Modelo y permisos

La cartelera usa las fechas de referencia del 18 y 19 de diciembre de 2026, hora de Lima. Las cinco funciones cuestan 2000 céntimos por butaca. En las pruebas se controla el reloj. La siguiente integración deberá distinguir el calendario de demostración del plazo real de los apartados.

| Tabla | Garantía y acceso de `cine_runtime` |
| --- | --- |
| `shows` | Solo lectura de funciones y precios en PEN. |
| `seats` | Una fila por función y butaca. Solo cambia la referencia a una reserva de la misma función. |
| `reservations` | Inserción sin elegir la referencia. El cierre y el pago ficticio son excluyentes. |
| `hold_requests` | Clave única por titular e intento. Se puede consultar e insertar, sin editar resultados. |

El rol de servicio no permite iniciar sesión. Tampoco tiene contraseña ni miembros de aplicación al crearlo. Las políticas de seguridad por fila (RLS) se limitan a ese rol. El servicio de confianza necesita ver los apartados de todos para descontar plazas. [La firma y la verificación del titular](apartados.md#contrato-local-de-la-etapa-3) protegen las operaciones individuales. El cliente nunca recibe acceso SQL. El esquema queda fuera de la [API de datos](https://supabase.com/docs/guides/database/hardening-data-api). Se revocan permisos a los roles de la API, incluido el rol que omite RLS.

Las claves primarias y restricciones únicas crean los índices iniciales. No se particiona el inventario de 40 plazas.

La [segunda migración](../../../supabase/migrations/20261213232000_cine_pago_demo.sql) añade el pago simulado. Se aplica después de la inicial, en una transacción. Al iniciar o aprobar, el disparador comprueba que todas las butacas siguen asignadas y que el plazo sigue vigente tras la espera. Solo un pago pendiente puede pasar a confirmado, rechazado o vencido. Los estados finales son inmutables para el servicio.

## Comprobar antes de conectar

1. Desde la raíz, `node --test test/supabase.test.ts` ejecuta la [prueba de permisos](../../../test/supabase.test.ts) en un clúster efímero. Usa los [requisitos locales de PostgreSQL](apartados.md#preparación).
2. Verificar que la organización usa [Free y tiene cupo](https://supabase.com/docs/guides/platform/billing-on-supabase). Crear únicamente el proyecto aislado. Detener el alta si aparece facturación o se requiere cambiar el plan. No pausar ni reemplazar proyectos.
3. Comprobar destino vacío y activar [SSL obligatorio](https://supabase.com/docs/guides/platform/ssl-enforcement) antes de conectar clientes. Aplicar la migración completa en una sola transacción. Un esquema o rol preexistente debe abortarla. Confirmar cuatro tablas con RLS, cinco funciones, 40 butacas, cero reservas y solicitudes, y ausencia de permisos de la API.
4. En 5.3 probar el [pooler compartido por transacción](https://supabase.com/docs/guides/database/connecting-to-postgres) en el puerto 6543, con validación del certificado y nombre del servidor. Usar un cliente por transacción, sin consultas preparadas con nombre. Fijar localmente la ruta de búsqueda a `pg_catalog, cine_demo, pg_temp` en cada transacción. No usar el rol administrador del proyecto desde Jelou.

**Reversión.** Un fallo durante la transacción revierte también el rol y el esquema. Si ya se aplicó, mantener el servicio desconectado y revisar una migración correctiva. No eliminar el proyecto ni alterar otras bases. Conservar las claves fuera de Git y de las evidencias.

-- La rueda web por rol y por persona (docs/DECISIONES.md, 2026-12-22 «La rueda web por rol y por persona»; issue #40), primera
-- de dos: LOS DOS VALORES DE AUDITORÍA NUEVOS.
--
--   · web_queue_role_changed    — el dueño o un admin marcó o desmarcó un rol para la rueda de contactos del sitio.
--   · web_queue_person_changed  — el dueño o un admin cambió la excepción de una persona («Según su rol», «Siempre dentro»,
--                                 «Siempre fuera»).
--
-- Va SOLA y sólo con ADD VALUE IF NOT EXISTS (test/sql-parity/migration-atomicity.test.ts): un valor nuevo de un enum no se
-- puede usar en la misma transacción que lo agrega. La que los usa es 20261223121000_rueda_web_por_rol_y_persona.sql, que va
-- DESPUÉS.
--
-- No depende de nada más. Verificación de sólo lectura, antes (0) y después (2):
--
--   SELECT count(*) AS valores_nuevos
--     FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
--    WHERE t.typname = 'log_action'
--      AND e.enumlabel IN ('web_queue_role_changed', 'web_queue_person_changed');

ALTER TYPE public.log_action ADD VALUE IF NOT EXISTS 'web_queue_role_changed';
ALTER TYPE public.log_action ADD VALUE IF NOT EXISTS 'web_queue_person_changed';

-- =============================================================================
-- MEDICIÓN: la vista web.vehiculos_usa con la mayoría de las subastas vencidas
-- (docs/DECISIONES.md, 2026-12-22 «USA sale sólo con la subasta abierta»); regla
-- de método en .claude/rules/escala.md.
--
-- QUÉ ES
--   Siembra :filas vehículos USA publicados (50.000 por defecto) con las formas
--   reales de las fechas: ~85 % en la fase de subasta con el cierre ya pasado,
--   ~5 % con cierre futuro, ~3 % con sólo auction_end_utc (dato viejo, mitad
--   vencido), ~3 % con sólo auction_date (1 % hoy en Bolivia, 2 % ayer o
--   anteayer), ~2 %
--   sin ninguna fecha, ~1 % en una fase de logística marcada vitrina (con el
--   cierre pasado) y ~1 % sin publicar. Hace ANALYZE y mide la vista como `anon`,
--   que es como la lee el sitio. Todo dentro de BEGIN … ROLLBACK: no deja nada en
--   la base (sí avanzan las secuencias).
--
-- QUÉ MIDE (como anon)
--   2a. la vista USA entera;
--   2b. la primera página del listado del sitio (web.vehiculos, ORDER BY
--       publicado_en DESC LIMIT 24);
--   2c. el conteo exacto que la acompaña;
--   2d. filas y bytes que viajan (to_jsonb);
--   3.  por forma sembrada, cuántas salen en la vista.
--   La cabecera dice si el índice idx_vehicles_web_cierre existe (después de la
--   migración 20261222120000) o no (antes).
--
-- CÓMO CORRERLO (sólo una base LOCAL de un carril: crea 50.000 filas aunque las
-- deshaga)
--   docker exec -i supabase_db_<project_id del carril> psql -U postgres -d postgres -X \
--     -v ON_ERROR_STOP=1 < scripts/medicion-web-subastas-cerradas.sql
--   Otro volumen: agregar -v filas=100000. No correr con un e2e andando; después,
--   la base queda con secuencias avanzadas (rbac-smoke y snapshot-freshness se
--   miden sobre `supabase db reset` limpio).
--
-- CÓMO SE LEE
--   Esperado DESPUÉS: bajo el Append de la vista, dos ramas: «Bitmap Index Scan on
--   idx_vehicles_web_cierre» (la subasta abierta) y un Nested Loop de las fases de
--   logística vitrina con «Index Scan using idx_vehicles_state» (la rama que no
--   mira la fecha); sin Seq Scan sobre vehicles; «Rows Removed by Filter» en
--   vehicles ausente o 0; filas leídas ≈ filas devueltas (~9 % de :filas); y en 3,
--   cero visibles en toda forma vencida o sin fecha. Esperado ANTES: Seq Scan sobre
--   vehicles y ~99 % de las filas sembradas en la vista, vencidas incluidas.
-- =============================================================================

\set ON_ERROR_STOP on
\if :{?filas}
\else
  \set filas 50000
\endif

select exists (
  select 1 from pg_indexes
   where schemaname = 'public' and indexname = 'idx_vehicles_web_cierre'
) as tiene_indice \gset

\echo
\echo === :filas vehículos USA sembrados · índice idx_vehicles_web_cierre: :tiene_indice ===

begin;

-- ── 1. Siembra ──────────────────────────────────────────────────────────────
-- Con los triggers de usuario apagados sólo para sembrar (como postgres): sin eso
-- la siembra escribiría 50.000 filas de audit_logs. Se prenden antes de medir.
\echo
\echo --- 1. siembra
select id as owner_id from public.profiles where role = 'owner' order by created_at limit 1 \gset
-- La fase de subasta: la inicial (vitrina, no de logística en el seed).
select id as fase_subasta from public.vehicle_states
 where is_initial order by sort_order limit 1 \gset
-- Una fase de logística marcada vitrina sólo dentro de esta transacción: el seed no
-- trae ninguna, y es la rama de la vista que no mira la fecha.
select id as fase_logistica from public.vehicle_states
 where is_logistics_phase and is_active order by sort_order limit 1 \gset

-- Las estadísticas de las fases, como quedan en producción tras la migración
-- 20261222120000 (que las toma): una base recién reseteada no las tiene, porque el
-- seed carga las fases después de las migraciones y el autovacuum no analiza una
-- tabla de once filas. Se toman antes de marcar la fase de logística, como cuando
-- alguien la marca después de la migración.
analyze public.vehicle_states;

update public.vehicle_states set is_public_listing = true, is_active = true
 where id in (:'fase_subasta', :'fase_logistica');
update public.web_settings set show_usa = true where id = 1;

select (now() at time zone 'America/La_Paz')::date as hoy_bolivia \gset

alter table public.vehicles disable trigger user;
\timing on
insert into public.vehicles (lot, name, created_by, platform, current_state_id, is_public,
                             auction_end_at, auction_end_utc, auction_date, created_at)
select
  (80000000 + s.i)::text,
  'ZZ ESCALA ' || s.forma || ' ' || s.i,
  :'owner_id',
  'copart'::public.auction_platform,
  case when s.forma = 'logistica_vencida' then :'fase_logistica'::uuid
       else :'fase_subasta'::uuid end,
  s.forma <> 'sin_publicar',
  case s.forma
    when 'vencida' then now() - make_interval(hours => 1 + s.i % 720)
    when 'abierta' then now() + make_interval(hours => 1 + s.i % 240)
    when 'logistica_vencida' then now() - make_interval(hours => 1 + s.i % 720)
    when 'sin_publicar' then now() + make_interval(hours => 1 + s.i % 240)
  end,
  case s.forma
    when 'solo_utc_abierta' then now() + make_interval(hours => 1 + s.i % 240)
    when 'solo_utc_vencida' then now() - make_interval(hours => 1 + s.i % 720)
  end,
  case s.forma
    when 'vencida' then (now() - make_interval(hours => 1 + s.i % 720))::date
    when 'abierta' then (now() + make_interval(hours => 1 + s.i % 240))::date
    when 'solo_fecha_hoy' then :'hoy_bolivia'::date
    when 'solo_fecha_pasada' then :'hoy_bolivia'::date - (1 + s.i % 2)
  end,
  now() - make_interval(secs => :filas - s.i)
from (
  select i,
         case
           when i % 100 < 85 then 'vencida'
           when i % 100 < 90 then 'abierta'
           when i % 100 < 93 then case when i % 2 = 0 then 'solo_utc_abierta' else 'solo_utc_vencida' end
           when i % 100 < 94 then 'solo_fecha_hoy'
           when i % 100 < 96 then 'solo_fecha_pasada'
           when i % 100 < 98 then 'sin_fecha'
           when i % 100 < 99 then 'logistica_vencida'
           else 'sin_publicar'
         end as forma
    from generate_series(1, :filas) i
) s;
\timing off
alter table public.vehicles enable trigger user;

analyze public.vehicles;

select count(*) as vehiculos,
       count(*) filter (where is_public) as publicados,
       pg_size_pretty(pg_total_relation_size('public.vehicles')) as tamano_con_indices
  from public.vehicles where name like 'ZZ ESCALA %';

-- ── 2. Como anon, que es como la lee el sitio ──────────────────────────────
set local role anon;
set local statement_timeout = 0;

\echo
\echo --- 2a. la vista USA entera
explain (analyze, buffers, summary on)
select * from web.vehiculos_usa;

\echo
\echo --- 2b. la primera página del listado del sitio
explain (analyze, buffers, summary on)
select * from web.vehiculos order by publicado_en desc limit 24;

\echo
\echo --- 2c. el conteo exacto que acompaña (Prefer: count=exact)
explain (analyze, buffers, summary on)
select count(*) from web.vehiculos;

\echo
\echo --- 2d. filas y bytes de lo que viaja (JSON)
select count(*) as filas, coalesce(sum(octet_length(to_jsonb(w)::text)), 0) as bytes
  from web.vehiculos_usa w;

reset role;

-- ── 3. Qué forma sale ──────────────────────────────────────────────────────
\echo
\echo --- 3. por forma sembrada, cuántas salen en la vista
select split_part(v.name, ' ', 3) as forma,
       count(*) as sembradas,
       count(w.id) as visibles
  from public.vehicles v
  left join web.vehiculos_usa w on w.id = v.id
 where v.name like 'ZZ ESCALA %'
 group by 1
 order by 1;

rollback;
\echo
\echo === listo: ROLLBACK, la base queda como estaba ===

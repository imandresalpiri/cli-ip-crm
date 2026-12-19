-- =============================================================================
-- MEDICIÓN de las fotos en las tarjetas de /vehiculos (.claude/rules/escala.md §3).
--
-- QUÉ MIDE
--   Con 5.000 fichas dealer, 5.000 modelos China y 5.000 unidades de Oficina, cada una con 12 fotos (60.000 filas por
--   tabla), como un ASESOR autenticado (RLS aplicada):
--     A. La consulta NUEVA de la pestaña Dealer: las fotos de las 12 fichas de una página (`fetchDealerVehiclePhotos`),
--        y la de una tanda entera (83 fichas, el máximo por pedido).
--     B. El embed de fotos de China y Oficina en una página del listado: ANTES la portada (`.limit(1)`), DESPUÉS todas.
--
-- CÓMO CORRERLO (sólo la base de un carril)
--   docker exec -i supabase_db_cli-ip-crm-<carril> psql -U postgres -d postgres -X < scripts/medicion-tarjeta-fotos.sql
--   Todo adentro de BEGIN … ROLLBACK.
--
-- CÓMO SE LEE
--   Index Scan (o Bitmap) sobre idx_dealer_vehicle_images_vehicle, idx_cvi_vehicle e idx_ovi_vehicle; sin Seq Scan ni
--   `Rows Removed by Filter`; filas leídas = filas devueltas, y nunca más de 1000 por pedido de A.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

select (select id from public.profiles where role = 'owner' order by created_at limit 1) as dueno \gset
select (select id from public.profiles where role = 'advisor' order by id limit 1) as asesor \gset

set local session_replication_role = replica;

insert into public.dealer_vehicles (title, vehicle_type, created_by)
select 'MED ficha ' || i, 'auto', :'dueno'::uuid from generate_series(1, 5000) i;
insert into public.dealer_vehicle_images (dealer_vehicle_id, url, sort_order)
select d.id, 'http://127.0.0.1/storage/v1/object/public/dealer/med/' || d.id || '-' || k || '.webp', k - 1
  from public.dealer_vehicles d cross join generate_series(1, 12) k
 where d.title like 'MED ficha %'
 order by random();

insert into public.catalog_categories (name, created_by) values ('MED categoría', :'dueno'::uuid)
returning id as categoria \gset
insert into public.catalog_vehicles (category_id, description, created_by)
select :'categoria'::uuid, 'MED modelo ' || i, :'dueno'::uuid from generate_series(1, 5000) i;
insert into public.catalog_vehicle_images (catalog_vehicle_id, url, sort_order)
select v.id, 'http://127.0.0.1/storage/v1/object/public/catalog/med/' || v.id || '-' || k || '.webp', k - 1
  from public.catalog_vehicles v cross join generate_series(1, 12) k
 where v.description like 'MED modelo %'
 order by random();

insert into public.office_vehicles (title, brand, created_by)
select 'MED unidad ' || i, 'Toyota', :'dueno'::uuid from generate_series(1, 5000) i;
insert into public.office_vehicle_images (office_vehicle_id, url, sort_order)
select v.id, 'http://127.0.0.1/storage/v1/object/public/office/med/' || v.id || '-' || k || '.webp', k - 1
  from public.office_vehicles v cross join generate_series(1, 12) k
 where v.title like 'MED unidad %'
 order by random();

analyze public.dealer_vehicles, public.dealer_vehicle_images, public.catalog_vehicles, public.catalog_vehicle_images,
        public.office_vehicles, public.office_vehicle_images;

select string_agg(format('%L', id), ',') as pagina
  from (select id from public.dealer_vehicles where title like 'MED ficha %' order by id limit 12) d \gset
select string_agg(format('%L', id), ',') as tanda
  from (select id from public.dealer_vehicles where title like 'MED ficha %' order by id limit 83) d \gset
select string_agg(format('%L', id), ',') as china
  from (select id from public.catalog_vehicles where description like 'MED modelo %' order by id limit 10) d \gset
select string_agg(format('%L', id), ',') as oficina
  from (select id from public.office_vehicles where title like 'MED unidad %' order by id limit 12) d \gset

set local role authenticated;
select set_config('request.jwt.claims', format('{"sub":"%s","role":"authenticated"}', :'asesor'), true) as claims \gset

\echo === A. fotos de una página de 12 fichas
explain (analyze, buffers, costs off)
select dealer_vehicle_id, url from public.dealer_vehicle_images
 where dealer_vehicle_id in (:pagina) order by dealer_vehicle_id, sort_order, id limit 1000;
select count(*) as filas, sum(octet_length(to_jsonb(t)::text)) as bytes from (
  select dealer_vehicle_id, url from public.dealer_vehicle_images where dealer_vehicle_id in (:pagina)) t;

\echo === A. fotos de una tanda de 83 fichas (el máximo de un pedido)
explain (analyze, buffers, costs off)
select dealer_vehicle_id, url from public.dealer_vehicle_images
 where dealer_vehicle_id in (:tanda) order by dealer_vehicle_id, sort_order, id limit 1000;

\echo === B. China, 10 modelos: ANTES (portada)
explain (analyze, buffers, costs off)
select v.id, f.images from public.catalog_vehicles v left join lateral (
  select jsonb_agg(x) as images from (select url from public.catalog_vehicle_images i
   where i.catalog_vehicle_id = v.id order by i.sort_order limit 1) x) f on true
 where v.id in (:china);
\echo === B. China, 10 modelos: DESPUÉS (todas)
explain (analyze, buffers, costs off)
select v.id, f.images from public.catalog_vehicles v left join lateral (
  select jsonb_agg(x) as images from (select url from public.catalog_vehicle_images i
   where i.catalog_vehicle_id = v.id order by i.sort_order) x) f on true
 where v.id in (:china);

\echo === B. Oficina, 12 unidades: ANTES (portada)
explain (analyze, buffers, costs off)
select v.id, f.images from public.office_vehicles v left join lateral (
  select jsonb_agg(x) as images from (select url from public.office_vehicle_images i
   where i.office_vehicle_id = v.id order by i.sort_order limit 1) x) f on true
 where v.id in (:oficina);
\echo === B. Oficina, 12 unidades: DESPUÉS (todas)
explain (analyze, buffers, costs off)
select v.id, f.images from public.office_vehicles v left join lateral (
  select jsonb_agg(x) as images from (select url from public.office_vehicle_images i
   where i.office_vehicle_id = v.id order by i.sort_order) x) f on true
 where v.id in (:oficina);

\echo === B. bytes de fotos por página (antes → después)
select 'china' as origen,
       sum(octet_length(url)) filter (where sort_order = 0) as antes, sum(octet_length(url)) as despues
  from public.catalog_vehicle_images where catalog_vehicle_id in (:china)
union all
select 'oficina', sum(octet_length(url)) filter (where sort_order = 0), sum(octet_length(url))
  from public.office_vehicle_images where office_vehicle_id in (:oficina);

rollback;

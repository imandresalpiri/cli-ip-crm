-- =============================================================================
-- AUDITORÍA DE SOLO LECTURA: datos desactualizados (vehículos y cotizaciones que
-- sobran), sobre todo de origen USA. docs/PENDIENTES.md; forma de
-- scripts/auditoria-vehiculos-origen.sql.
--
-- QUÉ ES
--   Sólo SELECT. Cada bloque abre `begin read only` (Postgres rechaza cualquier
--   escritura dentro) y es una sentencia SELECT. No crea tablas, no guarda nada,
--   no llama a funciones que escriban. NO se corre desde acá contra producción: la
--   persona lo pega en el SQL Editor. Usa sólo tablas y columnas de los tres
--   archivos aplastados (20261007120000…120002); lo que depende de una migración
--   posterior va en su propio bloque (2B, 5B, 6C) con aviso.
--
-- CÓMO CORRERLO
--   Pegar UN bloque por vez (el editor muestra sólo el resultado de la última
--   sentencia). Cada bloque se entiende solo. Si un bloque marcado «necesita
--   migración» da error de columna o tabla inexistente, saltarlo: no afecta al
--   resto. Cada bloque recorre `vehicles` una vez. Los resultados NO se guardan en
--   el repo (es público): se leen y se decide.
--
-- CÓMO SE LEE LA SALIDA (las mismas columnas en todos los bloques)
--   parte 1 = resumen: `motivo` y `n` (cuántos).
--   parte 2 = ejemplos: hasta 20, repartidos entre los motivos y los más antiguos
--             primero, con origen, lote o título y fecha. Nunca nombres, teléfonos
--             ni correos de clientes.
--   Los motivos de un mismo bloque pueden solaparse (un vehículo puede estar sin
--   fotos y sin fase): no se suman, salvo donde la fila lo dice.
--
-- QUÉ SE DECIDE CON CADA BLOQUE
--   1. «La web hoy»: cuánto de lo que muestra el sitio de USA ya cerró. Si hay
--      muchos cerrados hace más de 7 o 45 días, el sitio muestra subastas muertas
--      y conviene sacarlos de la vitrina (o cerrar la fase) antes de pensar en
--      borrar. «Sólo el día» y «sin fecha» no se pueden juzgar: hay que mirarlos.
--      `auction_end_at` sin `auction_end_utc` = el sitio no puede mostrar cuenta
--      regresiva.
--   2A. «USA que sobra»: vehículos sin fase, sin fecha de cierre, cerrados sin
--      haber llegado a logística, o sin fotos, por antigüedad de carga. Es la lista
--      de sospechosos; el bloque 3 dice cuáles NO se tocan igual.
--   2B. Repetidos por `source_key` (necesita la migración 20261030150000): filas
--      vivas que son el mismo listado. Se propone revisar las que no son la más
--      antigua del grupo; cuál es la buena lo decide la persona.
--   3. «Lo que no se toca aunque esté cerrado»: de los cerrados, cuántos tienen
--      cliente, interés, reserva, pago, gasto, venta, cotización final,
--      comprobante, documento, transporte, DUI, repuestos o un contacto del sitio.
--      Un conteo por motivo (se solapan) y cuántos cerrados quedan sin ninguno.
--   4. «Qué propone hoy Borrado por lotes»: reproduce en línea los criterios de
--      trash_bulk_candidates('usa') (la función exige sesión de admin). Dice
--      cuántos propone, cuántos de los cerrados NO propone y el primer criterio que
--      los deja fuera, y tres puntos ciegos: vehículos sin fase y sin fecha de
--      cierre (nunca se proponen) y los que se proponen aunque tengan un contacto
--      del sitio en los últimos 45 días. Si «propone» es mucho menor que lo que
--      muestra 2A sin protección de 3, hay que cambiar el criterio, no borrar a mano.
--   5. «Cotizaciones»: las que viajarían a la papelera con los vehículos que
--      propone el bloque 4 y con los que sobran del 2A, por tipo; y las sueltas
--      (sin vehículo ni cliente, no finales) por antigüedad.
--   6. «Los otros orígenes»: China publicada sin fotos o sin precio e inactiva sin
--      cotizaciones (6A); Oficina disponible sin cambios en 90 días y vendida o
--      retirada que sigue activa (6B); fichas dealer con el precio de hace más de
--      180 días (6C, necesita la migración 20261105120000 y las del precio).
--   Los leads nunca se proponen: es una decisión vigente.
--
-- DEFINICIONES (las del código, para que los números coincidan con la app)
--   cerrado    = auction_end_at tiene fecha y ya pasó (como isAuctionOver()).
--   antigüedad = días desde created_at (la carga), no desde el cierre.
--   fase previa a logística = su sort_order es menor que el de la primera fase con
--                is_logistics_phase; «pasó por logística» = su historial tiene una.
--   viva       = deleted_at IS NULL (lo de la papelera no se mira).
-- =============================================================================

-- ── BLOQUE 1: la web hoy ────────────────────────────────────────────────────────
-- Vehículos de USA que hoy cumplen las condiciones de web.vehiculos_usa, separados por si la subasta sigue abierta o cuánto hace que cerró. Los ejemplos son los de cierre más antiguo.
begin read only;
with u as (
  select v.id, v.lot, v.name, v.platform, v.created_at, v.auction_date, v.auction_end_at,
         v.auction_end_utc, v.current_state_id, v.is_public, v.current_lead_id, v.last_scraped_at,
         cs.sort_order as fase_orden, coalesce(cs.is_final, false) as fase_final,
         coalesce(cs.is_public_listing, false) as fase_publica, coalesce(cs.is_active, false) as fase_activa,
         (v.image_url is null and v.image_url_2 is null and v.image_url_3 is null
            and v.image_url_4 is null and v.image_url_5 is null) as sin_fotos
    from public.vehicles v
    left join public.vehicle_states cs on cs.id = v.current_state_id
   where v.deleted_at is null
),
w as (select coalesce((select show_usa from public.web_settings where id = 1), false) as show_usa),
c as (
  select u.*,
    case when u.auction_end_at > now() then '1. subasta abierta (cierra más adelante)'
         when u.auction_end_at is not null and u.auction_end_at >= now() - interval '7 days'  then '2. cerrada hace hasta 7 días'
         when u.auction_end_at is not null and u.auction_end_at >= now() - interval '45 days' then '3. cerrada hace 8 a 45 días'
         when u.auction_end_at is not null and u.auction_end_at >= now() - interval '90 days' then '4. cerrada hace 46 a 90 días'
         when u.auction_end_at is not null then '5. cerrada hace más de 90 días'
         when u.auction_date is not null and u.auction_date <  current_date then '6. sólo el día, y ese día ya pasó'
         when u.auction_date is not null then '7. sólo el día, hoy o más adelante'
         else '8. sin fecha de cierre ni día' end as motivo,
    coalesce(u.auction_end_at::date, u.auction_date) as dia
    from u
   where u.is_public and u.fase_publica and u.fase_activa
),
res(ord, motivo, n) as (
  select 0, 'visibles en la web (condiciones de web.vehiculos_usa, sin el interruptor)', count(*) from c
  union all select 1, '   interruptor web_settings.show_usa activo (1 = sí, si es 0 la web no muestra ninguno)', (select show_usa::int from w)
  union all select 10 + left(motivo, 1)::int, motivo, count(*) from c group by motivo
  union all select 30, 'con auction_end_at pero sin auction_end_utc (la web no puede mostrar cuenta regresiva)',
                   count(*) from c where auction_end_at is not null and auction_end_utc is null
),
ej as (
  select motivo, row_number() over (partition by motivo order by dia nulls first, id) as rk,
         dia as fecha, 'usa'::text as origen, coalesce(platform::text || ' ', '') || lot || ' · ' || name as lote_o_titulo
    from c where motivo not like '1.%' and motivo not like '7.%'
)
select parte, motivo, n, origen, lote_o_titulo, fecha
  from (
    select 1 as parte, ord, motivo, n, null::text as origen, null::text as lote_o_titulo, null::date as fecha from res
    union all
    (select 2, row_number() over (order by rk, motivo, fecha nulls first, lote_o_titulo), motivo, null::bigint,
            origen, lote_o_titulo, fecha
       from ej
      order by rk, motivo, fecha nulls first, lote_o_titulo
      limit 20)
  ) t
 order by parte, ord;

-- ── BLOQUE 2A: USA que sobra ────────────────────────────────────────────────────
-- Vehículos vivos de USA sin fase, sin fecha de cierre, cerrados sin llegar a logística o sin fotos, por antigüedad de carga. Los ejemplos son los más antiguos de cada motivo. Esto es la lista de sospechosos: el bloque 3 dice cuáles no se tocan.
begin read only;
with u as (
  select v.id, v.lot, v.name, v.platform, v.created_at, v.auction_date, v.auction_end_at,
         v.auction_end_utc, v.current_state_id, v.is_public, v.current_lead_id, v.last_scraped_at,
         cs.sort_order as fase_orden, coalesce(cs.is_final, false) as fase_final,
         coalesce(cs.is_public_listing, false) as fase_publica, coalesce(cs.is_active, false) as fase_activa,
         (v.image_url is null and v.image_url_2 is null and v.image_url_3 is null
            and v.image_url_4 is null and v.image_url_5 is null) as sin_fotos
    from public.vehicles v
    left join public.vehicle_states cs on cs.id = v.current_state_id
   where v.deleted_at is null
),
lg as (select min(sort_order) as minsort from public.vehicle_states where is_logistics_phase),
c as (
  select u.*, case when u.created_at >= now() - interval '60 days'  then 'a) cargado hace 60 días o menos'
                 when u.created_at >= now() - interval '180 days' then 'b) cargado hace 61 a 180 días'
                 when u.created_at >= now() - interval '365 days' then 'c) cargado hace 181 a 365 días'
                 else 'd) cargado hace más de 365 días' end as edad,
         (u.auction_end_at is not null and u.auction_end_at < now()) as cerrado,
         exists (select 1 from public.vehicle_state_history vsh
                 join public.vehicle_states vs2 on vs2.id = vsh.to_state_id
                where vsh.vehicle_id = u.id and vs2.is_logistics_phase) as paso_logistica
    from u
),
m as (
  select c.*, x.motivo
    from c
    cross join lg
    cross join lateral (values
      ('1. sin fase', c.current_state_id is null),
      ('2. sin fecha de cierre', c.auction_end_at is null),
      ('3. cerrado en una fase anterior a logística, sin haber pasado por ella',
         c.cerrado and c.current_state_id is not null and not c.paso_logistica
         and lg.minsort is not null and c.fase_orden < lg.minsort and not c.fase_final),
      ('4. cerrado en una fase final, sin haber pasado por logística',
         c.cerrado and c.current_state_id is not null and not c.paso_logistica and c.fase_final),
      ('5. sin fotos', c.sin_fotos)
    ) x(motivo, aplica)
   where x.aplica
),
res(ord, motivo, n) as (
  select 0, 'vehículos USA vivos', count(*) from c
  union all select 1, 'vehículos distintos con al menos un motivo', count(distinct id) from m
  union all select 100 + row_number() over (order by motivo, edad), motivo || ' · ' || edad, count(*)
              from m group by motivo, edad
),
ej as (
  select motivo, row_number() over (partition by motivo order by created_at, id) as rk,
         created_at::date as fecha, 'usa'::text as origen,
         coalesce(platform::text || ' ', '') || lot || ' · ' || name as lote_o_titulo
    from m
)
select parte, motivo, n, origen, lote_o_titulo, fecha
  from (
    select 1 as parte, ord, motivo, n, null::text as origen, null::text as lote_o_titulo, null::date as fecha from res
    union all
    (select 2, row_number() over (order by rk, motivo, fecha nulls first, lote_o_titulo), motivo, null::bigint,
            origen, lote_o_titulo, fecha
       from ej
      order by rk, motivo, fecha nulls first, lote_o_titulo
      limit 20)
  ) t
 order by parte, ord;

-- ── BLOQUE 2B: repetidos por source_key (necesita la migración 20261030150000: si falla por «source_key», saltarlo) ───
-- Filas vivas de USA que son el mismo listado de subasta. La fila buena la decide la persona; acá sólo se cuentan las que no son la más antigua.
begin read only;
with g as (
  select v.id, v.lot, v.name, v.platform, v.created_at, v.source_key,
         row_number() over (partition by v.source_key order by v.created_at, v.id) as pos,
         count(*) over (partition by v.source_key) as n_grupo
    from public.vehicles v
   where v.deleted_at is null and v.source_key is not null
),
r as (select * from g where n_grupo > 1),
res(ord, motivo, n) as (
  select 0, 'vehículos vivos con source_key', (select count(*) from g)
  union all select 1, 'listados repetidos (grupos con 2 o más filas vivas)', count(*) from r where pos = 1
  union all select 2, 'filas implicadas', count(*) from r
  union all select 3, 'filas que no son la más antigua de su grupo (las que se revisarían)', count(*) from r where pos > 1
  union all select 4, 'el grupo más grande (filas)', coalesce(max(n_grupo), 0) from r
),
ej as (
  select 'repetido: no es la fila más antigua de su listado' as motivo,
         row_number() over (order by created_at, id) as rk, created_at::date as fecha, 'usa'::text as origen,
         coalesce(platform::text || ' ', '') || lot || ' · ' || name as lote_o_titulo
    from r where pos > 1
)
select parte, motivo, n, origen, lote_o_titulo, fecha
  from (
    select 1 as parte, ord, motivo, n, null::text as origen, null::text as lote_o_titulo, null::date as fecha from res
    union all
    (select 2, row_number() over (order by rk, motivo, fecha nulls first, lote_o_titulo), motivo, null::bigint,
            origen, lote_o_titulo, fecha
       from ej
      order by rk, motivo, fecha nulls first, lote_o_titulo
      limit 20)
  ) t
 order by parte, ord;

-- ── BLOQUE 3: lo que no se toca aunque esté cerrado ─────────────────────────────
-- De los vehículos USA cerrados, cuántos tienen cada motivo para NO tocarlos. Los motivos se solapan. Los ejemplos son los más antiguos de cada motivo.
begin read only;
with u as (
  select v.id, v.lot, v.name, v.platform, v.created_at, v.auction_date, v.auction_end_at,
         v.auction_end_utc, v.current_state_id, v.is_public, v.current_lead_id, v.last_scraped_at,
         cs.sort_order as fase_orden, coalesce(cs.is_final, false) as fase_final,
         coalesce(cs.is_public_listing, false) as fase_publica, coalesce(cs.is_active, false) as fase_activa,
         (v.image_url is null and v.image_url_2 is null and v.image_url_3 is null
            and v.image_url_4 is null and v.image_url_5 is null) as sin_fotos
    from public.vehicles v
    left join public.vehicle_states cs on cs.id = v.current_state_id
   where v.deleted_at is null
),
cerrados as (select u.* from u where u.auction_end_at is not null and u.auction_end_at < now()),
f as (
  select u.id, u.lot, u.name, u.platform, u.auction_end_at,
    (u.current_lead_id is not null
       or exists (select 1 from public.vehicle_leads x where x.vehicle_id = u.id and x.is_active)) as con_cliente,
    exists (select 1 from public.vehicle_interests x where x.vehicle_id = u.id and x.is_active) as con_interes,
    exists (select 1 from public.vehicle_reservations x where x.vehicle_id = u.id and x.status in ('pending', 'confirmed')) as con_reserva,
    exists (select 1 from public.vehicle_payments x where x.vehicle_id = u.id and x.deleted_at is null) as con_pago,
    exists (select 1 from public.vehicle_expenses x where x.vehicle_id = u.id and x.deleted_at is null) as con_gasto,
    exists (select 1 from public.sales x where x.vehicle_id = u.id and x.deleted_at is null) as con_venta,
    exists (select 1 from public.quotes x where x.vehicle_id = u.id and x.deleted_at is null and x.kind = 'final') as con_cotizacion_final,
    exists (select 1 from public.quotes x join public.quote_invoices qi on qi.quote_id = x.id
             where x.vehicle_id = u.id and x.deleted_at is null) as con_comprobante,
    exists (select 1 from public.vehicle_documents x where x.vehicle_id = u.id and x.deleted_at is null) as con_documento,
    exists (select 1 from public.vehicle_transport x where x.vehicle_id = u.id) as con_transporte,
    exists (select 1 from public.customs_declaration_vehicles x where x.vehicle_id = u.id and x.removed_at is null) as con_dui,
    exists (select 1 from public.part_projects x where x.vehicle_id = u.id) as con_repuestos,
    u.id in (select w.vehicle_id from public.web_contact_requests w where w.vehicle_id is not null) as con_contacto_sitio
    from cerrados u
),
m as (
  select f.id, f.lot, f.name, f.platform, f.auction_end_at, x.motivo
    from f
    cross join lateral (values
      ('01. con cliente', f.con_cliente), ('02. con interés', f.con_interes), ('03. con reserva pendiente o confirmada', f.con_reserva),
      ('04. con pago', f.con_pago), ('05. con gasto', f.con_gasto), ('06. con venta', f.con_venta),
      ('07. con cotización final', f.con_cotizacion_final), ('08. con comprobante emitido', f.con_comprobante),
      ('09. con documento', f.con_documento), ('10. con transporte', f.con_transporte), ('11. con DUI activa', f.con_dui),
      ('12. con proyecto de repuestos', f.con_repuestos), ('13. con un contacto del sitio (cualquier fecha)', f.con_contacto_sitio)
    ) x(motivo, aplica)
   where x.aplica
),
res(ord, motivo, n) as (
  select 0, 'vehículos USA cerrados', (select count(*) from f)
  union all select 1, 'cerrados protegidos (al menos un motivo de abajo, no se tocan)', count(distinct id) from m
  union all select 2, 'cerrados sin ningún motivo (los únicos que podrían sobrar)', (select count(*) from f) - count(distinct id) from m
  union all select 10 + row_number() over (order by motivo), motivo, count(*) from m group by motivo
),
ej as (
  select motivo, row_number() over (partition by motivo order by auction_end_at, id) as rk,
         auction_end_at::date as fecha, 'usa'::text as origen,
         coalesce(platform::text || ' ', '') || lot || ' · ' || name as lote_o_titulo
    from m
)
select parte, motivo, n, origen, lote_o_titulo, fecha
  from (
    select 1 as parte, ord, motivo, n, null::text as origen, null::text as lote_o_titulo, null::date as fecha from res
    union all
    (select 2, row_number() over (order by rk, motivo, fecha nulls first, lote_o_titulo), motivo, null::bigint,
            origen, lote_o_titulo, fecha
       from ej
      order by rk, motivo, fecha nulls first, lote_o_titulo
      limit 20)
  ) t
 order by parte, ord;

-- ── BLOQUE 4: qué propone hoy «Borrado por lotes» (USA) ─────────────────────────
-- Reproduce en línea los criterios de trash_bulk_candidates('usa') (U1 a U8 y el filtro de la vista previa). Antes del tope de 200, «propone hoy» es el total real. La fecha de los ejemplos es la de carga. Si cambian los márgenes de esa función, hay que cambiarlos acá.
begin read only;
with u as (
  select v.id, v.lot, v.name, v.platform, v.created_at, v.auction_date, v.auction_end_at,
         v.auction_end_utc, v.current_state_id, v.is_public, v.current_lead_id, v.last_scraped_at,
         cs.sort_order as fase_orden, coalesce(cs.is_final, false) as fase_final,
         coalesce(cs.is_public_listing, false) as fase_publica, coalesce(cs.is_active, false) as fase_activa,
         (v.image_url is null and v.image_url_2 is null and v.image_url_3 is null
            and v.image_url_4 is null and v.image_url_5 is null) as sin_fotos
    from public.vehicles v
    left join public.vehicle_states cs on cs.id = v.current_state_id
   where v.deleted_at is null
),
lg as (select min(sort_order) as minsort from public.vehicle_states where is_logistics_phase),
rr as (
  select (r->>'id')::uuid as id
    from public.trash_batches tb, jsonb_array_elements(tb.summary->'roots') r
   where tb.status = 'restored' and tb.restored_at >= now() - interval '90 days' and r->>'origin' = 'usa'
),
c as (
  select u.id, u.lot, u.name, u.platform, u.created_at, u.auction_end_at, u.current_state_id,
         case
           when u.id in (select id from rr) then '00. restaurado hace 90 días o menos'
           when u.auction_end_at is null then 'U1. sin fecha de cierre'
           when u.auction_end_at >= now() - interval '45 days' then 'U1. cerró hace 45 días o menos'
           when u.created_at >= now() - interval '60 days' then 'U2. cargado hace 60 días o menos'
           when u.current_state_id is null then 'U3. sin fase'
           when exists (select 1 from public.vehicle_state_history vsh
                 join public.vehicle_states vs2 on vs2.id = vsh.to_state_id
                where vsh.vehicle_id = u.id and vs2.is_logistics_phase) then 'U3. ya pasó por una fase de logística'
           when not ((lg.minsort is not null and u.fase_orden < lg.minsort) or u.fase_final) then 'U3. fase actual no es anterior a logística ni final'
           when u.current_lead_id is not null or exists (select 1 from public.vehicle_leads x where x.vehicle_id = u.id and x.is_active) then 'U4. con cliente'
           when exists (select 1 from public.vehicle_payments x where x.vehicle_id = u.id and x.deleted_at is null) then 'U5. con pago'
           when exists (select 1 from public.vehicle_expenses x where x.vehicle_id = u.id and x.deleted_at is null) then 'U5. con gasto'
           when exists (select 1 from public.vehicle_reservations x where x.vehicle_id = u.id and x.status in ('pending', 'confirmed')) then 'U5. con reserva'
           when exists (select 1 from public.sales x where x.vehicle_id = u.id and x.deleted_at is null) then 'U5. con venta'
           when exists (select 1 from public.quotes x where x.vehicle_id = u.id and x.deleted_at is null and x.kind = 'final') then 'U6. con cotización final'
           when exists (select 1 from public.quotes x where x.vehicle_id = u.id and x.deleted_at is null and x.created_at > now() - interval '45 days') then 'U6. con cotización de los últimos 45 días'
           when exists (select 1 from public.vehicle_transport x where x.vehicle_id = u.id and nullif(btrim(x.booking_reference), '') is not null and not u.fase_final) then 'U7. en un embarque en curso'
           when exists (select 1 from public.customs_declaration_vehicles x where x.vehicle_id = u.id and x.removed_at is null) then 'U7. con DUI activa'
           when exists (select 1 from public.vehicle_documents x where x.vehicle_id = u.id and x.deleted_at is null) then 'U7. con documento'
           when exists (select 1 from public.vehicle_follow_ups x where x.vehicle_id = u.id and x.deleted_at is null and x.happened_at > now() - interval '45 days') then 'U8. con seguimiento de los últimos 45 días'
           when exists (select 1 from public.vehicle_interests x where x.vehicle_id = u.id and x.updated_at > now() - interval '45 days') then 'U8. con interés tocado en los últimos 45 días'
           when exists (select 1 from public.chat_messages x where x.vehicle_id = u.id and x.deleted_at is null and x.created_at > now() - interval '45 days') then 'U8. con chat de los últimos 45 días'
           when coalesce(u.last_scraped_at, u.created_at) >= now() - interval '30 days' then 'U8. scrapeado hace 30 días o menos'
           when exists (select 1 from public.quotes x join public.quote_invoices qi on qi.quote_id = x.id
                         where x.vehicle_id = u.id and x.deleted_at is null and x.import_source = 'usa') then 'filtro §7. con comprobante emitido'
           when exists (select 1 from public.part_projects pp
                          join public.part_items pi on pi.project_id = pp.id
                          join public.part_states ps on ps.id = pi.current_state_id
                         where pp.vehicle_id = u.id and pi.surplus_at is null and not ps.is_final) then 'filtro §7. con repuestos en curso'
         end as primer_criterio,
         (u.auction_end_at is not null and u.auction_end_at < now()) as cerrado
    from u cross join lg
),
k as (
  select c.*, (c.primer_criterio is null) as propuesto,
         (c.primer_criterio is null
          and c.id in (select w.vehicle_id from public.web_contact_requests w
                        where w.vehicle_id is not null and w.created_at > now() - interval '45 days')) as propuesto_con_contacto
    from c
),
m as (
  select k.id, k.lot, k.name, k.platform, k.created_at, x.motivo
    from k
    cross join lateral (values
      ('A. propone hoy', k.propuesto),
      ('B. cerrado y NO lo propone · ' || coalesce(k.primer_criterio, ''), k.cerrado and not k.propuesto),
      ('C. punto ciego: sin fase (nunca se propone)', k.current_state_id is null),
      ('C. punto ciego: sin fecha de cierre (nunca se propone)', k.auction_end_at is null),
      ('C. punto ciego: se propone aunque tiene un contacto del sitio en los últimos 45 días', k.propuesto_con_contacto)
    ) x(motivo, aplica)
   where x.aplica
),
res(ord, motivo, n) as (
  select 0, 'vehículos USA vivos', (select count(*) from k)
  union all select 1, 'cerrados', (select count(*) from k where cerrado)
  union all select 2, 'lo que muestra la pantalla de Borrado por lotes hoy (con el tope de 200)', least(200, (select count(*) from k where propuesto))
  union all select 10 + row_number() over (order by motivo), motivo, count(*) from m group by motivo
),
ej as (
  select motivo, row_number() over (partition by motivo order by created_at, id) as rk,
         created_at::date as fecha, 'usa'::text as origen,
         coalesce(platform::text || ' ', '') || lot || ' · ' || name as lote_o_titulo
    from m
)
select parte, motivo, n, origen, lote_o_titulo, fecha
  from (
    select 1 as parte, ord, motivo, n, null::text as origen, null::text as lote_o_titulo, null::date as fecha from res
    union all
    (select 2, row_number() over (order by rk, motivo, fecha nulls first, lote_o_titulo), motivo, null::bigint,
            origen, lote_o_titulo, fecha
       from ej
      order by rk, motivo, fecha nulls first, lote_o_titulo
      limit 20)
  ) t
 order by parte, ord;

-- ── BLOQUE 5: cotizaciones ──────────────────────────────────────────────────────
-- «viaja»: cotizaciones vivas de USA ancladas a esos vehículos, que se irían a la papelera con ellos (una final o con comprobante pesa más: pide revisar). «suelta»: sin vehículo, sin ficha de catálogo u oficina y sin cliente, que no son finales, por antigüedad. Una cotización dealer enlazada a una ficha cuenta como suelta acá: el bloque 5B la excluye.
begin read only;
with u as (
  select v.id, v.lot, v.name, v.platform, v.created_at, v.auction_date, v.auction_end_at,
         v.auction_end_utc, v.current_state_id, v.is_public, v.current_lead_id, v.last_scraped_at,
         cs.sort_order as fase_orden, coalesce(cs.is_final, false) as fase_final,
         coalesce(cs.is_public_listing, false) as fase_publica, coalesce(cs.is_active, false) as fase_activa,
         (v.image_url is null and v.image_url_2 is null and v.image_url_3 is null
            and v.image_url_4 is null and v.image_url_5 is null) as sin_fotos
    from public.vehicles v
    left join public.vehicle_states cs on cs.id = v.current_state_id
   where v.deleted_at is null
),
lg as (select min(sort_order) as minsort from public.vehicle_states where is_logistics_phase),
rr as (
  select (r->>'id')::uuid as id
    from public.trash_batches tb, jsonb_array_elements(tb.summary->'roots') r
   where tb.status = 'restored' and tb.restored_at >= now() - interval '90 days' and r->>'origin' = 'usa'
),
c as (
  select u.id, u.lot, u.name, u.platform, u.created_at, u.auction_end_at, u.current_state_id,
         case
           when u.id in (select id from rr) then '00. restaurado hace 90 días o menos'
           when u.auction_end_at is null then 'U1. sin fecha de cierre'
           when u.auction_end_at >= now() - interval '45 days' then 'U1. cerró hace 45 días o menos'
           when u.created_at >= now() - interval '60 days' then 'U2. cargado hace 60 días o menos'
           when u.current_state_id is null then 'U3. sin fase'
           when exists (select 1 from public.vehicle_state_history vsh
                 join public.vehicle_states vs2 on vs2.id = vsh.to_state_id
                where vsh.vehicle_id = u.id and vs2.is_logistics_phase) then 'U3. ya pasó por una fase de logística'
           when not ((lg.minsort is not null and u.fase_orden < lg.minsort) or u.fase_final) then 'U3. fase actual no es anterior a logística ni final'
           when u.current_lead_id is not null or exists (select 1 from public.vehicle_leads x where x.vehicle_id = u.id and x.is_active) then 'U4. con cliente'
           when exists (select 1 from public.vehicle_payments x where x.vehicle_id = u.id and x.deleted_at is null) then 'U5. con pago'
           when exists (select 1 from public.vehicle_expenses x where x.vehicle_id = u.id and x.deleted_at is null) then 'U5. con gasto'
           when exists (select 1 from public.vehicle_reservations x where x.vehicle_id = u.id and x.status in ('pending', 'confirmed')) then 'U5. con reserva'
           when exists (select 1 from public.sales x where x.vehicle_id = u.id and x.deleted_at is null) then 'U5. con venta'
           when exists (select 1 from public.quotes x where x.vehicle_id = u.id and x.deleted_at is null and x.kind = 'final') then 'U6. con cotización final'
           when exists (select 1 from public.quotes x where x.vehicle_id = u.id and x.deleted_at is null and x.created_at > now() - interval '45 days') then 'U6. con cotización de los últimos 45 días'
           when exists (select 1 from public.vehicle_transport x where x.vehicle_id = u.id and nullif(btrim(x.booking_reference), '') is not null and not u.fase_final) then 'U7. en un embarque en curso'
           when exists (select 1 from public.customs_declaration_vehicles x where x.vehicle_id = u.id and x.removed_at is null) then 'U7. con DUI activa'
           when exists (select 1 from public.vehicle_documents x where x.vehicle_id = u.id and x.deleted_at is null) then 'U7. con documento'
           when exists (select 1 from public.vehicle_follow_ups x where x.vehicle_id = u.id and x.deleted_at is null and x.happened_at > now() - interval '45 days') then 'U8. con seguimiento de los últimos 45 días'
           when exists (select 1 from public.vehicle_interests x where x.vehicle_id = u.id and x.updated_at > now() - interval '45 days') then 'U8. con interés tocado en los últimos 45 días'
           when exists (select 1 from public.chat_messages x where x.vehicle_id = u.id and x.deleted_at is null and x.created_at > now() - interval '45 days') then 'U8. con chat de los últimos 45 días'
           when coalesce(u.last_scraped_at, u.created_at) >= now() - interval '30 days' then 'U8. scrapeado hace 30 días o menos'
           when exists (select 1 from public.quotes x join public.quote_invoices qi on qi.quote_id = x.id
                         where x.vehicle_id = u.id and x.deleted_at is null and x.import_source = 'usa') then 'filtro §7. con comprobante emitido'
           when exists (select 1 from public.part_projects pp
                          join public.part_items pi on pi.project_id = pp.id
                          join public.part_states ps on ps.id = pi.current_state_id
                         where pp.vehicle_id = u.id and pi.surplus_at is null and not ps.is_final) then 'filtro §7. con repuestos en curso'
         end as primer_criterio,
         (u.auction_end_at is not null and u.auction_end_at < now()) as cerrado
    from u cross join lg
),
cand_hoy as (select id from c where primer_criterio is null),
cand_sobra as (
  select u.id
    from u cross join lg
   where u.current_state_id is null or u.auction_end_at is null or u.sin_fotos
      or (u.auction_end_at < now() and u.current_state_id is not null
          and not exists (select 1 from public.vehicle_state_history vsh
                 join public.vehicle_states vs2 on vs2.id = vsh.to_state_id
                where vsh.vehicle_id = u.id and vs2.is_logistics_phase)
          and ((lg.minsort is not null and u.fase_orden < lg.minsort) or u.fase_final))
),
viajan as (
  select 'con los vehículos que propone el bloque 4' as grupo, q.id, q.kind, q.status, q.lead_id, q.created_at
    from public.quotes q
   where q.deleted_at is null and q.trash_batch_id is null and q.import_source = 'usa'
     and q.vehicle_id in (select id from cand_hoy)
  union all
  select 'con los vehículos que sobran del bloque 2A', q.id, q.kind, q.status, q.lead_id, q.created_at
    from public.quotes q
   where q.deleted_at is null and q.trash_batch_id is null and q.import_source = 'usa'
     and q.vehicle_id in (select id from cand_sobra)
),
v2 as (
  select grupo, id, created_at,
         grupo || ' · ' || case when kind = 'final' then 'final' else 'no final' end
               || ' · ' || case when lead_id is null then 'sin cliente' else 'con cliente' end
               || ' · ' || case when exists (select 1 from public.quote_invoices qi where qi.quote_id = viajan.id) then 'con comprobante' else 'sin comprobante' end as motivo
    from viajan
),
sueltas as (
  select q.id, q.import_source, q.created_at,
         case when q.created_at >= now() - interval '30 days' then 'a) de los últimos 30 días'
              when q.created_at >= now() - interval '90 days' then 'b) de hace 31 a 90 días'
              when q.created_at >= now() - interval '180 days' then 'c) de hace 91 a 180 días'
              else 'd) de hace más de 180 días' end as edad
    from public.quotes q
   where q.deleted_at is null and q.kind <> 'final'
     and q.vehicle_id is null and q.lead_id is null and q.catalog_vehicle_id is null and q.office_vehicle_id is null
),
m as (
  select 'viaja · ' || motivo as motivo, id, created_at, 'usa'::text as origen from v2
  union all
  select 'suelta · ' || import_source || ' · ' || edad, id, created_at, import_source from sueltas
),
res(ord, motivo, n) as (
  select 0, 'cotizaciones vivas en total', (select count(*) from public.quotes where deleted_at is null)
  union all select 1, 'cotizaciones que viajarían con el bloque 4 (distintas)', (select count(distinct id) from v2 where grupo like '%bloque 4')
  union all select 2, 'cotizaciones que viajarían con el bloque 2A (distintas)', (select count(distinct id) from v2 where grupo like '%2A')
  union all select 10 + row_number() over (order by motivo), motivo, count(*) from m group by motivo
),
ej as (
  select motivo, row_number() over (partition by motivo order by created_at, id) as rk,
         created_at::date as fecha, origen, 'cotización ' || left(id::text, 8) as lote_o_titulo
    from m
)
select parte, motivo, n, origen, lote_o_titulo, fecha
  from (
    select 1 as parte, ord, motivo, n, null::text as origen, null::text as lote_o_titulo, null::date as fecha from res
    union all
    (select 2, row_number() over (order by rk, motivo, fecha nulls first, lote_o_titulo), motivo, null::bigint,
            origen, lote_o_titulo, fecha
       from ej
      order by rk, motivo, fecha nulls first, lote_o_titulo
      limit 20)
  ) t
 order by parte, ord;

-- ── BLOQUE 5B: cotizaciones sueltas descontando las dealer (necesita la migración 20261105120000: si falla por «dealer_vehicle_id», saltarlo) ───
-- Igual que las «sueltas» del bloque 5, pero sin las que apuntan a una ficha dealer. Si 5B da menos que 5, esa diferencia son cotizaciones dealer con ficha: no son sueltas.
begin read only;
with s as (
  select q.id, q.import_source, q.created_at,
         case when q.created_at >= now() - interval '30 days' then 'a) de los últimos 30 días'
              when q.created_at >= now() - interval '90 days' then 'b) de hace 31 a 90 días'
              when q.created_at >= now() - interval '180 days' then 'c) de hace 91 a 180 días'
              else 'd) de hace más de 180 días' end as edad
    from public.quotes q
   where q.deleted_at is null and q.kind <> 'final'
     and q.vehicle_id is null and q.lead_id is null and q.catalog_vehicle_id is null and q.office_vehicle_id is null
     and q.dealer_vehicle_id is null
),
m as (select 'suelta · ' || import_source || ' · ' || edad as motivo, id, created_at, import_source as origen from s),
res(ord, motivo, n) as (
  select 0, 'cotizaciones sueltas (sin ninguna ancla, ni dealer)', (select count(*) from s)
  union all select 10 + row_number() over (order by motivo), motivo, count(*) from m group by motivo
),
ej as (
  select motivo, row_number() over (partition by motivo order by created_at, id) as rk,
         created_at::date as fecha, origen, 'cotización ' || left(id::text, 8) as lote_o_titulo
    from m
)
select parte, motivo, n, origen, lote_o_titulo, fecha
  from (
    select 1 as parte, ord, motivo, n, null::text as origen, null::text as lote_o_titulo, null::date as fecha from res
    union all
    (select 2, row_number() over (order by rk, motivo, fecha nulls first, lote_o_titulo), motivo, null::bigint,
            origen, lote_o_titulo, fecha
       from ej
      order by rk, motivo, fecha nulls first, lote_o_titulo
      limit 20)
  ) t
 order by parte, ord;

-- ── BLOQUE 6A: China ────────────────────────────────────────────────────────────
-- Catálogo China vivo: publicado sin fotos o sin precio, e inactivo sin cotizaciones. La fecha de los ejemplos es la de alta.
begin read only;
with c as (
  select cv.id, cv.description, cv.brand, cv.created_at, cv.is_active, cv.is_public,
         (cv.is_public and not exists (select 1 from public.catalog_vehicle_images i where i.catalog_vehicle_id = cv.id)) as publicada_sin_fotos,
         (cv.is_public and cv.public_price_from_usd is null and cv.public_price_usd is null) as publicada_sin_precio,
         (not cv.is_active and not exists (select 1 from public.quotes q where q.catalog_vehicle_id = cv.id and q.deleted_at is null)) as inactiva_sin_cotizaciones
    from public.catalog_vehicles cv
   where cv.deleted_at is null
),
m as (
  select c.*, x.motivo
    from c cross join lateral (values
      ('1. publicada sin fotos', c.publicada_sin_fotos),
      ('2. publicada sin precio', c.publicada_sin_precio),
      ('3. inactiva y sin ninguna cotización', c.inactiva_sin_cotizaciones)
    ) x(motivo, aplica)
   where x.aplica
),
res(ord, motivo, n) as (
  select 0, 'modelos China vivos', (select count(*) from c)
  union all select 1, 'modelos distintos con algún motivo', count(distinct id) from m
  union all select 10 + row_number() over (order by motivo), motivo, count(*) from m group by motivo
),
ej as (
  select motivo, row_number() over (partition by motivo order by created_at, id) as rk,
         created_at::date as fecha, 'china'::text as origen, coalesce(brand || ' · ', '') || description as lote_o_titulo
    from m
)
select parte, motivo, n, origen, lote_o_titulo, fecha
  from (
    select 1 as parte, ord, motivo, n, null::text as origen, null::text as lote_o_titulo, null::date as fecha from res
    union all
    (select 2, row_number() over (order by rk, motivo, fecha nulls first, lote_o_titulo), motivo, null::bigint,
            origen, lote_o_titulo, fecha
       from ej
      order by rk, motivo, fecha nulls first, lote_o_titulo
      limit 20)
  ) t
 order by parte, ord;

-- ── BLOQUE 6B: Oficina ──────────────────────────────────────────────────────────
-- Oficina viva: disponible sin cambios en 90 días, y vendida o retirada que sigue activa. La fecha de los ejemplos es la del último cambio.
begin read only;
with c as (
  select o.id, o.title, o.created_at, o.updated_at, o.status, o.is_active
    from public.office_vehicles o
   where o.deleted_at is null
),
m as (
  select c.*, x.motivo
    from c cross join lateral (values
      ('1. disponible sin cambios en 90 días', c.status = 'available' and c.updated_at < now() - interval '90 days'),
      ('2. vendida o retirada que sigue activa', c.status in ('sold', 'withdrawn') and c.is_active)
    ) x(motivo, aplica)
   where x.aplica
),
res(ord, motivo, n) as (
  select 0, 'vehículos de Oficina vivos', (select count(*) from c)
  union all select 1, 'vehículos distintos con algún motivo', count(distinct id) from m
  union all select 10 + row_number() over (order by motivo), motivo, count(*) from m group by motivo
),
ej as (
  select motivo, row_number() over (partition by motivo order by updated_at, id) as rk,
         updated_at::date as fecha, 'oficina'::text as origen, title as lote_o_titulo
    from m
)
select parte, motivo, n, origen, lote_o_titulo, fecha
  from (
    select 1 as parte, ord, motivo, n, null::text as origen, null::text as lote_o_titulo, null::date as fecha from res
    union all
    (select 2, row_number() over (order by rk, motivo, fecha nulls first, lote_o_titulo), motivo, null::bigint,
            origen, lote_o_titulo, fecha
       from ej
      order by rk, motivo, fecha nulls first, lote_o_titulo
      limit 20)
  ) t
 order by parte, ord;

-- ── BLOQUE 6C: dealer (necesita la migración 20261105120000 y las del precio: si falla por «dealer_price_at» o «dealer_vehicles», saltarlo) ───
-- Fichas del catálogo dealer activas cuyo precio se cargó hace más de 180 días. La fecha de los ejemplos es la del precio.
begin read only;
with c as (
  select d.id, d.title, d.dealer_price_at, d.created_at
    from public.dealer_vehicles d
   where d.is_active and d.dealer_price_at is not null and d.dealer_price_at < current_date - 180
),
m as (select '1. ficha activa con el precio de hace más de 180 días' as motivo, c.* from c),
res(ord, motivo, n) as (
  select 0, 'fichas dealer activas', (select count(*) from public.dealer_vehicles where is_active)
  union all select 1, 'fichas dealer activas sin ningún precio', (select count(*) from public.dealer_vehicles where is_active and dealer_price_at is null)
  union all select 10, motivo, count(*) from m group by motivo
),
ej as (
  select motivo, row_number() over (order by dealer_price_at, id) as rk,
         dealer_price_at as fecha, 'dealer'::text as origen, title as lote_o_titulo
    from m
)
select parte, motivo, n, origen, lote_o_titulo, fecha
  from (
    select 1 as parte, ord, motivo, n, null::text as origen, null::text as lote_o_titulo, null::date as fecha from res
    union all
    (select 2, row_number() over (order by rk, motivo, fecha nulls first, lote_o_titulo), motivo, null::bigint,
            origen, lote_o_titulo, fecha
       from ej
      order by rk, motivo, fecha nulls first, lote_o_titulo
      limit 20)
  ) t
 order by parte, ord;

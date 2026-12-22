-- Sacar de la web los vehículos de USA con la subasta cerrada (docs/DECISIONES.md, 2026-12-22 «USA sale sólo con la subasta
-- abierta»; issue #35).
--
-- El problema. `web.vehiculos_usa` publicaba un vehículo mientras su fase fuera vitrina («En subasta»), sin mirar ninguna fecha:
-- una subasta cerrada hace semanas seguía en el sitio. Además `fin_subasta_utc` salía de `auction_end_utc`, una columna que el
-- CRM no escribe (el CRM guarda el cierre en `auction_end_at`), así que un vehículo cargado desde el CRM llegaba al sitio sin
-- fecha y el sitio lo trataba como una subasta abierta.
--
-- La regla. Además de lo de hoy (`is_public`, fuera de la papelera, fase vitrina y activa, `show_usa`), un vehículo sale si su
-- fase es de logística (la fecha no cuenta: ese vehículo ya se compró) o si su «visible hasta» es futuro:
--     COALESCE(auction_end_at, auction_end_utc, (auction_date + 1)::timestamp AT TIME ZONE 'America/La_Paz')
-- `auction_end_at` manda; `auction_end_utc` queda de respaldo para datos viejos; con sólo `auction_date`, hasta el final de ese día
-- en Bolivia; sin ninguna fecha da NULL y no sale. `>` estricto: un cierre en este mismo instante ya no sale.
--
-- Qué hace (un solo BEGIN … COMMIT):
--   1. Índice parcial `idx_vehicles_web_cierre` sobre esa expresión, escrita igual que en la vista para que el planificador lo use.
--      Sin CONCURRENTLY: la migración es un único bloque (migration-atomicity) y la tabla es chica en producción.
--   2. `CREATE OR REPLACE VIEW web.vehiculos_usa`: el cuerpo de 20261007120000_esquema.sql copiado tal cual (SELECT y WHERE), con
--      dos cambios:
--      - `fin_subasta_utc` = COALESCE(auction_end_at, auction_end_utc) (mismo tipo; con fecha sola queda NULL: no se inventa una
--        hora);
--      - `vehicles v` pasa a ser un UNION ALL de dos ramas disjuntas con las mismas columnas: (a) la subasta abierta, que sólo mira
--        `vehicles` y se lee por el índice; (b) las fases de logística marcadas vitrina y activas, con la subasta no abierta.
--      Por qué dos ramas y no un OR en el WHERE: al planificar no se sabe qué fases son de logística, así que el planificador
--      supone que la rama de logística trae casi toda la tabla y recorre `vehicles` entera, vencidos incluidos (medido con
--      scripts/medicion-web-subastas-cerradas.sql: Seq Scan y 45.500 de 50.000 filas descartadas). Separadas, la rama (a) usa el
--      índice; la (b) recorre las fases de logística vitrina y lee los vehículos de cada una por `idx_vehicles_state`: sin
--      ninguna fase así (hoy), no lee `vehicles`.
--      Las columnas de las ramas son las que el SELECT lee de `v`, nunca `vl.*`/`vd.*`: `buy_now_price` no entra (web-price-leak).
--      Mismas columnas de salida, orden, tipos y permisos: el contrato web@1 no cambia de versión. CREATE OR REPLACE conserva los
--      GRANT y la vista dependiente `web.vehiculos`, y rechaza cualquier cambio de nombre, orden o tipo de columna.
--   3. `ANALYZE public.vehicle_states`: son una decena de filas y el autovacuum no las analiza nunca (su umbral es de 50
--      cambios). Sin estadísticas el planificador supone unas 30 fases de logística vitrina y la rama (b) recorre `vehicles`
--      entera (medido: Seq Scan de 45.500 filas); con ellas, Nested Loop por `idx_vehicles_state`. Si después alguien marca una
--      fase de logística como vitrina, la estadística vieja sigue estimando una fase y el plan sigue siendo ése, el correcto.
--
-- No escribe nada: ni `is_public`, ni la fase, ni la papelera. La vista calcula en el momento, así que corregir la fecha vuelve a
-- publicar el vehículo solo. No hay tabla, función, política ni permiso nuevo (la regla del REVOKE … FROM anon no aplica).
-- Producción: aplicarla ANTES del código (si el CRM sale primero sólo muestra motivos de más).

BEGIN;

-- ── 1. El índice que sostiene «subasta abierta» sin leer los vencidos ─────────────────────────────────────────────────────
CREATE INDEX idx_vehicles_web_cierre ON public.vehicles
  USING btree ((COALESCE(auction_end_at, auction_end_utc,
                         (((auction_date + 1))::timestamp without time zone AT TIME ZONE 'America/La_Paz'::text))))
  WHERE (is_public AND (deleted_at IS NULL));

-- ── 2. La vista ────────────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW web.vehiculos_usa AS
 WITH _pp AS (
         SELECT a.quote_blue_dollar,
            a.quote_official_dollar,
            ws.show_usa,
            ws.show_prices_bob,
            ws.show_price_ranges,
            ( SELECT qfv.id
                   FROM public.quote_formula_versions qfv
                  WHERE ((qfv.import_source = 'usa'::text) AND (qfv.status = 'published'::text))) AS version_id
           FROM public.app_settings a,
            public.web_settings ws
          WHERE ((a.id = 1) AND (ws.id = 1))
        )
 SELECT 'usa'::text AS origen,
    v.id,
    v.public_slug AS slug,
    v.name AS titulo,
    v.year AS anio,
    v.color,
    v.mileage AS km,
    (v.transmission)::text AS transmision,
    v.fuel_type AS combustible,
    v.body_style AS carroceria,
    v.drivetrain AS traccion,
    v.engine_type AS motor,
    v.cylinders AS cilindros,
    v.vehicle_type AS tipo,
    (
        CASE
            WHEN (NOT _pp.show_price_ranges) THEN v.public_price_usd
            WHEN (((v.public_price_version_id IS NULL) OR (v.public_price_version_id = _pp.version_id)) AND (v.public_price_blue = _pp.quote_blue_dollar) AND (v.public_price_official = _pp.quote_official_dollar)) THEN v.public_price_from_usd
            ELSE NULL::numeric
        END)::numeric(14,2) AS precio_usd,
    (
        CASE
            WHEN (NOT _pp.show_price_ranges) THEN NULL::numeric(14,2)
            WHEN (_pp.show_prices_bob AND ((v.public_price_version_id IS NULL) OR (v.public_price_version_id = _pp.version_id)) AND (v.public_price_blue = _pp.quote_blue_dollar) AND (v.public_price_official = _pp.quote_official_dollar)) THEN round((v.public_price_from_usd * v.public_price_blue), 2)
            ELSE NULL::numeric
        END)::numeric(14,2) AS precio_bob,
    v.public_price_note AS precio_nota,
    NULL::numeric(14,2) AS compra_inmediata_usd,
    v.estimated_retail_value AS valor_mercado_usa_usd,
    v.public_highlight AS destacado,
    v.lot AS lote,
    v.location AS ubicacion,
    v.auction_date AS fecha_subasta,
    COALESCE(v.auction_end_at, v.auction_end_utc) AS fin_subasta_utc,
    (v.sale_status)::text AS estado_subasta,
    v.sale_flags AS banderas_subasta,
    v.primary_damage AS dano_principal,
    v.secondary_damage AS dano_secundario,
    v.title_code AS codigo_titulo,
    v.run_and_drive AS enciende_y_anda,
    v.has_key AS tiene_llave,
    v.auction_note AS nota_subasta,
        CASE
            WHEN ((v.vin IS NULL) OR (length(v.vin) < 8)) THEN NULL::text
            ELSE (("left"(v.vin, 3) || '·····'::text) || "right"(v.vin, 4))
        END AS vin_parcial,
    v.image_url AS imagen,
    array_remove(ARRAY[v.image_url, v.image_url_2, v.image_url_3, v.image_url_4, v.image_url_5], NULL::text) AS imagenes,
    NULL::text AS categoria,
    NULL::text AS descripcion,
    NULL::text AS condicion,
    NULL::boolean AS negociable,
    NULL::boolean AS acepta_permuta,
    v.created_at AS publicado_en,
    v.updated_at AS actualizado_en,
    v.brand AS marca,
    v.model AS modelo,
    (
        CASE
            WHEN (_pp.show_price_ranges AND ((v.public_price_version_id IS NULL) OR (v.public_price_version_id = _pp.version_id)) AND (v.public_price_blue = _pp.quote_blue_dollar) AND (v.public_price_official = _pp.quote_official_dollar)) THEN v.public_price_to_usd
            ELSE NULL::numeric
        END)::numeric(14,2) AS precio_hasta_usd,
    (
        CASE
            WHEN (_pp.show_price_ranges AND _pp.show_prices_bob AND ((v.public_price_version_id IS NULL) OR (v.public_price_version_id = _pp.version_id)) AND (v.public_price_blue = _pp.quote_blue_dollar) AND (v.public_price_official = _pp.quote_official_dollar)) THEN round((v.public_price_to_usd * v.public_price_blue), 2)
            ELSE NULL::numeric
        END)::numeric(14,2) AS precio_bob_hasta
   FROM ((( SELECT vd.id, vd.public_slug, vd.name, vd.year, vd.color, vd.mileage, vd.transmission, vd.fuel_type,
                     vd.body_style, vd.drivetrain, vd.engine_type, vd.cylinders, vd.vehicle_type, vd.public_price_usd,
                     vd.public_price_version_id, vd.public_price_blue, vd.public_price_official,
                     vd.public_price_from_usd, vd.public_price_note, vd.estimated_retail_value, vd.public_highlight,
                     vd.lot, vd.location, vd.auction_date, vd.auction_end_at, vd.auction_end_utc, vd.sale_status,
                     vd.sale_flags, vd.primary_damage, vd.secondary_damage, vd.title_code, vd.run_and_drive,
                     vd.has_key, vd.auction_note, vd.vin, vd.image_url, vd.image_url_2, vd.image_url_3,
                     vd.image_url_4, vd.image_url_5, vd.created_at, vd.updated_at, vd.brand, vd.model,
                     vd.public_price_to_usd, vd.current_state_id, vd.is_public, vd.deleted_at
                   FROM public.vehicles vd
                  WHERE (vd.is_public AND (vd.deleted_at IS NULL) AND (COALESCE(vd.auction_end_at, vd.auction_end_utc, (((vd.auction_date + 1))::timestamp without time zone AT TIME ZONE 'America/La_Paz'::text)) > now()))
                UNION ALL
                 SELECT vl.id, vl.public_slug, vl.name, vl.year, vl.color, vl.mileage, vl.transmission, vl.fuel_type,
                     vl.body_style, vl.drivetrain, vl.engine_type, vl.cylinders, vl.vehicle_type, vl.public_price_usd,
                     vl.public_price_version_id, vl.public_price_blue, vl.public_price_official,
                     vl.public_price_from_usd, vl.public_price_note, vl.estimated_retail_value, vl.public_highlight,
                     vl.lot, vl.location, vl.auction_date, vl.auction_end_at, vl.auction_end_utc, vl.sale_status,
                     vl.sale_flags, vl.primary_damage, vl.secondary_damage, vl.title_code, vl.run_and_drive,
                     vl.has_key, vl.auction_note, vl.vin, vl.image_url, vl.image_url_2, vl.image_url_3,
                     vl.image_url_4, vl.image_url_5, vl.created_at, vl.updated_at, vl.brand, vl.model,
                     vl.public_price_to_usd, vl.current_state_id, vl.is_public, vl.deleted_at
                   FROM (public.vehicles vl
                     JOIN public.vehicle_states ls ON ((ls.id = vl.current_state_id)))
                  WHERE (vl.is_public AND (vl.deleted_at IS NULL) AND ls.is_logistics_phase AND ls.is_public_listing AND ls.is_active
                    AND (NOT COALESCE((COALESCE(vl.auction_end_at, vl.auction_end_utc, (((vl.auction_date + 1))::timestamp without time zone AT TIME ZONE 'America/La_Paz'::text)) > now()), false)))) v
     JOIN public.vehicle_states s ON ((s.id = v.current_state_id)))
     CROSS JOIN _pp)
  WHERE (v.is_public AND (v.deleted_at IS NULL) AND s.is_public_listing AND s.is_active AND _pp.show_usa);

-- ── 3. Estadísticas de las fases, para que la rama de logística no recorra la tabla ───────────────────────────────────────
ANALYZE public.vehicle_states;

COMMENT ON VIEW web.vehiculos_usa IS 'Vehículos de subasta en EE.UU. visibles en la web. Tres condiciones a la vez: el vehículo marcado is_public, su estado actual marcado is_public_listing, y el interruptor global web_settings.show_usa. El VIN sale enmascarado. precio_usd/precio_bob/precio_hasta_usd/precio_bob_hasta: docs/precio-publico.md §5.3-§8 (el sello compara, no calcula). compra_inmediata_usd es NULL fijo sin excepción — no referencia vehicles.buy_now_price en ninguna parte de esta vista (§9, Red 1 de sql-parity). Desde 20261222120000: fuera de una fase de logística (marcada vitrina y activa) sale sólo con la subasta abierta — cierre = auction_end_at; si falta, auction_end_utc; con sólo auction_date, hasta el fin de ese día en America/La_Paz; sin ninguna fecha no sale; un cierre en este instante ya no sale. fin_subasta_utc = COALESCE(auction_end_at, auction_end_utc), NULL con fecha sola. Nada despublica ni mueve la fase: corregir la fecha lo vuelve a publicar. vehicles entra como UNION ALL de dos ramas disjuntas (subasta abierta, por idx_vehicles_web_cierre; fase de logística vitrina) para que el planificador no recorra los vencidos. Lo prueba la sonda de test/sql-parity/web-usa-subasta-probe.ts.';

COMMIT;

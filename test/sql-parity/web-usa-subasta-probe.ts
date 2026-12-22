/**
 * Sonda de COMPORTAMIENTO de la regla «USA sale sólo con la subasta abierta»
 * de `web.vehiculos_usa` (migración 20261222120000). Corre dentro de un
 * `BEGIN … ROLLBACK` desde `pnpm gen:sql-snapshot`.
 *
 * QUÉ FIJA
 *
 *   · LA REGLA. Siembra un vehículo USA por caso de `WEB_USA_SUBASTA_CASES` y lo
 *     lee como `anon` (el rol del sitio) desde `web.vehiculos_usa` y desde
 *     `web.vehiculos`. `web-usa-subasta.sql-parity.test.ts` afirma la tabla
 *     esperada y que `usaWebVisibility` (TS) conteste lo mismo.
 *   · `fin_subasta_utc` = `COALESCE(auction_end_at, auction_end_utc)`, NULL con
 *     fecha sola.
 *   · EL ÍNDICE. `idx_vehicles_web_cierre` existe, es parcial y la vista lo puede
 *     usar (con el Seq Scan apagado el plan lo nombra: la expresión de la vista y
 *     la del índice son la misma). El volumen se mide aparte, a 50.000 filas
 *     (scripts/medicion-web-subastas-cerradas.sql).
 *
 * SIN MARCAS DE TIEMPO. Las fechas de cada caso se siembran relativas a `now()`
 * (el inicio de la transacción, así que «cierra en este instante» es exacto) y
 * vuelven como desplazamientos: segundos para los instantes y días, contados
 * desde hoy en La Paz, para `auction_date`. El snapshot no cambia en cada
 * regeneración y el test arma el mismo caso con un «ahora» fijo.
 *
 * La siembra usa la fase inicial del seed (vitrina, no de logística) y marca como
 * vitrina, dentro de la transacción, la primera fase activa de logística: en el
 * seed ninguna es las dos cosas a la vez.
 */

export type WebUsaSubastaPhase = 'vitrina' | 'logistica' | 'ninguna'

export interface WebUsaSubastaCase {
  key: string
  note: string
  phase: WebUsaSubastaPhase
  isPublic: boolean
  /** `auction_end_at` en segundos desde `now()`; null = sin dato. */
  endAtSeconds: number | null
  /** `auction_end_utc` en segundos desde `now()`; null = sin dato. */
  endUtcSeconds: number | null
  /** `auction_date` en días desde hoy en La Paz; null = sin dato. */
  dateDays: number | null
}

const HORA = 3600

export const WEB_USA_SUBASTA_CASES: WebUsaSubastaCase[] = [
  {
    key: 'futuro',
    note: 'cierre futuro',
    phase: 'vitrina',
    isPublic: true,
    endAtSeconds: HORA,
    endUtcSeconds: null,
    dateDays: null,
  },
  {
    key: 'pasado',
    note: 'cierre pasado',
    phase: 'vitrina',
    isPublic: true,
    endAtSeconds: -HORA,
    endUtcSeconds: null,
    dateDays: null,
  },
  {
    key: 'ahora',
    note: 'cierre en este instante',
    phase: 'vitrina',
    isPublic: true,
    endAtSeconds: 0,
    endUtcSeconds: null,
    dateDays: null,
  },
  {
    key: 'soloUtcFuturo',
    note: 'sólo auction_end_utc, futuro',
    phase: 'vitrina',
    isPublic: true,
    endAtSeconds: null,
    endUtcSeconds: HORA,
    dateDays: null,
  },
  {
    key: 'soloUtcPasado',
    note: 'sólo auction_end_utc, pasado',
    phase: 'vitrina',
    isPublic: true,
    endAtSeconds: null,
    endUtcSeconds: -HORA,
    dateDays: null,
  },
  {
    key: 'atFuturoUtcPasado',
    note: 'auction_end_at futuro manda sobre auction_end_utc pasado',
    phase: 'vitrina',
    isPublic: true,
    endAtSeconds: HORA,
    endUtcSeconds: -HORA,
    dateDays: null,
  },
  {
    key: 'atPasadoUtcFuturo',
    note: 'auction_end_at pasado manda sobre auction_end_utc futuro',
    phase: 'vitrina',
    isPublic: true,
    endAtSeconds: -HORA,
    endUtcSeconds: HORA,
    dateDays: null,
  },
  {
    key: 'atPasadoFechaHoy',
    note: 'auction_end_at pasado manda sobre la fecha de hoy',
    phase: 'vitrina',
    isPublic: true,
    endAtSeconds: -HORA,
    endUtcSeconds: null,
    dateDays: 0,
  },
  {
    key: 'soloFechaHoy',
    note: 'sólo auction_date, hoy en La Paz',
    phase: 'vitrina',
    isPublic: true,
    endAtSeconds: null,
    endUtcSeconds: null,
    dateDays: 0,
  },
  {
    key: 'soloFechaManana',
    note: 'sólo auction_date, mañana en La Paz',
    phase: 'vitrina',
    isPublic: true,
    endAtSeconds: null,
    endUtcSeconds: null,
    dateDays: 1,
  },
  {
    key: 'soloFechaAyer',
    note: 'sólo auction_date, ayer en La Paz',
    phase: 'vitrina',
    isPublic: true,
    endAtSeconds: null,
    endUtcSeconds: null,
    dateDays: -1,
  },
  {
    key: 'sinFechas',
    note: 'sin ninguna fecha',
    phase: 'vitrina',
    isPublic: true,
    endAtSeconds: null,
    endUtcSeconds: null,
    dateDays: null,
  },
  {
    key: 'logisticaPasado',
    note: 'fase de logística vitrina, cierre pasado',
    phase: 'logistica',
    isPublic: true,
    endAtSeconds: -HORA,
    endUtcSeconds: null,
    dateDays: null,
  },
  {
    key: 'logisticaSinFecha',
    note: 'fase de logística vitrina, sin fecha',
    phase: 'logistica',
    isPublic: true,
    endAtSeconds: null,
    endUtcSeconds: null,
    dateDays: null,
  },
  {
    key: 'logisticaFuturo',
    note: 'fase de logística vitrina, cierre futuro (una sola fila)',
    phase: 'logistica',
    isPublic: true,
    endAtSeconds: HORA,
    endUtcSeconds: null,
    dateDays: null,
  },
  {
    key: 'sinFaseFuturo',
    note: 'sin fase, cierre futuro',
    phase: 'ninguna',
    isPublic: true,
    endAtSeconds: HORA,
    endUtcSeconds: null,
    dateDays: null,
  },
  {
    key: 'noPublicoFuturo',
    note: 'is_public = false, cierre futuro',
    phase: 'vitrina',
    isPublic: false,
    endAtSeconds: HORA,
    endUtcSeconds: null,
    dateDays: null,
  },
]

export interface WebUsaSubastaProbeSnapshot {
  /** Lo que la base guardó y lo que `anon` vio, caso por caso, en el orden de la tabla. */
  cases: Array<{
    key: string
    /** La fila quedó con fase (`current_state_id` no nulo). */
    hasState: boolean
    /** Filas de `web.vehiculos_usa` con ese id, leídas como `anon`. */
    rowsUsa: number
    /** Filas de `web.vehiculos` con ese id, leídas como `anon`. */
    rowsUnion: number
    /** `fin_subasta_utc` en segundos desde `now()`; null si no salió o si es NULL. */
    finSubastaSeconds: number | null
    /** `fecha_subasta` en días desde hoy en La Paz; null si no salió o si es NULL. */
    fechaSubastaDays: number | null
  }>
  index: {
    definition: string
    viewUsesIndex: boolean
  }
  acl: {
    anonSelect: boolean
    authenticatedSelect: boolean
  }
}

function sqlNumber(value: number | null): string {
  return value === null ? 'null' : String(value)
}

export function webUsaSubastaProbeSql(): string {
  const rows = WEB_USA_SUBASTA_CASES.map(
    (c, i) =>
      `(${i + 1}, '${c.key}', '${c.phase}', ${c.isPublic}, ${sqlNumber(c.endAtSeconds)}, ${sqlNumber(c.endUtcSeconds)}, ${sqlNumber(c.dateDays)})`,
  ).join(',\n  ')
  return `
begin;

create temp table _wus_casos (
  ord int, key text, phase text, is_public boolean,
  end_at_s int, end_utc_s int, date_d int
) on commit drop;
insert into _wus_casos values
  ${rows};

create temp table _wus_out (payload jsonb) on commit drop;

do $probe$
declare
  v_owner     uuid := (select id from public.profiles where role = 'owner' order by created_at limit 1);
  v_inicial   uuid := (select id from public.vehicle_states
                        where is_initial and is_active and not is_logistics_phase
                        order by sort_order limit 1);
  v_logistica uuid := (select id from public.vehicle_states
                        where is_logistics_phase and is_active
                        order by sort_order limit 1);
  v_hoy   date := (now() at time zone 'America/La_Paz')::date;
  c       record;
  v_id    uuid;
  v_usa   int;
  v_union int;
  v_fin   timestamptz;
  v_fecha date;
  v_state uuid;
  v_plan  json;
  v_cases jsonb := '[]'::jsonb;
begin
  if v_owner is null or v_inicial is null or v_logistica is null then
    raise exception 'sonda web-usa-subasta: el seed necesita un owner, una fase inicial que no sea de logística y una fase de logística activa';
  end if;

  update public.web_settings set show_usa = true where id = 1;
  update public.vehicle_states set is_public_listing = true, is_active = true where id = v_inicial;
  update public.vehicle_states set is_public_listing = true, is_active = true where id = v_logistica;

  for c in select * from _wus_casos order by ord loop
    insert into public.vehicles
      (lot, name, created_by, updated_by, current_state_id, is_public,
       auction_end_at, auction_end_utc, auction_date)
    values
      ('ZZ-WUS-' || c.ord, 'ZZ sonda subasta ' || c.key, v_owner, v_owner,
       case c.phase when 'vitrina' then v_inicial when 'logistica' then v_logistica end,
       c.is_public,
       now() + make_interval(secs => c.end_at_s),
       now() + make_interval(secs => c.end_utc_s),
       v_hoy + c.date_d)
    returning id, current_state_id into v_id, v_state;

    set local role anon;
    select count(*)::int, max(t.fin_subasta_utc), max(t.fecha_subasta)
      into v_usa, v_fin, v_fecha
      from web.vehiculos_usa t where t.id = v_id;
    select count(*)::int into v_union from web.vehiculos t where t.id = v_id;
    reset role;

    v_cases := v_cases || jsonb_build_array(jsonb_build_object(
      'key', c.key,
      'hasState', v_state is not null,
      'rowsUsa', v_usa,
      'rowsUnion', v_union,
      'finSubastaSeconds', round(extract(epoch from (v_fin - now())))::int,
      'fechaSubastaDays', v_fecha - v_hoy));
  end loop;

  set local role anon;
  set local enable_seqscan = off;
  execute 'explain (format json) select * from web.vehiculos_usa' into v_plan;
  reset enable_seqscan;
  reset role;

  insert into _wus_out values (jsonb_build_object(
    'cases', v_cases,
    'viewUsesIndex', v_plan::text like '%idx_vehicles_web_cierre%'));
end
$probe$;

select jsonb_build_object(
  'cases', (select payload -> 'cases' from _wus_out),
  'index', jsonb_build_object(
    'definition', pg_get_indexdef('public.idx_vehicles_web_cierre'::regclass),
    'viewUsesIndex', (select (payload ->> 'viewUsesIndex')::boolean from _wus_out)),
  'acl', jsonb_build_object(
    'anonSelect', has_table_privilege('anon', 'web.vehiculos_usa', 'select'),
    'authenticatedSelect', has_table_privilege('authenticated', 'web.vehiculos_usa', 'select'))
)::text;

rollback;
`
}

export function parseWebUsaSubastaProbe(
  raw: string,
): WebUsaSubastaProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la subasta abierta de web.vehiculos_usa no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return JSON.parse(line) as WebUsaSubastaProbeSnapshot
}

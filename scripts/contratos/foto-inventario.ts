// Lo que hay en `public` y `web`, leído del catálogo y no de un volcado: `contrato:foto:probar` compara el de la base del carril con el
// de la foto ya cargada. Comparar foto contra foto no alcanza, porque las dos pasan por los mismos filtros de `foto-texto.ts`: lo que
// un filtro se comiera faltaría en los dos lados. El estado de un trigger no entra (la foto apaga a propósito los de dirección fija).
const ROLES = "('anon'), ('authenticated'), ('service_role')"
const ESQUEMAS = "('public'::regnamespace, 'web'::regnamespace)"

export const INVENTARIO = `
set search_path = '';
with lineas(linea) as (
  select format('relación %s (%s) rls=%s forzada=%s opciones=%s', c.oid::regclass, c.relkind, c.relrowsecurity, c.relforcerowsecurity, c.reloptions)
  from pg_class c where c.relnamespace in ${ESQUEMAS} and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
  union all
  select format('columna %s.%I %s nula=%s', c.oid::regclass, a.attname, format_type(a.atttypid, a.atttypmod), not a.attnotnull)
  from pg_attribute a join pg_class c on c.oid = a.attrelid
  where c.relnamespace in ${ESQUEMAS} and c.relkind in ('r', 'p', 'v', 'm', 'f') and a.attnum > 0 and not a.attisdropped
  union all
  select pg_get_indexdef(i.indexrelid)
  from pg_index i join pg_class c on c.oid = i.indrelid where c.relnamespace in ${ESQUEMAS}
  union all
  select format('restricción %s %I: %s', r.conrelid::regclass, r.conname, pg_get_constraintdef(r.oid))
  from pg_constraint r where r.connamespace in ${ESQUEMAS}
  union all
  select format('función %s definer=%s config=%s cuerpo=%s', p.oid::regprocedure, p.prosecdef, p.proconfig, md5(p.prosrc))
  from pg_proc p where p.pronamespace in ${ESQUEMAS}
  union all
  select pg_get_triggerdef(t.oid)
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
  where c.relnamespace in ${ESQUEMAS} and not t.tgisinternal
  union all
  select format('política %s %I %s permisiva=%s roles=%s using=%s check=%s', p.polrelid::regclass, p.polname, p.polcmd, p.polpermissive,
    (select string_agg(case r when 0 then 'public' else pg_get_userbyid(r)::text end, ',' order by r) from unnest(p.polroles) r),
    pg_get_expr(p.polqual, p.polrelid), pg_get_expr(p.polwithcheck, p.polrelid))
  from pg_policy p join pg_class c on c.oid = p.polrelid where c.relnamespace in ${ESQUEMAS}
  union all
  select format('tipo %s (%s) %s', t.oid::regtype, t.typtype,
    (select string_agg(e.enumlabel, ',' order by e.enumsortorder) from pg_enum e where e.enumtypid = t.oid))
  from pg_type t where t.typnamespace in ${ESQUEMAS} and t.typtype in ('e', 'd', 'r')
  union all
  select format('permiso %s %s en %s', r.rol, x.permiso, c.oid::regclass)
  from pg_class c
  cross join (values ${ROLES}) r(rol)
  cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) x(permiso)
  where c.relnamespace in ${ESQUEMAS} and c.relkind in ('r', 'p', 'v', 'm', 'f') and has_table_privilege(r.rol, c.oid, x.permiso)
  union all
  select format('permiso %s %s en %s.%I', pg_get_userbyid(x.grantee), x.privilege_type, c.oid::regclass, a.attname)
  from pg_attribute a join pg_class c on c.oid = a.attrelid cross join aclexplode(a.attacl) x
  where c.relnamespace in ${ESQUEMAS} and x.grantee <> 0
  union all
  select format('permiso %s %s en %s', r.rol, x.permiso, c.oid::regclass)
  from pg_class c
  cross join (values ${ROLES}) r(rol)
  cross join (values ('USAGE'), ('SELECT'), ('UPDATE')) x(permiso)
  where c.relnamespace in ${ESQUEMAS} and c.relkind = 'S' and has_sequence_privilege(r.rol, c.oid, x.permiso)
  union all
  select format('permiso %s EXECUTE en %s', r.rol, p.oid::regprocedure)
  from pg_proc p cross join (values ${ROLES}) r(rol)
  where p.pronamespace in ${ESQUEMAS} and has_function_privilege(r.rol, p.oid, 'EXECUTE')
  union all
  select format('permiso %s %s en el esquema %s', r.rol, x.permiso, n.nspname)
  from pg_namespace n cross join (values ${ROLES}) r(rol) cross join (values ('USAGE'), ('CREATE')) x(permiso)
  where n.oid in ${ESQUEMAS} and has_schema_privilege(r.rol, n.oid, x.permiso)
  union all
  select format('por defecto en %s (%s): %s %s', d.defaclnamespace::regnamespace, d.defaclobjtype,
    case x.grantee when 0 then 'public' else pg_get_userbyid(x.grantee)::text end, x.privilege_type)
  from pg_default_acl d cross join aclexplode(d.defaclacl) x
  where d.defaclnamespace in ${ESQUEMAS} and d.defaclrole = 'postgres'::regrole
)
select regexp_replace(linea, E'\\\\s+', ' ', 'g') from lineas order by 1;
`

/** Lo que está en un inventario y no en el otro: `falta` en la foto cargada, `sobra` en ella. Puro. */
export function compararInventarios(
  carril: string,
  foto: string,
): { falta: string[]; sobra: string[] } {
  const lineas = (texto: string) => texto.split('\n').filter(Boolean)
  const sinLas = (unas: string[], otras: Set<string>) =>
    unas.filter((l) => !otras.has(l))
  const deCarril = lineas(carril)
  const deFoto = lineas(foto)
  return {
    falta: sinLas(deCarril, new Set(deFoto)),
    sobra: sinLas(deFoto, new Set(deCarril)),
  }
}

/**
 * Cualquier rol aparece como asesor en la web, y nadie se publica solo (docs/DECISIONES.md, 2026-12-22; migración
 * `20261222130000_perfil_publico_cualquier_rol.sql`). Medido por COMPORTAMIENTO, no por el texto de la vista:
 *
 *   · `web.asesores` devuelve a dueño, admin y asesor con el perfil completo, siempre con cargo «Asesor»; negar una sola de
 *     sus condiciones lo saca (las claves `vista/falta/<key>` son las de `publicProfileSiteChecks`), y cambiar el rol no;
 *   · el contacto directo de `web.solicitar_asesor` (como `anon`, por `p_asesor_handle`) atiende a cualquier rol publicado, y no
 *     a un bloqueado ni a quien no tiene WhatsApp;
 *   · el asesor de `web.portal_snapshot` dice «Asesor» aunque sea un admin;
 *   · la RLS de `profiles`: un asesor no se prende ni se apaga solo (42501) pero sigue editando su perfil (sin 42P17); un admin
 *     se prende a sí mismo y a un asesor, no al dueño (cero filas); el dueño, a sí mismo y a un admin.
 *
 * Corre como `postgres`. Cada caso en una subtransacción que se deshace; la sonda entera termina en ROLLBACK. Sólo texto fijo.
 * Necesita en el seed un dueño, un admin y un asesor activos, sin bloquear y con usuario (handle).
 */
export interface PerfilPublicoProbeSnapshot {
  /** `caso/dato` → texto. */
  cells: Record<string, string>
}

export function perfilPublicoProbeSql(): string {
  return `
begin;

create temp table _sonda_pp (payload jsonb) on commit drop;

-- Una sentencia como un usuario de la app (rol authenticated + claims): el resultado o 'err:<sqlstate>'; sin filas, 'null'.
create function pg_temp.as_user(p_uid uuid, p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    execute p_sql into v;
  exception when others then
    v := 'err:' || sqlstate;
  end;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  return coalesce(v, 'null');
end
$f$;

-- El contacto directo como lo llama el sitio (anon), por el handle: 'directo:<bool> cargo:<texto> mismo-handle:<bool>'.
create function pg_temp.directo(p_token text, p_handle text) returns text language plpgsql as $f$
declare v text;
begin
  execute 'set local role anon';
  begin
    select format('directo:%s cargo:%s mismo-handle:%s', s.es_directo::text, coalesce(s.cargo, 'null'),
                  coalesce(s.asesor_handle = p_handle, false)::text)
      into v
      from web.solicitar_asesor(p_visitor_token => p_token, p_asesor_handle => p_handle) s;
  exception when others then
    v := 'err:' || sqlstate;
  end;
  execute 'reset role';
  return coalesce(v, 'null');
end
$f$;

-- Lo que dice web.asesores de una persona: 'sale:<cargo>' o 'no sale'.
create function pg_temp.vista(p_id uuid) returns text language sql as $f$
  select coalesce((select 'sale:' || coalesce(a.cargo, 'null') from web.asesores a where a.id = p_id), 'no sale')
$f$;

-- Deja a una persona con todo lo que pide la vista (como postgres).
create function pg_temp.completar(p_id uuid, p_whatsapp text) returns void language sql as $f$
  update public.profiles
     set is_public_profile = true, is_active = true, is_blocked = false, public_whatsapp = p_whatsapp
   where id = p_id
$f$;

do $sonda$
declare
  v_owner   uuid;
  v_admin   uuid;
  v_adv     uuid;
  v_handle  text;
  v_lead    uuid;
  v_res     jsonb := '{}'::jsonb;
  v_actor   record;
  v_key     text;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked and handle is not null order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked and handle is not null order by email limit 1;
  select id into v_adv from public.profiles
   where role = 'advisor' and is_active and not is_blocked and handle is not null order by email limit 1;
  if v_owner is null or v_admin is null or v_adv is null then
    raise exception 'La sonda del perfil público necesita en el seed un dueño, un admin y un asesor activos, sin bloquear y con usuario (handle)';
  end if;

  -- 1. La vista y el contacto directo, para cada rol con el perfil completo.
  for v_actor in
    select * from (values ('owner', v_owner, '+59170000001', 'sondaperfilpublico0001'),
                          ('admin', v_admin, '+59170000002', 'sondaperfilpublico0002'),
                          ('advisor', v_adv, '+59170000003', 'sondaperfilpublico0003')) a(rol, id, wa, token)
  loop
    begin
      perform pg_temp.completar(v_actor.id, v_actor.wa);
      select handle into v_handle from public.profiles where id = v_actor.id;
      v_res := v_res || jsonb_build_object('vista/' || v_actor.rol, pg_temp.vista(v_actor.id));
      v_res := v_res || jsonb_build_object('directo/' || v_actor.rol, pg_temp.directo(v_actor.token, v_handle));
      raise exception 'sonda rollback' using errcode = 'RB005';
    exception when sqlstate 'RB005' then null; end;
  end loop;

  -- 2. Cada condición de la vista, negada de a una sobre el asesor completo.
  foreach v_key in array array['is_public_profile', 'is_active', 'not_blocked', 'handle', 'whatsapp'] loop
    begin
      perform pg_temp.completar(v_adv, '+59170000003');
      execute case v_key
        when 'is_public_profile' then 'update public.profiles set is_public_profile = false where id = $1'
        when 'is_active'         then 'update public.profiles set is_active = false where id = $1'
        when 'not_blocked'       then 'update public.profiles set is_blocked = true where id = $1'
        when 'handle'            then 'update public.profiles set handle = null where id = $1'
        when 'whatsapp'          then 'update public.profiles set public_whatsapp = null where id = $1'
      end using v_adv;
      v_res := v_res || jsonb_build_object('vista/falta/' || v_key, pg_temp.vista(v_adv));
      raise exception 'sonda rollback' using errcode = 'RB005';
    exception when sqlstate 'RB005' then null; end;
  end loop;

  -- 3. Cambiar de rol con el perfil prendido no lo saca.
  begin
    perform pg_temp.completar(v_adv, '+59170000003');
    update public.profiles set role = 'admin' where id = v_adv;
    v_res := v_res || jsonb_build_object('vista/cambia-rol', pg_temp.vista(v_adv));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 4. El contacto directo no atiende a un bloqueado ni a quien no tiene WhatsApp.
  begin
    perform pg_temp.completar(v_adv, '+59170000003');
    update public.profiles set is_blocked = true where id = v_adv;
    select handle into v_handle from public.profiles where id = v_adv;
    v_res := v_res || jsonb_build_object('directo/bloqueado', pg_temp.directo('sondaperfilpublico0004', v_handle));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    perform pg_temp.completar(v_adv, null);
    select handle into v_handle from public.profiles where id = v_adv;
    v_res := v_res || jsonb_build_object('directo/sin-whatsapp', pg_temp.directo('sondaperfilpublico0005', v_handle));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 5. El portal del cliente: el asesor de un lead es un admin, y el cargo dice «Asesor».
  begin
    perform pg_temp.completar(v_admin, '+59170000002');
    insert into public.leads (full_name, primary_phone, created_by)
    values ('Sonda perfil público', '+59179999001', v_admin)
    returning id into v_lead;
    insert into public.lead_advisors (lead_id, advisor_id, access_type)
    values (v_lead, v_admin, 'owner')
    on conflict (lead_id, advisor_id) do nothing;
    v_res := v_res || jsonb_build_object(
      'portal/cargo', coalesce(web.portal_snapshot(v_lead) -> 'asesor' ->> 'cargo', 'null'),
      'portal/es-el-admin', ((web.portal_snapshot(v_lead) -> 'asesor' ->> 'handle')
                              = (select handle from public.profiles where id = v_admin))::text);
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 6. La RLS de profiles: quién cambia is_public_profile.
  begin
    v_res := v_res || jsonb_build_object('rls/asesor-se-prende', pg_temp.as_user(v_adv,
      format('update public.profiles set is_public_profile = true where id = %L returning ''ok''', v_adv)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    update public.profiles set is_public_profile = true where id = v_adv;
    v_res := v_res || jsonb_build_object('rls/asesor-se-apaga', pg_temp.as_user(v_adv,
      format('update public.profiles set is_public_profile = false where id = %L returning ''ok''', v_adv)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    v_res := v_res || jsonb_build_object('rls/asesor-edita-su-bio', pg_temp.as_user(v_adv,
      format('update public.profiles set bio = ''Sonda'' where id = %L returning ''ok''', v_adv)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    v_res := v_res || jsonb_build_object('rls/admin-se-prende', pg_temp.as_user(v_admin,
      format('update public.profiles set is_public_profile = true where id = %L returning ''ok''', v_admin)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    v_res := v_res || jsonb_build_object('rls/admin-prende-asesor', pg_temp.as_user(v_admin,
      format('update public.profiles set is_public_profile = true where id = %L returning ''ok''', v_adv)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    v_res := v_res || jsonb_build_object('rls/admin-sobre-dueno', pg_temp.as_user(v_admin,
      format('update public.profiles set is_public_profile = true where id = %L returning ''ok''', v_owner)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    v_res := v_res || jsonb_build_object('rls/dueno-se-prende', pg_temp.as_user(v_owner,
      format('update public.profiles set is_public_profile = true where id = %L returning ''ok''', v_owner)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    v_res := v_res || jsonb_build_object('rls/dueno-prende-admin', pg_temp.as_user(v_owner,
      format('update public.profiles set is_public_profile = true where id = %L returning ''ok''', v_admin)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  insert into _sonda_pp values (v_res);
end
$sonda$;

select payload::text from _sonda_pp;

rollback;
`
}

export function parsePerfilPublicoProbe(
  raw: string,
): PerfilPublicoProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda del perfil público no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return { cells: JSON.parse(line) as Record<string, string> }
}

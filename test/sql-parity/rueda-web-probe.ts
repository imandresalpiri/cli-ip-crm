/**
 * La rueda de contactos del sitio por rol y por persona (docs/DECISIONES.md, 2026-12-22; migración
 * `20261223121000_rueda_web_por_rol_y_persona.sql`). Medido por COMPORTAMIENTO, no por el texto de las funciones:
 *
 *   · la regla (`web_queue_membership()`): rol marcado, rol sin marcar, «Siempre dentro», «Siempre fuera», un rol adicional,
 *     dos roles con uno solo marcado, una persona bloqueada que conserva su excepción y un rol marcado que se borra;
 *   · el turno de `web.solicitar_asesor` como `anon` (pasos 7 y 8): quién lo recibe, o el número de respaldo;
 *   · la reasignación de un contacto vencido (`web_expire_stale_requests`) y la pegajosidad;
 *   · las dos RPC de escritura (quién escribe, PT409, sin cambio no anota) y los permisos de `web_advisor_queue` y
 *     `web_queue_roles` por actor;
 *   · que ningún perfil quede sin fila en la cola.
 *
 * Las celdas de pertenencia son `dentro|fuera:<reason>:<via_role_name o ->`; las de turno, la etiqueta de quien lo recibió
 * (`dueno`, `admin`, `admin2`, `asesor`, `asesor2`, `bloqueado`), `respaldo` o `nadie`.
 *
 * Corre como `postgres`. Cada caso en una subtransacción que se deshace; la sonda entera termina en ROLLBACK. Sólo texto fijo.
 * Necesita en el seed un dueño, dos admins y dos asesores activos y sin bloquear, y un asesor bloqueado.
 */
export interface RuedaWebProbeSnapshot {
  /** `caso/dato` → texto. */
  cells: Record<string, string>
}

export function ruedaWebProbeSql(): string {
  return `
begin;

create temp table _sonda_rw (payload jsonb) on commit drop;
create temp table _quien (id uuid primary key, etiqueta text not null, n integer not null) on commit drop;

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

-- Ídem, como anon (sin claims).
create function pg_temp.as_anon(p_sql text) returns text language plpgsql as $f$
declare v text;
begin
  execute 'set local role anon';
  begin
    execute p_sql into v;
  exception when others then
    v := 'err:' || sqlstate;
  end;
  execute 'reset role';
  return coalesce(v, 'null');
end
$f$;

-- La etiqueta de una persona de la sonda; 'nadie' si no hay id.
create function pg_temp.quien(p_id uuid) returns text language sql as $f$
  select case when p_id is null then 'nadie'
              else coalesce((select q.etiqueta from _quien q where q.id = p_id), 'otro') end
$f$;

-- La pertenencia según la regla (como postgres): 'dentro|fuera:<reason>:<rol o ->'.
create function pg_temp.m(p_id uuid) returns text language sql as $f$
  select coalesce(
    (select case when m.is_member then 'dentro' else 'fuera' end || ':' || m.reason || ':' || coalesce(m.via_role_name, '-')
       from public.web_queue_membership(p_id) m),
    'sin fila')
$f$;

-- El turno como lo pide el sitio (anon, botón general): la etiqueta de quien lo recibe, 'respaldo' o 'err:<sqlstate>'.
create function pg_temp.turno(p_token text) returns text language plpgsql as $f$
declare
  v_id   uuid;
  v_resp boolean;
  v_err  text;
begin
  execute 'set local role anon';
  begin
    select s.asesor_id, s.es_respaldo into v_id, v_resp
      from web.solicitar_asesor(p_visitor_token => p_token) s;
  exception when others then
    v_err := 'err:' || sqlstate;
  end;
  execute 'reset role';
  if v_err is not null then
    return v_err;
  end if;
  if v_resp then
    return 'respaldo';
  end if;
  return pg_temp.quien(v_id);
end
$f$;

-- WhatsApp público sólo para las personas de la sonda que se nombran (el resto, sin WhatsApp: no puede recibir).
create function pg_temp.solo_whatsapp(p_etiquetas text[]) returns void language sql as $f$
  update public.profiles p
     set public_whatsapp = (select '+5917000000' || q.n from _quien q where q.id = p.id and q.etiqueta = any(p_etiquetas))
$f$;

do $sonda$
declare
  v_owner    uuid;
  v_admin    uuid;
  v_admin2   uuid;
  v_adv      uuid;
  v_adv2     uuid;
  v_bloq     uuid;
  v_r_adv    uuid;
  v_r_admin  uuid;
  v_r_extra  uuid;
  v_req      uuid;
  v_antes    bigint;
  v_res      jsonb := '{}'::jsonb;
begin
  select id into v_owner from public.profiles
   where role = 'owner' and is_active and not is_blocked order by email limit 1;
  select id into v_admin from public.profiles
   where role = 'admin' and is_active and not is_blocked order by email limit 1;
  select id into v_admin2 from public.profiles
   where role = 'admin' and is_active and not is_blocked and id <> v_admin order by email limit 1;
  select id into v_adv from public.profiles
   where role = 'advisor' and is_active and not is_blocked order by email limit 1;
  select id into v_adv2 from public.profiles
   where role = 'advisor' and is_active and not is_blocked and id <> v_adv order by email limit 1;
  select id into v_bloq from public.profiles
   where role = 'advisor' and is_active and is_blocked order by email limit 1;
  select id into v_r_adv from public.roles where key = 'advisor';
  select id into v_r_admin from public.roles where key = 'admin';
  if v_owner is null or v_admin is null or v_admin2 is null or v_adv is null or v_adv2 is null or v_bloq is null then
    raise exception 'La sonda de la rueda web necesita en el seed un dueño, dos admins y dos asesores activos sin bloquear, y un asesor bloqueado';
  end if;

  insert into _quien values (v_owner, 'dueno', 1), (v_admin, 'admin', 2), (v_admin2, 'admin2', 3),
                            (v_adv, 'asesor', 4), (v_adv2, 'asesor2', 5), (v_bloq, 'bloqueado', 6);

  -- Los ajustes del sitio que el turno lee, fijos para que la sonda no dependa del seed.
  update public.web_settings
     set queue_enabled = true, sticky_days = 30, max_open_requests_default = 3, contact_ttl_minutes = 30
   where id = 1;

  -- 1. El seed: sólo Asesor marcado.
  v_res := v_res || jsonb_build_object(
    'seed/dueno', pg_temp.m(v_owner),
    'seed/admin', pg_temp.m(v_admin),
    'seed/asesor', pg_temp.m(v_adv),
    'seed/bloqueado', pg_temp.m(v_bloq),
    'seed/roles-marcados', (select string_agg(r.key, ',' order by r.key)
                              from public.web_queue_roles w join public.roles r on r.id = w.role_id));
  begin
    perform pg_temp.solo_whatsapp(array['asesor']);
    v_res := v_res || jsonb_build_object('seed/turno', pg_temp.turno('sondaruedaweb0001a'));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 2. Marcar Admin: entra el admin, y recibe el turno si es el único que puede.
  begin
    insert into public.web_queue_roles (role_id) values (v_r_admin);
    perform pg_temp.solo_whatsapp(array['admin']);
    v_res := v_res || jsonb_build_object(
      'marca-admin/admin', pg_temp.m(v_admin),
      'marca-admin/admin2', pg_temp.m(v_admin2),
      'marca-admin/dueno', pg_temp.m(v_owner),
      'marca-admin/turno', pg_temp.turno('sondaruedaweb0002a'));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- Sin marcar Admin, el mismo admin con WhatsApp no recibe nada.
  begin
    perform pg_temp.solo_whatsapp(array['admin']);
    v_res := v_res || jsonb_build_object('sin-marca-admin/turno', pg_temp.turno('sondaruedaweb0002b'));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 3. Desmarcar Asesor: el asesor sale.
  begin
    delete from public.web_queue_roles where role_id = v_r_adv;
    perform pg_temp.solo_whatsapp(array['asesor']);
    v_res := v_res || jsonb_build_object(
      'desmarca-asesor/asesor', pg_temp.m(v_adv),
      'desmarca-asesor/turno', pg_temp.turno('sondaruedaweb0003a'));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 4. Las excepciones mandan sobre el rol.
  begin
    update public.web_advisor_queue set is_enabled = true where advisor_id = v_owner;
    perform pg_temp.solo_whatsapp(array['dueno']);
    v_res := v_res || jsonb_build_object(
      'siempre-dentro/dueno', pg_temp.m(v_owner),
      'siempre-dentro/turno', pg_temp.turno('sondaruedaweb0004a'));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    update public.web_advisor_queue set is_enabled = false where advisor_id = v_adv;
    perform pg_temp.solo_whatsapp(array['asesor']);
    v_res := v_res || jsonb_build_object(
      'siempre-fuera/asesor', pg_temp.m(v_adv),
      'siempre-fuera/turno', pg_temp.turno('sondaruedaweb0004b'));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 5. Un rol adicional marcado lo mete (dos roles, uno solo marcado); con los dos marcados informa el base; al perderlo, sale.
  begin
    insert into public.roles (key, name, sort_order) values ('sonda_rueda', 'Vendedor sonda', 50) returning id into v_r_extra;
    insert into public.user_roles (user_id, role_id, is_primary) values (v_admin2, v_r_extra, false);
    insert into public.web_queue_roles (role_id) values (v_r_extra);
    perform pg_temp.solo_whatsapp(array['admin2']);
    v_res := v_res || jsonb_build_object(
      'rol-adicional/admin2', pg_temp.m(v_admin2),
      'rol-adicional/turno', pg_temp.turno('sondaruedaweb0005a'));
    insert into public.web_queue_roles (role_id) values (v_r_admin);
    v_res := v_res || jsonb_build_object('rol-adicional/los-dos-marcados', pg_temp.m(v_admin2));
    delete from public.web_queue_roles where role_id = v_r_admin;
    delete from public.user_roles where user_id = v_admin2 and role_id = v_r_extra;
    v_res := v_res || jsonb_build_object(
      'rol-adicional/lo-pierde', pg_temp.m(v_admin2),
      'rol-adicional/lo-pierde-turno', pg_temp.turno('sondaruedaweb0005b'));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 6. Dentro, pero sin WhatsApp o en pausa: el número de respaldo.
  begin
    perform pg_temp.solo_whatsapp(array[]::text[]);
    v_res := v_res || jsonb_build_object('no-puede/sin-whatsapp', pg_temp.turno('sondaruedaweb0006a'));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    perform pg_temp.solo_whatsapp(array['asesor']);
    update public.web_advisor_queue set is_available = false where advisor_id = v_adv;
    v_res := v_res || jsonb_build_object(
      'no-puede/en-pausa', pg_temp.turno('sondaruedaweb0006b'),
      'no-puede/en-pausa-sigue-dentro', pg_temp.m(v_adv));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 7. Bloqueado con «Siempre dentro»: sigue en la rueda (conserva su excepción) pero no recibe el turno.
  begin
    update public.web_advisor_queue set is_enabled = true where advisor_id = v_bloq;
    perform pg_temp.solo_whatsapp(array['bloqueado']);
    v_res := v_res || jsonb_build_object(
      'bloqueado/pertenencia', pg_temp.m(v_bloq),
      'bloqueado/turno', pg_temp.turno('sondaruedaweb0007a'),
      'bloqueado/vista', (select format('%s|%s|%s', s.en_rueda, s.motivo, s.puede_recibir)
                            from public.web_queue_status s where s.advisor_id = v_bloq));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 8. Un contacto vencido del asesor se reasigna al asesor2; si el asesor2 está «Siempre fuera», a nadie; si además se
  --    marca Admin y el admin puede, al admin.
  begin
    perform pg_temp.solo_whatsapp(array['asesor', 'asesor2']);
    insert into public.web_contact_requests (ref_code, visitor_token, advisor_id, status, is_direct, assigned_at, expires_at)
    values (public.web_new_ref_code(), 'sondaruedaweb0008a', v_adv, 'assigned', false,
            now() - interval '40 minutes', now() - interval '10 minutes')
    returning id into v_req;
    perform public.web_expire_stale_requests(5);
    v_res := v_res || jsonb_build_object('reasigna/a-otro', pg_temp.quien(
      (select r.advisor_id from public.web_contact_requests r where r.previous_request_id = v_req)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    perform pg_temp.solo_whatsapp(array['asesor', 'asesor2']);
    update public.web_advisor_queue set is_enabled = false where advisor_id = v_adv2;
    insert into public.web_contact_requests (ref_code, visitor_token, advisor_id, status, is_direct, assigned_at, expires_at)
    values (public.web_new_ref_code(), 'sondaruedaweb0008b', v_adv, 'assigned', false,
            now() - interval '40 minutes', now() - interval '10 minutes')
    returning id into v_req;
    perform public.web_expire_stale_requests(5);
    v_res := v_res || jsonb_build_object(
      'reasigna/otro-fuera', pg_temp.quien(
        (select r.advisor_id from public.web_contact_requests r where r.previous_request_id = v_req)),
      'reasigna/otro-fuera-vencido', (select r.status from public.web_contact_requests r where r.id = v_req));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    perform pg_temp.solo_whatsapp(array['asesor', 'asesor2', 'admin']);
    update public.web_advisor_queue set is_enabled = false where advisor_id = v_adv2;
    insert into public.web_queue_roles (role_id) values (v_r_admin);
    insert into public.web_contact_requests (ref_code, visitor_token, advisor_id, status, is_direct, assigned_at, expires_at)
    values (public.web_new_ref_code(), 'sondaruedaweb0008c', v_adv, 'assigned', false,
            now() - interval '40 minutes', now() - interval '10 minutes')
    returning id into v_req;
    perform public.web_expire_stale_requests(5);
    v_res := v_res || jsonb_build_object('reasigna/rol-marcado', pg_temp.quien(
      (select r.advisor_id from public.web_contact_requests r where r.previous_request_id = v_req)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 9. Pegajosidad: con el asesor2 recién atendido, la rotación da asesor; el visitante que ya habló con el asesor2 vuelve con
  --    él; si el asesor2 salió de la rueda, no.
  begin
    perform pg_temp.solo_whatsapp(array['asesor', 'asesor2']);
    update public.web_advisor_queue set last_assigned_at = null where advisor_id = v_adv;
    update public.web_advisor_queue set last_assigned_at = now() where advisor_id = v_adv2;
    v_res := v_res || jsonb_build_object('pegajoso/rotacion', pg_temp.turno('sondaruedaweb0009z'));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    perform pg_temp.solo_whatsapp(array['asesor', 'asesor2']);
    update public.web_advisor_queue set last_assigned_at = null where advisor_id = v_adv;
    update public.web_advisor_queue set last_assigned_at = now() where advisor_id = v_adv2;
    insert into public.web_contact_requests (ref_code, visitor_token, advisor_id, status, is_direct, assigned_at, contacted_at)
    values (public.web_new_ref_code(), 'sondaruedaweb0009a', v_adv2, 'contacted', false,
            now() - interval '2 days', now() - interval '2 days');
    v_res := v_res || jsonb_build_object('pegajoso/vuelve', pg_temp.turno('sondaruedaweb0009a'));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    perform pg_temp.solo_whatsapp(array['asesor', 'asesor2']);
    update public.web_advisor_queue set last_assigned_at = null where advisor_id = v_adv;
    update public.web_advisor_queue set last_assigned_at = now() where advisor_id = v_adv2;
    update public.web_advisor_queue set is_enabled = false where advisor_id = v_adv2;
    insert into public.web_contact_requests (ref_code, visitor_token, advisor_id, status, is_direct, assigned_at, contacted_at)
    values (public.web_new_ref_code(), 'sondaruedaweb0009b', v_adv2, 'contacted', false,
            now() - interval '2 days', now() - interval '2 days');
    v_res := v_res || jsonb_build_object('pegajoso/su-asesor-salio', pg_temp.turno('sondaruedaweb0009b'));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 10. Borrar un rol marcado se lleva la marca.
  begin
    insert into public.roles (key, name, sort_order) values ('sonda_rueda', 'Vendedor sonda', 50) returning id into v_r_extra;
    insert into public.web_queue_roles (role_id) values (v_r_extra);
    delete from public.roles where id = v_r_extra;
    v_res := v_res || jsonb_build_object('borrar-rol/marcas',
      (select count(*)::text from public.web_queue_roles where role_id = v_r_extra));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 11. Las RPC: quién escribe, el valor esperado, la bitácora. Una sentencia por celda: una lectura en la misma sentencia
  --     que la RPC no vería lo que la RPC escribió.
  begin
    v_res := v_res || jsonb_build_object('rpc/asesor-marca-rol', pg_temp.as_user(v_adv,
      format('select ''ok'' from public.set_web_queue_role(%L, true, false)', v_r_admin)));
    v_res := v_res || jsonb_build_object('rpc/asesor-cambia-persona', pg_temp.as_user(v_adv,
      format('select ''ok'' from public.set_web_queue_person(%L, true, null)', v_adv)));
    v_res := v_res || jsonb_build_object('rpc/anon-marca-rol', pg_temp.as_anon(
      format('select ''ok'' from public.set_web_queue_role(%L, true, false)', v_r_admin)));
    v_res := v_res || jsonb_build_object('rpc/sin-permiso-bitacora',
      (select count(*)::text from public.audit_logs a
        where a.action in ('web_queue_role_changed', 'web_queue_person_changed')));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    v_res := v_res || jsonb_build_object('rpc/admin-marca-rol', pg_temp.as_user(v_admin,
      format('select ''ok'' from public.set_web_queue_role(%L, true, false)', v_r_admin)));
    v_res := v_res || jsonb_build_object('rpc/admin-marca-rol-pertenencia', pg_temp.m(v_admin));
    v_res := v_res || jsonb_build_object('rpc/admin-marca-rol-bitacora',
      (select format('%s|%s|%s|%s|%s', count(*), bool_and(a.actor_id = v_admin), min(a.target_table),
                     min(a.old_data ->> 'in_queue'), min(a.new_data ->> 'in_queue'))
         from public.audit_logs a
        where a.action = 'web_queue_role_changed' and a.target_id = v_r_admin));
    -- Otro admin que leyó «apagado» y lo prende: ya está como pide, no es conflicto ni se anota.
    v_res := v_res || jsonb_build_object('rpc/admin-marca-rol-otra-vez', pg_temp.as_user(v_admin2,
      format('select ''ok'' from public.set_web_queue_role(%L, true, false)', v_r_admin)));
    -- Y si lo apaga creyendo que estaba apagado: PT409.
    v_res := v_res || jsonb_build_object('rpc/rol-esperado-viejo', pg_temp.as_user(v_admin2,
      format('select ''ok'' from public.set_web_queue_role(%L, false, false)', v_r_admin)));
    v_res := v_res || jsonb_build_object('rpc/rol-bitacora-final',
      (select count(*)::text from public.audit_logs a
        where a.action = 'web_queue_role_changed' and a.target_id = v_r_admin));
    v_res := v_res || jsonb_build_object('rpc/rol-inexistente', pg_temp.as_user(v_admin,
      format('select ''ok'' from public.set_web_queue_role(%L, true, false)', gen_random_uuid())));
    v_res := v_res || jsonb_build_object('rpc/rol-args-nulos', pg_temp.as_user(v_admin,
      format('select ''ok'' from public.set_web_queue_role(%L, null, false)', v_r_admin)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    v_res := v_res || jsonb_build_object('rpc/admin-sobre-dueno', pg_temp.as_user(v_admin,
      format('select ''ok'' from public.set_web_queue_person(%L, true, null)', v_owner)));
    v_res := v_res || jsonb_build_object('rpc/dueno-sobre-si', pg_temp.as_user(v_owner,
      format('select ''ok'' from public.set_web_queue_person(%L, true, null)', v_owner)));
    v_res := v_res || jsonb_build_object('rpc/dueno-sobre-si-pertenencia', pg_temp.m(v_owner));
    v_res := v_res || jsonb_build_object('rpc/admin-saca-asesor', pg_temp.as_user(v_admin,
      format('select ''ok'' from public.set_web_queue_person(%L, false, null)', v_adv)));
    v_res := v_res || jsonb_build_object('rpc/admin-saca-asesor-pertenencia', pg_temp.m(v_adv));
    v_res := v_res || jsonb_build_object('rpc/persona-bitacora',
      (select format('%s|%s|%s|%s|%s', count(*), bool_and(a.actor_id = v_admin), min(a.target_table),
                     coalesce(min(a.old_data ->> 'is_enabled'), 'null'), min(a.new_data ->> 'is_enabled'))
         from public.audit_logs a
        where a.action = 'web_queue_person_changed' and a.target_id = v_adv));
    v_res := v_res || jsonb_build_object('rpc/persona-sin-cambio', pg_temp.as_user(v_admin,
      format('select ''ok'' from public.set_web_queue_person(%L, false, false)', v_adv)));
    v_res := v_res || jsonb_build_object('rpc/persona-esperado-viejo', pg_temp.as_user(v_admin2,
      format('select ''ok'' from public.set_web_queue_person(%L, true, null)', v_adv)));
    v_res := v_res || jsonb_build_object('rpc/persona-bitacora-final',
      (select count(*)::text from public.audit_logs a
        where a.action = 'web_queue_person_changed' and a.target_id = v_adv));
    v_res := v_res || jsonb_build_object('rpc/admin-vuelve-a-su-rol', pg_temp.as_user(v_admin,
      format('select ''ok'' from public.set_web_queue_person(%L, null, false)', v_adv)));
    v_res := v_res || jsonb_build_object('rpc/admin-vuelve-a-su-rol-pertenencia', pg_temp.m(v_adv));
    v_res := v_res || jsonb_build_object('rpc/persona-inexistente', pg_temp.as_user(v_admin,
      format('select ''ok'' from public.set_web_queue_person(%L, true, null)', gen_random_uuid())));
    v_res := v_res || jsonb_build_object('rpc/persona-bloqueada', pg_temp.as_user(v_admin,
      format('select ''ok'' from public.set_web_queue_person(%L, false, null)', v_bloq)));
    v_res := v_res || jsonb_build_object('rpc/persona-bloqueada-pertenencia', pg_temp.m(v_bloq));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    delete from public.web_advisor_queue where advisor_id = v_admin2;
    v_res := v_res || jsonb_build_object('rpc/persona-sin-fila', pg_temp.as_user(v_admin,
      format('select ''ok'' from public.set_web_queue_person(%L, true, null)', v_admin2)));
    v_res := v_res || jsonb_build_object('rpc/persona-sin-fila-pertenencia', pg_temp.m(v_admin2));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;
  begin
    update public.profiles set is_blocked = true where id = v_admin2;
    v_res := v_res || jsonb_build_object('rpc/admin-bloqueado', pg_temp.as_user(v_admin2,
      format('select ''ok'' from public.set_web_queue_role(%L, true, false)', v_r_admin)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 12. La tabla de la cola y la de roles marcados, escritas a mano por la API.
  begin
    v_res := v_res || jsonb_build_object(
      'tabla/asesor-su-disponibilidad', pg_temp.as_user(v_adv,
        format('update public.web_advisor_queue set is_available = false where advisor_id = %L returning ''ok''', v_adv)),
      'tabla/asesor-su-is-enabled', pg_temp.as_user(v_adv,
        format('update public.web_advisor_queue set is_enabled = true where advisor_id = %L returning ''ok''', v_adv)),
      'tabla/asesor-disponibilidad-de-otro', pg_temp.as_user(v_adv,
        format('update public.web_advisor_queue set is_available = false where advisor_id = %L returning ''ok''', v_adv2)),
      'tabla/asesor-inserta', pg_temp.as_user(v_adv,
        format('insert into public.web_advisor_queue (advisor_id) values (%L) returning ''ok''', gen_random_uuid())),
      'tabla/asesor-borra', pg_temp.as_user(v_adv,
        format('delete from public.web_advisor_queue where advisor_id = %L returning ''ok''', v_adv)),
      'tabla/admin-is-enabled', pg_temp.as_user(v_admin,
        format('update public.web_advisor_queue set is_enabled = false where advisor_id = %L returning ''ok''', v_adv)),
      'tabla/admin-disponibilidad-de-otro', pg_temp.as_user(v_admin,
        format('update public.web_advisor_queue set is_available = false where advisor_id = %L returning ''ok''', v_adv)),
      'tabla/admin-marca-rol-directo', pg_temp.as_user(v_admin,
        format('insert into public.web_queue_roles (role_id) values (%L) returning ''ok''', v_r_admin)),
      'tabla/asesor-lee-roles-marcados', pg_temp.as_user(v_adv,
        'select count(*)::text from public.web_queue_roles'),
      'tabla/bloqueado-lee-roles-marcados', pg_temp.as_user(v_bloq,
        'select count(*)::text from public.web_queue_roles'),
      'tabla/anon-lee-roles-marcados', pg_temp.as_anon('select count(*)::text from public.web_queue_roles'),
      'tabla/anon-pertenencia', pg_temp.as_anon('select count(*)::text from public.web_queue_membership()'),
      'tabla/asesor-su-pertenencia', pg_temp.as_user(v_adv,
        format('select m.is_member::text from public.web_queue_membership(%L) m', v_adv)),
      'tabla/bloqueado-pertenencia', pg_temp.as_user(v_bloq,
        format('select m.is_member::text from public.web_queue_membership(%L) m', v_bloq)));
    raise exception 'sonda rollback' using errcode = 'RB005';
  exception when sqlstate 'RB005' then null; end;

  -- 13. Nadie sin fila en la cola.
  v_res := v_res || jsonb_build_object('filas/perfiles-sin-fila',
    (select count(*)::text from public.profiles p
      where not exists (select 1 from public.web_advisor_queue q where q.advisor_id = p.id)));

  insert into _sonda_rw values (v_res);
end
$sonda$;

select payload::text from _sonda_rw;

rollback;
`
}

export function parseRuedaWebProbe(raw: string): RuedaWebProbeSnapshot {
  const line = raw
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('{'))
    .at(-1)
  if (!line) {
    throw new Error(
      `La sonda de la rueda web no devolvió JSON. Salida cruda:\n${raw}`,
    )
  }
  return { cells: JSON.parse(line) as Record<string, string> }
}

-- La rueda web por rol y por persona (docs/DECISIONES.md, 2026-12-22 «La rueda web por rol y por persona»; issue #40), segunda
-- de dos. Usa los valores de auditoría de 20261223120000_log_action_rueda_web.sql, que va ANTES.
--
-- El problema. La rueda de turnos del sitio (`web.solicitar_asesor` paso 8 y la reasignación de `web_expire_stale_requests`)
-- exigía `p.role = 'advisor'` y `web_advisor_queue.is_enabled`: un dueño o un admin que atiende clientes no podía recibir
-- turnos, y nadie podía decidir desde el CRM quién entra. Además la política «asesor cambia su disponibilidad» dejaba que un
-- asesor escribiera su fila entera por la API, `is_enabled` incluido.
--
-- La regla (una sola, en `public.web_queue_membership()`):
--   1. si la persona tiene una excepción, manda la excepción: `web_advisor_queue.is_enabled` = true («Siempre dentro») o false
--      («Siempre fuera»);
--   2. si no (`is_enabled` NULL, «Según su rol»), está dentro cuando alguno de sus roles, base o adicional, está marcado en
--      `public.web_queue_roles`.
-- Se resuelve al repartir cada turno: quien recibe un rol marcado, o entra nuevo con él, queda en la rueda sin que nadie lo
-- agregue, y sale al perderlo. Para RECIBIR un turno siguen haciendo falta, además, cuenta activa y sin bloquear, WhatsApp
-- público y estar disponible (`is_available`); no hace falta perfil público.
--
-- Qué hace (un solo BEGIN … COMMIT):
--   0. Guarda quién está hoy en la rueda (`is_enabled` y rol `advisor`) en una tabla temporal.
--   1. `is_enabled` pasa a tres valores (sin NOT NULL, default NULL); los true pasan a NULL. Quien tenía false queda «Siempre
--      fuera» sin tocar su dato. Toda persona pasa a tener fila en la cola; un asesor que no la tenía nace con false (seguía
--      fuera, sigue fuera).
--   2. `public.web_queue_roles` (rol marcado = fila), sembrada sólo con el rol `advisor`. Un rol borrado se lleva su marca (FK
--      ON DELETE CASCADE; `rbac_delete_role` sólo borra roles sin nadie asignado, así que nadie cambia).
--   3. `public.web_queue_membership(uuid)`: la regla, una fila por perfil (o la de uno).
--   4. `web_advisor_queue_sync()`: crea la fila de TODA persona nueva, sin mirar su rol.
--   5. `web.solicitar_asesor` (pasos 7 y 8) y `web_expire_stale_requests` (su CTE `candidatos`): el cuerpo vigente copiado del
--      catálogo (pg_get_functiondef) con sólo el filtro de la rueda cambiado por el join a `web_queue_membership()`. Misma
--      firma, DEFINER, `search_path`, volatilidad y permisos; el orden del reparto, el cupo, los tiempos, el lock, los
--      mensajes, la auditoría y los pasos 4 (contacto directo) y 6 (reusar la solicitud abierta) no cambian.
--   6. `web_queue_status`: mismas columnas en el mismo orden, más `is_blocked`, `en_rueda`, `motivo`, `rol_rueda` y
--      `puede_recibir`; ahora lista también a los bloqueados (activos), para verlos con su excepción.
--   7. `set_web_queue_role` y `set_web_queue_person`: dueño o admin, con valor esperado (PT409) y bitácora. Un admin no cambia
--      la excepción del dueño.
--   8. `web_advisor_queue`: se borra «admin/owner gestionar» (lo demás se escribe sólo por las RPC); `authenticated` lee y
--      escribe SÓLO `is_available` de su propia fila; se cierra el MAINTAIN que `anon` traía del aplastado.
--   9. Quien la regla nueva metería y la vieja no (una fila de `user_roles` desalineada de `profiles.role`) queda «Siempre
--      fuera». Después comprueba que la rueda de antes y la de después sean la misma, en los dos sentidos. Si difieren, RAISE:
--      la migración entera se deshace y no queda nada aplicado.
--
-- Qué NO toca: el contrato `web@1` (firma y retorno de `solicitar_asesor`), `idx_web_advisor_queue_turno` (sigue sirviendo
-- igual: la tabla es el equipo), los contactos ya asignados (sacar a alguien no le quita los suyos) ni el `search_path` de las
-- dos funciones del reparto (sigue en 'public', ver docs/PENDIENTES.md).
--
-- Escala: `web_queue_membership()` es una sola sentencia de conjuntos sobre `profiles`, `user_roles`, `roles` y
-- `web_queue_roles`, todas el equipo o su catálogo de roles (decenas de filas, acotadas por diseño), con PK. El reparto la
-- evalúa una vez por sentencia en el FROM, sin una consulta por persona. No hace falta índice nuevo.
--
-- Producción: aplicarla ANTES del código, después de 20261223120000. Mientras el código viejo siga arriba, /configuracion/
-- cola-web muestra «Deshabilitado» en las filas con NULL (sólo visual) y el interruptor de /perfil sigue andando.

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ── 0. La foto de antes ────────────────────────────────────────────────────────────────────────────────────────────────────
-- Una fila por perfil: si hoy está en la rueda (la regla vieja: `is_enabled` y rol `advisor`), si es asesor y si tiene fila.
CREATE TEMP TABLE _rueda_antes ON COMMIT DROP AS
SELECT p.id AS user_id,
       (p.role = 'advisor'::public.user_role) AS era_asesor,
       (q.advisor_id IS NOT NULL) AS tenia_fila,
       coalesce(q.is_enabled AND p.role = 'advisor'::public.user_role, false) AS dentro
  FROM public.profiles p
  LEFT JOIN public.web_advisor_queue q ON q.advisor_id = p.id;

-- ── 1. `is_enabled` con tres valores, y una fila por persona ───────────────────────────────────────────────────────────────
ALTER TABLE public.web_advisor_queue ALTER COLUMN is_enabled DROP NOT NULL;
ALTER TABLE public.web_advisor_queue ALTER COLUMN is_enabled SET DEFAULT NULL;

UPDATE public.web_advisor_queue SET is_enabled = NULL WHERE is_enabled;

-- Un asesor sin fila no estaba en la rueda: nace «Siempre fuera» para seguir fuera.
INSERT INTO public.web_advisor_queue (advisor_id, is_enabled)
SELECT a.user_id, false FROM _rueda_antes a WHERE a.era_asesor AND NOT a.tenia_fila
ON CONFLICT (advisor_id) DO NOTHING;

-- Los demás, «Según su rol».
INSERT INTO public.web_advisor_queue (advisor_id)
SELECT p.id FROM public.profiles p
ON CONFLICT (advisor_id) DO NOTHING;

COMMENT ON COLUMN public.web_advisor_queue.is_enabled IS 'La excepción de la persona en la rueda de contactos del sitio. NULL = «Según su rol» (dentro si alguno de sus roles, base o adicional, está en web_queue_roles); true = «Siempre dentro»; false = «Siempre fuera». La escriben sólo el dueño o un admin, por set_web_queue_person() (con bitácora); un admin no cambia la del dueño. La regla vive en web_queue_membership(). Quien está fuera sigue recibiendo contactos DIRECTOS desde su perfil público. Ver 20261223121000.';

-- ── 2. Los roles marcados ──────────────────────────────────────────────────────────────────────────────────────────────────
-- Sin `created_by`: quién y cuándo lo marcó está en la bitácora (web_queue_role_changed), y una FK hacia profiles haría que
-- el TRUNCATE … CASCADE de las semillas se llevara las marcas.
CREATE TABLE public.web_queue_roles (
    role_id    uuid NOT NULL PRIMARY KEY REFERENCES public.roles(id) ON DELETE CASCADE,
    created_at timestamp with time zone NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.web_queue_roles IS 'Roles marcados para la rueda de contactos del sitio: una fila por rol marcado. Quien tiene uno de estos roles (base o adicional) y no tiene excepción en web_advisor_queue.is_enabled está en la rueda (web_queue_membership()). Se escribe sólo por set_web_queue_role() (dueño o admin, con bitácora). Un rol borrado se lleva su marca (ON DELETE CASCADE). Es el catálogo de roles: decenas de filas, acotada por diseño. Ver 20261223121000.';

ALTER TABLE public.web_queue_roles ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.web_queue_roles FROM PUBLIC;
REVOKE ALL ON TABLE public.web_queue_roles FROM anon;
REVOKE ALL ON TABLE public.web_queue_roles FROM authenticated;
GRANT SELECT ON TABLE public.web_queue_roles TO authenticated;
GRANT ALL ON TABLE public.web_queue_roles TO service_role;

CREATE POLICY "web_queue_roles: leer autenticado" ON public.web_queue_roles FOR SELECT TO authenticated USING (true);
CREATE POLICY "web_queue_roles: no bloqueado (leer)" ON public.web_queue_roles AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((SELECT public.caller_is_blocked())::integer <> 1);

INSERT INTO public.web_queue_roles (role_id)
SELECT r.id FROM public.roles r WHERE r.key = 'advisor';

-- ── 3. La regla ────────────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE FUNCTION public.web_queue_membership(p_user_id uuid DEFAULT NULL)
 RETURNS TABLE(user_id uuid, is_member boolean, reason text, via_role_id uuid, via_role_name text, is_available boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path = ''
AS $function$
begin
  perform public.assert_not_blocked();

  return query
  with roles_de as (
    -- Los roles base y adicionales de user_roles…
    select ur.user_id as uid, ur.role_id as rid, ur.is_primary as primario
      from public.user_roles ur
    union
    -- …y el rol de sistema de profiles.role, que cuenta aunque le faltara su fila en user_roles.
    select p.id, r.id, true
      from public.profiles p
      join public.roles r on r.key = p.role::text and r.is_system
  ),
  por_rol as (
    -- Un rol marcado por persona, para decir «dentro por su rol X»: primero el base, después el de mayor sort_order.
    select distinct on (rd.uid) rd.uid, r.id as rid, r.name as rname
      from roles_de rd
      join public.web_queue_roles w on w.role_id = rd.rid
      join public.roles r on r.id = rd.rid
     order by rd.uid, rd.primario desc, r.sort_order desc, r.name, r.id
  )
  select p.id,
         coalesce(q.is_enabled, pr.uid is not null),
         case when q.is_enabled then 'manual_in'
              when not q.is_enabled then 'manual_out'
              when pr.uid is not null then 'role'
              else 'no_role' end,
         pr.rid,
         pr.rname,
         coalesce(q.is_available, true)
    from public.profiles p
    left join public.web_advisor_queue q on q.advisor_id = p.id
    left join por_rol pr on pr.uid = p.id
   where p_user_id is null or p.id = p_user_id;
end;
$function$;

COMMENT ON FUNCTION public.web_queue_membership(uuid) IS 'La regla de la rueda de contactos del sitio, en un solo lugar. Una fila por perfil (o sólo la de p_user_id): is_member = la excepción de web_advisor_queue.is_enabled si la hay (reason manual_in / manual_out); si no, alguno de sus roles (user_roles, más el rol de sistema de profiles.role) está en web_queue_roles (reason role, con el rol en via_role_*: primero el base, después el de mayor sort_order, y por nombre) o no (no_role). No mira cuenta activa, bloqueo, WhatsApp ni is_available: eso lo piden el reparto y puede_recibir de web_queue_status. La usan web.solicitar_asesor (pasos 7 y 8), web_expire_stale_requests, web_queue_status y /perfil. Una sentencia de conjuntos sobre el equipo y su catálogo de roles (decenas de filas, acotadas por diseño). Ver 20261223121000.';

REVOKE ALL ON FUNCTION public.web_queue_membership(p_user_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.web_queue_membership(p_user_id uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.web_queue_membership(p_user_id uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.web_queue_membership(p_user_id uuid) TO service_role;

-- ── 4. La fila de cada persona nueva ───────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.web_advisor_queue_sync()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
begin
  -- Toda persona tiene fila, sea cual sea su rol: is_enabled nace NULL («Según su rol»), así que quien entra con un rol
  -- marcado ya está en la rueda sin que nadie lo agregue.
  insert into public.web_advisor_queue (advisor_id)
  values (new.id)
  on conflict (advisor_id) do nothing;
  return new;
end;
$function$;

REVOKE ALL ON FUNCTION public.web_advisor_queue_sync() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.web_advisor_queue_sync() FROM anon;

-- ── 5. El reparto ──────────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION web.solicitar_asesor(p_visitor_token text, p_source text DEFAULT 'boton_general'::text, p_source_path text DEFAULT NULL::text, p_origen text DEFAULT NULL::text, p_vehiculo_id uuid DEFAULT NULL::uuid, p_asesor_handle text DEFAULT NULL::text, p_utm jsonb DEFAULT '{}'::jsonb)
 RETURNS TABLE(ref text, asesor_id uuid, asesor_handle text, asesor_nombre text, avatar text, cargo text, whatsapp text, mensaje text, expira_en timestamp with time zone, es_directo boolean, es_respaldo boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_settings   public.web_settings%rowtype;
  v_now        timestamptz := now();
  v_advisor    uuid;
  v_direct     boolean := false;
  v_ref        text;
  v_req_id     uuid;
  v_expires    timestamptz;
  v_recent     integer;
  v_v_id       uuid;
  v_c_id       uuid;
  v_o_id       uuid;
  v_label      text;
  v_source     text;
  v_msg        text;
  v_saludo     text;
  v_open       public.web_contact_requests%rowtype;
begin
  -- 1. El token de visitante es identidad: si viene deforme, no se sigue.
  if p_visitor_token is null or p_visitor_token !~ '^[A-Za-z0-9_-]{16,64}$' then
    raise exception 'Token de visitante inválido.' using errcode = '22023';
  end if;

  v_source := case when p_source in ('boton_general','ficha_vehiculo','perfil_asesor','listado','guia','portal_cliente')
                   then p_source else 'boton_general' end;

  select * into v_settings from public.web_settings where id = 1;

  -- 2. Barrido en caliente: que el mecanismo no dependa de pg_cron.
  perform public.web_expire_stale_requests(20);

  -- 3. Resolver el vehículo que estaba mirando (para el texto del mensaje).
  --    Sólo si la vitrina lo muestra: se resuelve contra web.vehiculos, la
  --    misma vista que lee el sitio, así que un vehículo en la papelera, no
  --    publicado o con la vitrina de su origen apagada no etiqueta el
  --    contacto (docs/papelera-vehiculos.md §1.1). La etiqueta sale de la
  --    tabla base, con la misma expresión de siempre.
  if p_vehiculo_id is not null
     and exists (select 1 from web.vehiculos wv
                  where wv.origen = p_origen and wv.id = p_vehiculo_id) then
    if p_origen = 'usa' then
      select v.id, v.name into v_v_id, v_label from public.vehicles v where v.id = p_vehiculo_id;
    elsif p_origen = 'china' then
      select c.id, coalesce(c.model, c.description) into v_c_id, v_label from public.catalog_vehicles c where c.id = p_vehiculo_id;
    elsif p_origen = 'oficina' then
      select o.id, o.title into v_o_id, v_label from public.office_vehicles o where o.id = p_vehiculo_id;
    end if;
  end if;

  -- 4. ¿Es contacto directo desde el perfil de un asesor? Entonces no hay
  --    sorteo: el visitante ya eligió.
  if p_asesor_handle is not null then
    select p.id into v_advisor
      from public.profiles p
     where p.handle = lower(p_asesor_handle)
       and p.is_public_profile and p.is_active and not p.is_blocked
       and p.public_whatsapp is not null;
    v_direct := v_advisor is not null;
  end if;

  -- 5. Freno de abuso. No bloquea al visitante: le da el número de respaldo
  --    sin consumir un turno ni ensuciar la métrica del canal.
  if not v_direct then
    select count(*) into v_recent
      from public.web_contact_requests r
     where r.visitor_token = p_visitor_token
       and r.assigned_at > v_now - interval '1 hour';

    if v_recent >= 12 then
      return query select
        null::text, null::uuid, null::text, null::text, null::text, null::text,
        v_settings.whatsapp_fallback,
        'Hola, escribo desde la web de ' || v_settings.site_name || '.',
        null::timestamptz, false, true;
      return;
    end if;
  end if;

  -- 6. Reusar la solicitud que ya está abierta.
  --    Un visitante que toca el botón dos veces (porque se le cerró WhatsApp,
  --    porque volvió atrás, porque sí) NO debe generar dos solicitudes: le
  --    comería el cupo al asesor con un cliente que es uno solo. Se le
  --    devuelve la misma, con el reloj puesto en cero — que vuelva a tocar es
  --    señal de que sigue interesado, no de que el asesor se durmió.
  select r.* into v_open
    from public.web_contact_requests r
    join public.profiles p on p.id = r.advisor_id
   where r.visitor_token = p_visitor_token
     and r.status = 'assigned'
     and p.is_active and not p.is_blocked and p.public_whatsapp is not null
     and (not v_direct or p.handle = lower(p_asesor_handle))
   order by r.assigned_at desc
   limit 1;

  if found then
    if not v_open.is_direct then
      update public.web_contact_requests
         set expires_at = v_now + make_interval(mins => v_settings.contact_ttl_minutes)
       where id = v_open.id;
    end if;

    return query
      select v_open.ref_code, p.id, p.handle, p.full_name, p.avatar_url, 'Asesor'::text,
             p.public_whatsapp,
             case when v_label is not null
                  then 'Hola ' || split_part(p.full_name, ' ', 1) || ', vi el ' || v_label || ' en la web de ' || v_settings.site_name || ' y quiero más información. (Ref: ' || v_open.ref_code || ')'
                  else 'Hola ' || split_part(p.full_name, ' ', 1) || ', escribo desde la web de ' || v_settings.site_name || '. Quiero información para importar un vehículo. (Ref: ' || v_open.ref_code || ')'
             end,
             case when v_open.is_direct then null::timestamptz
                  else v_now + make_interval(mins => v_settings.contact_ttl_minutes) end,
             v_open.is_direct, false
        from public.profiles p
       where p.id = v_open.advisor_id;
    return;
  end if;

  -- 7. Pegajosidad: quien vuelve DESPUÉS de que su conversación se cerró cae
  --    con el mismo asesor. Es lo que evita que un cliente termine hablando
  --    con tres personas distintas de la misma empresa.
  if not v_direct and v_settings.sticky_days > 0 then
    select r.advisor_id into v_advisor
      from public.web_contact_requests r
      join public.profiles p on p.id = r.advisor_id
      join public.web_advisor_queue q on q.advisor_id = r.advisor_id
      join public.web_queue_membership() m on m.user_id = q.advisor_id and m.is_member
     where r.visitor_token = p_visitor_token
       and r.status in ('assigned','contacted')
       and r.assigned_at > v_now - make_interval(days => v_settings.sticky_days)
       and p.is_active and not p.is_blocked and p.public_whatsapp is not null
     order by r.assigned_at desc
     limit 1;
  end if;

  -- 8. El turno propiamente dicho.
  --    Se serializa con un lock de transacción en vez de FOR UPDATE SKIP
  --    LOCKED: asignar es una operación rarísima (un clic humano) y barata,
  --    así que pagar serialización total compra una rotación demostrablemente
  --    correcta en vez de una aproximada.
  if v_advisor is null and not v_direct and v_settings.queue_enabled then
    perform pg_advisory_xact_lock(hashtext('web_advisor_queue'));

    select c.advisor_id into v_advisor
      from (
        select q.advisor_id,
               (select count(*) from public.web_contact_requests r2
                 where r2.advisor_id = q.advisor_id and r2.status = 'assigned' and not r2.is_direct) as abiertas,
               coalesce(q.max_open_requests, v_settings.max_open_requests_default) as cupo,
               q.last_assigned_at,
               q.sort_order
          from public.web_advisor_queue q
          join public.profiles p on p.id = q.advisor_id
          join public.web_queue_membership() m on m.user_id = q.advisor_id and m.is_member
         where q.is_available
           and p.is_active and not p.is_blocked
           and p.public_whatsapp is not null
      ) c
     order by
       -- (a) primero los que todavía tienen cupo. Este criterio es el que
       --     traduce «que atienda al que ya tiene antes de recibir otro»:
       --     el que está lleno sale de la rueda hasta que confirme.
       (c.abiertas >= c.cupo),
       -- (b) entre los que tienen cupo, el menos cargado.
       c.abiertas,
       -- (c) y recién ahí el turno circular puro.
       c.last_assigned_at asc nulls first,
       c.sort_order, c.advisor_id
     limit 1;
    -- Ojo: si TODOS están en el tope, (a) empata en true para todos y gana
    -- el menos cargado igual. Es deliberado: preferimos un asesor saturado a
    -- un visitante sin nadie a quien escribir.
  end if;

  v_saludo := coalesce(
    (select split_part(p.full_name, ' ', 1) from public.profiles p where p.id = v_advisor),
    ''
  );

  v_msg := case
    when v_label is not null
      then 'Hola ' || v_saludo || ', vi el ' || v_label || ' en la web de ' || v_settings.site_name || ' y quiero más información.'
    else 'Hola ' || v_saludo || ', escribo desde la web de ' || v_settings.site_name || '. Quiero información para importar un vehículo.'
  end;
  v_msg := regexp_replace(v_msg, '^Hola , ', 'Hola, ');

  -- 9. Nadie disponible: se muestra el número de respaldo, pero la fila se
  --    escribe igual con status 'unassigned'. Cada una de esas filas es un
  --    cliente que casi se pierde, y sin registrarlas nadie se enteraría.
  if v_advisor is null then
    v_ref := public.web_new_ref_code();

    insert into public.web_contact_requests
      ("ref_code","visitor_token","advisor_id","status","is_direct","source","source_path",
       "vehicle_id","catalog_vehicle_id","office_vehicle_id","utm")
    values (v_ref, p_visitor_token, null, 'unassigned', false, v_source, p_source_path,
            v_v_id, v_c_id, v_o_id, coalesce(p_utm, '{}'::jsonb));

    return query select
      v_ref, null::uuid, null::text, null::text, null::text, null::text,
      v_settings.whatsapp_fallback,
      v_msg || ' (Ref: ' || v_ref || ')',
      null::timestamptz, false, true;
    return;
  end if;

  -- 10. Asignación normal.
  v_ref := public.web_new_ref_code();
  v_expires := case when v_direct then null
                    else v_now + make_interval(mins => v_settings.contact_ttl_minutes) end;

  insert into public.web_contact_requests
    ("ref_code","visitor_token","advisor_id","status","is_direct","source","source_path",
     "vehicle_id","catalog_vehicle_id","office_vehicle_id","utm","expires_at")
  values (v_ref, p_visitor_token, v_advisor, 'assigned', v_direct, v_source, p_source_path,
          v_v_id, v_c_id, v_o_id, coalesce(p_utm, '{}'::jsonb), v_expires)
  returning id into v_req_id;

  -- El puntero de rotación se mueve ACÁ, no al confirmar: es lo que garantiza
  -- que dos visitantes simultáneos no caigan en la misma persona. Un contacto
  -- directo no lo toca — el asesor que trae su propio tráfico no paga turno.
  if not v_direct then
    update public.web_advisor_queue
       set last_assigned_at = v_now, assigned_total = assigned_total + 1
     where advisor_id = v_advisor;
  end if;

  insert into public.notifications ("recipient_id","type","title","body","ref_table","ref_id")
  values (v_advisor, 'web_contact_assigned',
          case when v_direct then 'Contacto directo desde tu perfil · ' || v_ref
               else 'Te tocó un contacto web · ' || v_ref end,
          coalesce('Sobre: ' || v_label || '. ', '') ||
          case when v_direct then 'Entró por tu página de asesor.'
               else 'Tenés ' || v_settings.contact_ttl_minutes || ' minutos para confirmar que lo contactaste.' end,
          'web_contact_requests', v_req_id);

  insert into public.audit_logs ("action","target_table","target_id","new_data")
  values ('web_contact_assigned', 'web_contact_requests', v_req_id,
          jsonb_build_object('ref_code', v_ref, 'advisor_id', v_advisor,
                             'is_direct', v_direct, 'source', v_source));

  return query
    select v_ref, p.id, p.handle, p.full_name, p.avatar_url, 'Asesor'::text,
           p.public_whatsapp, v_msg || ' (Ref: ' || v_ref || ')',
           v_expires, v_direct, false
      from public.profiles p
     where p.id = v_advisor;
end;
$function$;

-- Los permisos de 20261007120000_esquema.sql, tal cual (CREATE OR REPLACE ya los conserva; el contrato los pide explícitos).
REVOKE ALL ON FUNCTION web.solicitar_asesor(p_visitor_token text, p_source text, p_source_path text, p_origen text, p_vehiculo_id uuid, p_asesor_handle text, p_utm jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION web.solicitar_asesor(p_visitor_token text, p_source text, p_source_path text, p_origen text, p_vehiculo_id uuid, p_asesor_handle text, p_utm jsonb) FROM anon, authenticated, service_role;
GRANT ALL ON FUNCTION web.solicitar_asesor(p_visitor_token text, p_source text, p_source_path text, p_origen text, p_vehiculo_id uuid, p_asesor_handle text, p_utm jsonb) TO anon;
GRANT ALL ON FUNCTION web.solicitar_asesor(p_visitor_token text, p_source text, p_source_path text, p_origen text, p_vehiculo_id uuid, p_asesor_handle text, p_utm jsonb) TO authenticated;
GRANT ALL ON FUNCTION web.solicitar_asesor(p_visitor_token text, p_source text, p_source_path text, p_origen text, p_vehiculo_id uuid, p_asesor_handle text, p_utm jsonb) TO service_role;

CREATE OR REPLACE FUNCTION public.web_expire_stale_requests(p_limit integer DEFAULT 25)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_settings public.web_settings%rowtype;
  v_r        public.web_contact_requests%rowtype;
  v_next     uuid;
  v_ref      text;
  v_new_id   uuid;
  v_n        integer := 0;
begin
  PERFORM public.assert_not_blocked();
  select * into v_settings from public.web_settings where id = 1;

  for v_r in
    select * from public.web_contact_requests
     where status = 'assigned'
       and not is_direct
       and expires_at is not null
       and expires_at < now()
     order by expires_at
     limit greatest(p_limit, 1)
  loop
    update public.web_contact_requests
       set status = 'expired'
     where id = v_r.id;

    update public.web_advisor_queue
       set expired_total = expired_total + 1
     where advisor_id = v_r.advisor_id;

    insert into public.audit_logs ("action", "target_table", "target_id", "new_data")
    values ('web_contact_expired', 'web_contact_requests', v_r.id,
            jsonb_build_object('ref_code', v_r.ref_code, 'advisor_id', v_r.advisor_id, 'attempt', v_r.attempt));

    -- Al asesor que la dejó vencer se le avisa. No es un reto: es la única
    -- forma de que se entere de que perdió un cliente y ajuste su ritmo.
    if v_r.advisor_id is not null then
      insert into public.notifications ("recipient_id", "type", "title", "body", "ref_table", "ref_id")
      values (v_r.advisor_id, 'web_contact_lost',
              'Contacto web vencido · ' || v_r.ref_code,
              'Pasó el tiempo sin confirmar el contacto y la solicitud se reasignó a otro asesor.',
              'web_contact_requests', v_r.id);
    end if;

    -- Reasignar al siguiente que tenga cupo, salteando a todos los que ya
    -- pasaron por esta misma cadena (si no, rebota al mismo).
    if v_r.attempt < 3 then
      perform pg_advisory_xact_lock(hashtext('web_advisor_queue'));

      with recursive cadena as (
        select v_r.id as id, v_r.previous_request_id as prev, v_r.advisor_id as advisor_id
        union all
        select r.id, r.previous_request_id, r.advisor_id
          from public.web_contact_requests r
          join cadena c on r.id = c.prev
      ),
      candidatos as (
        select q.advisor_id,
               (select count(*) from public.web_contact_requests r2
                 where r2.advisor_id = q.advisor_id and r2.status = 'assigned' and not r2.is_direct) as abiertas,
               coalesce(q.max_open_requests, v_settings.max_open_requests_default) as cupo,
               q.last_assigned_at,
               q.sort_order
          from public.web_advisor_queue q
          join public.profiles p on p.id = q.advisor_id
          join public.web_queue_membership() m on m.user_id = q.advisor_id and m.is_member
         where q.is_available
           and p.is_active and not p.is_blocked
           and p.public_whatsapp is not null
           and q.advisor_id not in (select c.advisor_id from cadena c where c.advisor_id is not null)
      )
      select c.advisor_id into v_next
        from candidatos c
       order by (c.abiertas >= c.cupo), c.abiertas, c.last_assigned_at asc nulls first, c.sort_order, c.advisor_id
       limit 1;

      if v_next is not null then
        v_ref := public.web_new_ref_code();

        insert into public.web_contact_requests
          ("ref_code", "visitor_token", "advisor_id", "status", "is_direct",
           "source", "source_path", "vehicle_id", "catalog_vehicle_id", "office_vehicle_id",
           "utm", "attempt", "previous_request_id", "expires_at")
        values (v_ref, v_r.visitor_token, v_next, 'assigned', false,
                v_r.source, v_r.source_path, v_r.vehicle_id, v_r.catalog_vehicle_id, v_r.office_vehicle_id,
                v_r.utm, v_r.attempt + 1, v_r.id,
                now() + make_interval(mins => v_settings.contact_ttl_minutes))
        returning id into v_new_id;

        update public.web_advisor_queue
           set last_assigned_at = now(), assigned_total = assigned_total + 1
         where advisor_id = v_next;

        insert into public.notifications ("recipient_id", "type", "title", "body", "ref_table", "ref_id")
        values (v_next, 'web_contact_assigned',
                'Contacto web reasignado · ' || v_ref,
                'Un visitante quedó sin atender y te tocó a vos. Tenés ' || v_settings.contact_ttl_minutes || ' minutos para confirmar.',
                'web_contact_requests', v_new_id);
      end if;
    end if;

    v_n := v_n + 1;
  end loop;

  return v_n;
end;
$function$;

REVOKE ALL ON FUNCTION public.web_expire_stale_requests(p_limit integer) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.web_expire_stale_requests(p_limit integer) FROM anon;

-- ── 6. El tablero ──────────────────────────────────────────────────────────────────────────────────────────────────────────
-- Las columnas de siempre, en el mismo orden, y cinco nuevas al final. El WHERE deja de esconder a los bloqueados: se ven
-- «fuera» y con su excepción.
CREATE OR REPLACE VIEW public.web_queue_status WITH (security_invoker = true) AS
 SELECT q.advisor_id,
    p.full_name,
    p.avatar_url,
    q.is_enabled,
    q.is_available,
    (p.public_whatsapp IS NOT NULL) AS tiene_whatsapp_publico,
    p.is_public_profile,
    q.last_assigned_at,
    q.assigned_total,
    q.contacted_total,
    q.expired_total,
    ( SELECT count(*) AS count
           FROM public.web_contact_requests r
          WHERE ((r.advisor_id = q.advisor_id) AND (r.status = 'assigned'::text) AND (NOT r.is_direct))) AS abiertas,
    COALESCE(q.max_open_requests, ( SELECT ws.max_open_requests_default
           FROM public.web_settings ws
          WHERE (ws.id = 1))) AS cupo,
        CASE
            WHEN (q.assigned_total = 0) THEN NULL::numeric
            ELSE round(((100.0 * (q.contacted_total)::numeric) / (q.assigned_total)::numeric), 1)
        END AS tasa_contacto_pct,
    p.is_blocked,
    m.is_member AS en_rueda,
    m.reason AS motivo,
    m.via_role_name AS rol_rueda,
    (m.is_member AND (NOT p.is_blocked) AND (p.public_whatsapp IS NOT NULL) AND q.is_available) AS puede_recibir
   FROM ((public.web_advisor_queue q
     JOIN public.profiles p ON ((p.id = q.advisor_id)))
     JOIN public.web_queue_membership() m ON ((m.user_id = q.advisor_id)))
  WHERE p.is_active;

COMMENT ON VIEW public.web_queue_status IS 'Tablero de la cola para /configuracion/cola-web: una fila por persona activa (bloqueadas incluidas). en_rueda / motivo / rol_rueda salen de web_queue_membership(); puede_recibir = en la rueda, sin bloquear, con WhatsApp público y disponible (lo que pide el reparto, sin contar el cupo). tasa_contacto_pct es de por vida: la pantalla mide la tasa desde CONTACT_RATE_MEASURABLE_SINCE. Ver 20261223121000.';

REVOKE ALL ON TABLE public.web_queue_status FROM anon;

-- ── 7. Quién escribe: dueño o admin, por RPC ───────────────────────────────────────────────────────────────────────────────
CREATE FUNCTION public.set_web_queue_role(p_role_id uuid, p_in_queue boolean, p_expected_in_queue boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
declare
  v_role    public.roles%rowtype;
  v_current boolean;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  if public.get_my_role() not in ('admin'::public.user_role, 'owner'::public.user_role) then
    raise exception 'Sólo el dueño o un admin deciden quién está en la rueda de contactos web.' using errcode = '42501';
  end if;

  if p_role_id is null or p_in_queue is null then
    raise exception 'Falta el rol o si entra en la rueda.' using errcode = '22023';
  end if;

  -- Dos pestañas sobre el mismo rol se ordenan acá: la segunda ve lo que dejó la primera.
  perform pg_advisory_xact_lock(hashtext('web_queue_roles'));

  select * into v_role from public.roles r where r.id = p_role_id;
  if not found then
    raise exception 'Ese rol ya no existe (lo borraron). Recargá la pantalla.' using errcode = '23503';
  end if;

  v_current := exists (select 1 from public.web_queue_roles w where w.role_id = p_role_id);

  -- Ya está como se pide: nada que escribir ni que anotar.
  if v_current = p_in_queue then
    return;
  end if;

  if v_current is distinct from p_expected_in_queue then
    raise exception 'La rueda cambió en otra pestaña o por otra persona mientras la editabas. Recargá la pantalla para ver cómo quedó.'
      using errcode = 'PT409';
  end if;

  if p_in_queue then
    insert into public.web_queue_roles (role_id) values (p_role_id);
  else
    delete from public.web_queue_roles w where w.role_id = p_role_id;
  end if;

  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
  values ('web_queue_role_changed', auth.uid(), 'roles', p_role_id,
          jsonb_build_object('name', v_role.name, 'key', v_role.key, 'in_queue', v_current),
          jsonb_build_object('name', v_role.name, 'key', v_role.key, 'in_queue', p_in_queue));
end;
$function$;

COMMENT ON FUNCTION public.set_web_queue_role(uuid, boolean, boolean) IS 'Marca o desmarca un rol para la rueda de contactos del sitio (web_queue_roles). Dueño o admin (42501 si no). p_expected_in_queue es lo que leyó la pantalla: si ya cambió, PT409; si ya está como se pide, no escribe ni anota. Rol inexistente: 23503. Deja web_queue_role_changed en la bitácora. Ver 20261223121000.';

REVOKE ALL ON FUNCTION public.set_web_queue_role(p_role_id uuid, p_in_queue boolean, p_expected_in_queue boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_web_queue_role(p_role_id uuid, p_in_queue boolean, p_expected_in_queue boolean) FROM anon;
GRANT EXECUTE ON FUNCTION public.set_web_queue_role(p_role_id uuid, p_in_queue boolean, p_expected_in_queue boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_web_queue_role(p_role_id uuid, p_in_queue boolean, p_expected_in_queue boolean) TO service_role;

CREATE FUNCTION public.set_web_queue_person(p_user_id uuid, p_is_enabled boolean, p_expected_is_enabled boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = ''
AS $function$
declare
  v_my_role public.user_role;
  v_target  public.profiles%rowtype;
  v_current boolean;
begin
  perform public.assert_authenticated();
  perform public.assert_not_blocked();

  v_my_role := public.get_my_role();
  if v_my_role not in ('admin'::public.user_role, 'owner'::public.user_role) then
    raise exception 'Sólo el dueño o un admin deciden quién está en la rueda de contactos web.' using errcode = '42501';
  end if;

  if p_user_id is null then
    raise exception 'Falta la persona.' using errcode = '22023';
  end if;

  select * into v_target from public.profiles p where p.id = p_user_id;
  if not found then
    raise exception 'Esa persona ya no está en el equipo. Recargá la pantalla.' using errcode = '23503';
  end if;

  -- El espejo de «profiles: admin editar»: un admin no toca al dueño.
  if v_my_role = 'admin'::public.user_role and v_target.role = 'owner'::public.user_role then
    raise exception 'Sólo el dueño cambia su lugar en la rueda.' using errcode = '42501';
  end if;

  insert into public.web_advisor_queue (advisor_id) values (p_user_id)
  on conflict (advisor_id) do nothing;

  select q.is_enabled into v_current
    from public.web_advisor_queue q
   where q.advisor_id = p_user_id
     for update;

  -- Ya está como se pide: nada que escribir ni que anotar.
  if v_current is not distinct from p_is_enabled then
    return;
  end if;

  if v_current is distinct from p_expected_is_enabled then
    raise exception 'La rueda cambió en otra pestaña o por otra persona mientras la editabas. Recargá la pantalla para ver cómo quedó.'
      using errcode = 'PT409';
  end if;

  update public.web_advisor_queue q set is_enabled = p_is_enabled where q.advisor_id = p_user_id;

  insert into public.audit_logs (action, actor_id, target_table, target_id, old_data, new_data)
  values ('web_queue_person_changed', auth.uid(), 'profiles', p_user_id,
          jsonb_build_object('full_name', v_target.full_name, 'is_enabled', v_current),
          jsonb_build_object('full_name', v_target.full_name, 'is_enabled', p_is_enabled));
end;
$function$;

COMMENT ON FUNCTION public.set_web_queue_person(uuid, boolean, boolean) IS 'Cambia la excepción de una persona en la rueda de contactos del sitio (web_advisor_queue.is_enabled: NULL «Según su rol», true «Siempre dentro», false «Siempre fuera»). Dueño o admin (42501 si no); un admin no cambia la del dueño (42501). p_expected_is_enabled es lo que leyó la pantalla: si ya cambió, PT409; si ya está como se pide, no escribe ni anota. Persona inexistente: 23503. Vale también para una persona bloqueada (no recibe turnos, pero conserva la excepción). Deja web_queue_person_changed en la bitácora. Ver 20261223121000.';

REVOKE ALL ON FUNCTION public.set_web_queue_person(p_user_id uuid, p_is_enabled boolean, p_expected_is_enabled boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_web_queue_person(p_user_id uuid, p_is_enabled boolean, p_expected_is_enabled boolean) FROM anon;
GRANT EXECUTE ON FUNCTION public.set_web_queue_person(p_user_id uuid, p_is_enabled boolean, p_expected_is_enabled boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_web_queue_person(p_user_id uuid, p_is_enabled boolean, p_expected_is_enabled boolean) TO service_role;

-- ── 8. La tabla de la cola: cada uno, sólo su disponibilidad ───────────────────────────────────────────────────────────────
DROP POLICY "web_advisor_queue: admin/owner gestionar" ON public.web_advisor_queue;

REVOKE ALL ON TABLE public.web_advisor_queue FROM anon;
REVOKE ALL ON TABLE public.web_advisor_queue FROM authenticated;
GRANT SELECT ON TABLE public.web_advisor_queue TO authenticated;
GRANT UPDATE (is_available) ON TABLE public.web_advisor_queue TO authenticated;

COMMENT ON POLICY "web_advisor_queue: asesor cambia su disponibilidad" ON public.web_advisor_queue IS 'Cada persona cambia su propia fila, y por el GRANT de columna sólo is_available (la tarjeta de /perfil y el aviso «estás en pausa»). is_enabled, el cupo y los contadores no se escriben por la API: la excepción es de set_web_queue_person() y lo demás de las funciones del reparto. Ver 20261223121000.';

COMMENT ON TABLE public.web_advisor_queue IS 'Una fila por persona del equipo: su excepción en la rueda de turnos del sitio (is_enabled), su disponibilidad (is_available), cupo, puntero y contadores. Quién está en la rueda lo dice web_queue_membership(). Tabla aparte de profiles a propósito: profiles es la tabla caliente del CRM y esta se escribe en cada clic de un anónimo. La fila la crea el trigger de perfil (web_advisor_queue_sync) para toda persona. Ver 20261223121000.';

COMMENT ON COLUMN public.web_advisor_queue.is_available IS 'Lo decide la propia persona (el interruptor de /perfil, que ve quien está en la rueda): para irse a almorzar sin que nadie más tenga que tocar nada. Es lo único de la fila que authenticated puede escribir (GRANT de columna).';

-- ── 9. Al aplicar no cambia nadie ──────────────────────────────────────────────────────────────────────────────────────────
-- La regla vieja pedía `profiles.role = 'advisor'`; la nueva lee también `user_roles`. Al aplicar sólo Asesor está marcado y el
-- trigger de `user_roles` no deja a Asesor como rol adicional, así que nadie debería entrar por eso. Si aun así una fila de
-- `user_roles` quedó desalineada de `profiles.role` (cargada antes del trigger, o con él apagado), esa persona queda «Siempre
-- fuera»: sigue fuera, y el dueño o un admin la suma desde cola-web si corresponde. La comprobación de abajo vigila el resto.
UPDATE public.web_advisor_queue q
   SET is_enabled = false
  FROM public.web_queue_membership() m, _rueda_antes a
 WHERE m.user_id = q.advisor_id
   AND a.user_id = q.advisor_id
   AND m.is_member
   AND NOT a.dentro;

DO $comprobacion$
declare
  v_entran text;
  v_salen  text;
begin
  select string_agg(m.user_id::text, ', ' order by m.user_id) into v_entran
    from public.web_queue_membership() m
   where m.is_member
     and not exists (select 1 from _rueda_antes a where a.user_id = m.user_id and a.dentro);

  select string_agg(a.user_id::text, ', ' order by a.user_id) into v_salen
    from _rueda_antes a
   where a.dentro
     and not exists (select 1 from public.web_queue_membership() m where m.user_id = a.user_id and m.is_member);

  if v_entran is not null or v_salen is not null then
    raise exception 'La rueda web cambiaría al aplicar 20261223121000 y no se aplicó nada. Entrarían: %. Saldrían: %.',
      coalesce(v_entran, 'nadie'), coalesce(v_salen, 'nadie');
  end if;
end
$comprobacion$;

COMMIT;

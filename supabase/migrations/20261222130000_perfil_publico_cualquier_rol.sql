-- Cualquier rol puede aparecer como asesor en la web, y nadie se publica solo (docs/DECISIONES.md, 2026-12-22 «Firmar una guía y
-- aparecer como asesor: un solo permiso, para cualquier rol»; issue #39).
--
-- El problema. Para salir en la página de asesores del sitio había que tener el rol `advisor`: un dueño o un admin que atiende
-- clientes no podía aparecer aunque prendiera su perfil público. Y la política «profiles: editar propio» fijaba `role`,
-- `is_blocked` e `is_active`, pero no `is_public_profile`: cualquier usuario podía prenderse solo el perfil público llamando a la
-- API, sin pasar por /configuracion/equipo.
--
-- Qué hace (un solo BEGIN … COMMIT):
--   1. `CREATE OR REPLACE VIEW web.asesores`: el WHERE deja de pedir `role = 'advisor'` y pasa a pedir `public_whatsapp IS NOT
--      NULL` (para aparecer hacen falta, para cualquier rol, el interruptor, la cuenta activa y sin bloquear, usuario y WhatsApp).
--      `cargo` sale con el texto fijo 'Asesor'::text, en la misma posición y con el mismo tipo: web@1 no cambia.
--   2. `web.solicitar_asesor`: el cuerpo de 20261007120000_esquema.sql copiado del catálogo (pg_get_functiondef) con tres líneas
--      cambiadas: el contacto directo (paso 4, `p_asesor_handle`) deja de pedir `role = 'advisor'`, y los dos `return query` que
--      devuelven un asesor dan 'Asesor'::text como cargo. Misma firma, DEFINER, `search_path` y volatilidad.
--   3. `web.portal_snapshot`: el mismo copiado, con `'cargo', 'Asesor'::text` en el bloque `asesor`.
--   4. «profiles: editar propio»: el WITH CHECK de hoy más `is_public_profile` fijado a su valor actual, salvo para dueño y admin
--      (`get_my_role()`, DEFINER: no agrega recursión). El admin que se cambia a sí mismo sólo pasa por esta política («admin
--      editar» excluye `id = auth.uid()`); el dueño, también por «owner editar». Un asesor que se prende solo recibe 42501.
--   5. Comentarios de `is_public_profile` y `public_title`.
--
-- Qué NO toca.
--   - La rueda de turnos de `solicitar_asesor` (paso 8) sigue sólo con `advisor`: un dueño o admin publicado recibe contacto
--     directo desde su página, no turnos.
--   - El `search_path` de las dos funciones sigue en 'public' (no son RPC nuevas y pasarlo a '' cambia el entorno de los
--     triggers de sus INSERT); queda en docs/PENDIENTES.md.
--   - `trg_profiles_revalidate`: `role` y `public_title` siguen avisando al sitio aunque la vista ya no los lea (una
--     revalidación de más, sin costo).
--   - La columna `public_title` queda en la base sin uso.
--
-- `profiles` es el equipo (decenas de filas, acotada por diseño); `idx_profiles_public` y `profiles_handle_key` siguen sirviendo.
-- No hay tabla, columna, índice ni función nueva en `public` (la regla del REVOKE … FROM anon no aplica); la única política
-- lleva `TO authenticated`.
-- Producción: aplicarla ANTES del código (si el CRM sale primero, la lista diría que aparece alguien que la vista vieja no lista).

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ── 1. La vista ────────────────────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE VIEW web.asesores AS
 SELECT id,
    handle,
    full_name AS nombre,
    avatar_url AS avatar,
    'Asesor'::text AS cargo,
    bio,
    public_whatsapp AS whatsapp,
    public_specialties AS especialidades,
    public_started_at AS desde,
    social_fb AS facebook,
    social_tiktok AS tiktok,
    public_sort_order AS orden
   FROM public.profiles p
  WHERE (is_public_profile AND is_active AND (NOT is_blocked) AND (handle IS NOT NULL) AND (public_whatsapp IS NOT NULL));

COMMENT ON VIEW web.asesores IS 'Personas con ficha pública, de cualquier rol. Cinco condiciones: opt-in explícito (is_public_profile, que sólo cambian dueño y admin), activa, no bloqueada, con handle (la URL /a/<handle>) y con public_whatsapp. El cargo es siempre «Asesor», sea cual sea el rol (public_title no se lee desde 20261222130000). profiles es el equipo: decenas de filas, acotada por diseño. Nunca sale email ni profiles.phone.';

-- ── 2. El contacto del sitio ───────────────────────────────────────────────────────────────────────────────────────────────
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
     where r.visitor_token = p_visitor_token
       and r.status in ('assigned','contacted')
       and r.assigned_at > v_now - make_interval(days => v_settings.sticky_days)
       and p.is_active and not p.is_blocked and p.public_whatsapp is not null
       and q.is_enabled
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
         where q.is_enabled and q.is_available
           and p.is_active and not p.is_blocked
           and p.role = 'advisor'::public.user_role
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

-- ── 3. El portal del cliente ───────────────────────────────────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION web.portal_snapshot(p_lead_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  with mis_vehiculos as (
    select distinct v.id
      from public.vehicles v
     where v.deleted_at is null
       and (v.current_lead_id = p_lead_id
            or exists (select 1 from public.vehicle_leads vl
                        where vl.vehicle_id = v.id and vl.lead_id = p_lead_id
                          and vl.is_active and vl.unlinked_at is null))
  ),
  -- La regla «Para el cliente, el vehículo llegó al entrar a: [fase]» del flujo USA. Sin regla (o con
  -- la fase jubilada, que el trigger ya vacía) no hay fila: nadie «llegó».
  llegada as (
    select s.id
      from public.flow_settings fs
      join public.vehicle_states s on s.id = fs.client_arrival_state_id and s.is_active
     where fs.flow_key = 'usa'
  )
  select jsonb_build_object(
    'cliente', (
      select jsonb_build_object('nombre', l.full_name, 'ciudad', l.city, 'desde', l.created_at)
        from public.leads l where l.id = p_lead_id and l.deleted_at is null
    ),
    'asesor', (
      select jsonb_build_object(
               'nombre', p.full_name, 'avatar', p.avatar_url, 'cargo', 'Asesor'::text,
               'whatsapp', p.public_whatsapp, 'handle', p.handle)
        from public.lead_advisors la
        join public.profiles p on p.id = la.advisor_id
       where la.lead_id = p_lead_id and la.revoked_at is null
       order by (la.access_type = 'owner') desc, la.acquired_at
       limit 1
    ),
    'vehiculos', coalesce((
      select jsonb_agg(x order by x->>'titulo')
        from (
          select jsonb_build_object(
            'id',           v.id,
            'titulo',       v.name,
            'anio',         v.year,
            'lote',         v.lot,
            'color',        v.color,
            'vin_parcial',  case when v.vin is null or length(v.vin) < 8 then null
                                 else left(v.vin, 3) || '·····' || right(v.vin, 4) end,
            'imagenes',     array_remove(array[v.image_url, v.image_url_2, v.image_url_3, v.image_url_4, v.image_url_5], null),
            'ubicacion',    v.location,

            -- Fase actual, con el nombre que el cliente entiende. Sin
            -- client_label cargado no hay fila: nunca cae al nombre interno.
            'fase', (
              select jsonb_build_object(
                       'nombre',      s.client_label,
                       'descripcion', s.client_description,
                       'color',       s.color,
                       'orden',       s.sort_order,
                       'final',       s.is_final)
                from public.vehicle_states s
               where s.id = v.current_state_id and s.is_client_visible and s.client_label is not null
            ),

            -- Línea de tiempo: solo las fases visibles Y con etiqueta cargada.
            'linea_tiempo', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'fase',        s2.client_label,
                       'descripcion', s2.client_description,
                       'color',       s2.color,
                       'fecha',       h.changed_at) order by h.changed_at)
                from public.vehicle_state_history h
                join public.vehicle_states s2 on s2.id = h.to_state_id
               where h.vehicle_id = v.id and s2.is_client_visible and s2.client_label is not null
            ), '[]'::jsonb),

            -- Embarque (H19): del transporte del vehículo y de la fase de llegada, no del embarque
            -- congelado. Hay bloque si el vehículo está en un embarque (tiene referencia). Sin
            -- referencia, contenedor, naviera ni puertos: son datos de proveedor/logística.
            -- `passed`/`ended` (pasó la fase sin fecha, o terminó sin pisarla) → sin bloque: el
            -- contrato no puede decir «llegó» sin fecha y la eta sola sería vieja.
            'embarque', (
              select case
                       when r.status in ('passed', 'ended') then null
                       else jsonb_build_object(
                              'estado', case
                                          when r.status = 'arrived' then 'arrived'
                                          when vt.departed_at <= (now() at time zone 'America/La_Paz')::date then 'in_transit'
                                          else 'planned'
                                        end,
                              'zarpe',  vt.departed_at,
                              'eta',    vt.eta,
                              'arribo', case when r.status = 'arrived' then r.reached_on end)
                     end
                from public.vehicle_transport vt
                left join lateral public._vehicle_reached_state(v.id, (select ll.id from llegada ll)) r on true
               where vt.vehicle_id = v.id
                 and nullif(btrim(vt.booking_reference), '') is not null
            ),

            -- Aduana. Sin notas internas, despachante, canal de aforo ni
            -- almacén: eso es del CRM/logística, no del cliente.
            'aduana', (
              select jsonb_build_object(
                       'dui', cd.dui_number,
                       'aceptada', cd.accepted_at, 'vence_impuesto', cd.tax_due_date)
                from public.customs_declaration_vehicles cdv
                join public.customs_declarations cd on cd.id = cdv.declaration_id
               where cdv.vehicle_id = v.id and cdv.removed_at is null
               order by cd.created_at desc limit 1
            ),

            -- Documentos: nombre, tipo y fecha. NUNCA url ni storage_path —
            -- los buckets son privados y el archivo se sirve firmado, recién
            -- después de verificar la cookie del cliente en el servidor.
            -- Tampoco un 'rejected': es control de calidad interno, el
            -- cliente no puede hacer nada con eso y solo genera un llamado.
            'documentos', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'id', d.id, 'tipo', dt.name, 'nombre', d.filename,
                       'estado', d.status, 'emitido', d.issued_at, 'recibido', d.received_at)
                     order by dt.sort_order, d.created_at)
                from public.vehicle_documents d
                join public.document_types dt on dt.id = d.document_type_id
               where d.vehicle_id = v.id and d.deleted_at is null and d.is_client_visible
                 and d.status <> 'rejected'
            ), '[]'::jsonb),

            -- Novedades marcadas para el cliente
            'notas', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'resumen', f.summary, 'detalle', f.detail, 'fecha', f.happened_at)
                     order by f.happened_at desc)
                from public.vehicle_follow_ups f
               where f.vehicle_id = v.id and f.deleted_at is null and f.is_client_visible
            ), '[]'::jsonb),

            -- Pagos confirmados. La nota interna del pago no sale.
            'pagos', coalesce((
              select jsonb_agg(jsonb_build_object(
                       'concepto', pg.concept, 'usd', pg.amount_usd, 'bob', pg.amount_bob,
                       'fecha', pg.payment_date, 'medio', pg.payment_method,
                       'referencia', pg.reference)
                     order by pg.payment_date)
                from public.vehicle_payments pg
               where pg.vehicle_id = v.id and pg.lead_id = p_lead_id
                 and pg.deleted_at is null and pg.is_confirmed
            ), '[]'::jsonb)
          ) as x
          from public.vehicles v
          join mis_vehiculos mv on mv.id = v.id
        ) t
    ), '[]'::jsonb),
    'generado_en', now()
  );
$function$;

-- Los permisos de 20261007120000_esquema.sql, tal cual: sólo service_role (el servidor de Next, tras verificar la cookie).
REVOKE ALL ON FUNCTION web.portal_snapshot(p_lead_id uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION web.portal_snapshot(p_lead_id uuid) FROM anon, authenticated, service_role;
GRANT ALL ON FUNCTION web.portal_snapshot(p_lead_id uuid) TO service_role;

-- ── 4. Nadie se publica solo ───────────────────────────────────────────────────────────────────────────────────────────────
-- Los WITH CHECK de las políticas permisivas se combinan con OR: el candado vale porque, sobre su propia fila, un asesor no tiene
-- otra política de UPDATE («admin editar» y «owner editar» piden el rol). La condición de rol va con get_my_role() (DEFINER) y
-- no con un sublink nuevo sobre el rol, para no tocar la expansión de las políticas de profiles (42P17, ver 20261105140000).
DROP POLICY IF EXISTS "profiles: editar propio" ON public.profiles;
CREATE POLICY "profiles: editar propio" ON public.profiles FOR UPDATE TO authenticated
  USING ((id = auth.uid()))
  WITH CHECK (((id = auth.uid()) AND (role = ( SELECT p.role
   FROM public.profiles p
  WHERE (p.id = auth.uid()))) AND (is_blocked = ( SELECT p.is_blocked
   FROM public.profiles p
  WHERE (p.id = auth.uid()))) AND (is_active = ( SELECT p.is_active
   FROM public.profiles p
  WHERE (p.id = auth.uid()))) AND ((is_public_profile = ( SELECT p.is_public_profile
   FROM public.profiles p
  WHERE (p.id = auth.uid()))) OR (public.get_my_role() = ANY (ARRAY['admin'::public.user_role, 'owner'::public.user_role])))));

COMMENT ON POLICY "profiles: editar propio" ON public.profiles IS 'Cada usuario edita sus propios datos de perfil. role, is_blocked e is_active quedan fijados a su valor actual: se cambian solo por set_user_role() / set_user_blocked(), que son SECURITY DEFINER. Ver 20260803140000. is_public_profile también queda fijado, salvo para dueño y admin (get_my_role(), DEFINER): nadie se publica solo en la web, y el admin que se cambia a sí mismo pasa sólo por esta política porque «admin editar» excluye su propia fila. Un rechazo es 42501. Ver 20261222130000.';

-- ── 5. Las columnas ────────────────────────────────────────────────────────────────────────────────────────────────────────
COMMENT ON COLUMN public.profiles.is_public_profile IS 'Default false: nadie aparece en la web hasta que lo decide. Lo cambian sólo dueño y admin (RLS «profiles: editar propio»), para cualquier rol. Habilita firmar guías; para salir en la página de asesores hace falta ADEMÁS handle y public_whatsapp no nulos, is_active y no is_blocked (ver web.asesores).';

COMMENT ON COLUMN public.profiles.public_title IS 'Sin uso desde 20261222130000: el sitio dice siempre «Asesor» (web.asesores, web.solicitar_asesor y web.portal_snapshot).';

COMMIT;

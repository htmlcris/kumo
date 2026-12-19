-- Ejecutar después de 20261219_galerias_y_eliminacion.sql.
-- Las prendas sin inventario registrado conservan su disponibilidad.
begin;

create table if not exists public.kumo_stock (
  prenda_id uuid not null references public.kumo_prendas(id) on delete cascade,
  variante text not null check (variante <> '' and position(':' in variante) = 0),
  talla text not null check (talla in ('S', 'M', 'L', 'U')),
  cantidad integer not null check (cantidad >= 0),
  primary key (variante, talla)
);
create index if not exists kumo_stock_prenda_idx on public.kumo_stock(prenda_id);
alter table public.kumo_stock enable row level security;
revoke all on public.kumo_stock from public, anon, authenticated;
grant select, insert, update, delete on public.kumo_stock to authenticated;
drop policy if exists "KUMO inventario privado" on public.kumo_stock;
create policy "KUMO inventario privado" on public.kumo_stock for all to authenticated
  using ((select public.kumo_es_admin())) with check ((select public.kumo_es_admin()));

-- El catálogo solo recibe identificadores, nunca las cantidades almacenadas.
-- U es la talla única de prendas que se ofrecen sin selector de talla.
create or replace function public.kumo_disponibilidad(p_pedido jsonb default '{}'::jsonb)
returns jsonb language sql stable security definer set search_path = ''
as $$
  with existencias as (
    select s.variante || case when s.talla='U' then '' else ':' || s.talla end as clave,
           s.cantidad
    from public.kumo_stock s join public.kumo_prendas p on p.id=s.prenda_id
    where not p.eliminada
  )
  select jsonb_build_object(
    'agotados', coalesce(jsonb_agg(clave) filter (where cantidad = 0), '[]'::jsonb),
    'insuficientes', coalesce(jsonb_agg(clave) filter (
      where cantidad > 0 and (p_pedido ->> clave)::bigint > cantidad
    ), '[]'::jsonb)
  ) from existencias;
$$;
revoke all on function public.kumo_disponibilidad(jsonb) from public, anon, authenticated;
grant execute on function public.kumo_disponibilidad(jsonb) to anon, authenticated;

-- El inventario y la ficha se guardan en una sola transacción con control de versión.
create or replace function public.kumo_guardar_prenda(
  p_id uuid, p_original text, p_revision integer, p_datos jsonb, p_stock jsonb
) returns setof public.kumo_prendas
language plpgsql security invoker set search_path = ''
as $$
declare
  ficha public.kumo_prendas;
  guardada public.kumo_prendas;
begin
  if not public.kumo_es_admin() then
    raise insufficient_privilege;
  end if;
  ficha := jsonb_populate_record(null::public.kumo_prendas, p_datos);
  if p_revision is null then
    insert into public.kumo_prendas (id,original,nombre,categoria,descripcion,precio,colores,tallas,variantes)
      values (p_id,p_original,ficha.nombre,ficha.categoria,ficha.descripcion,ficha.precio,
              ficha.colores,ficha.tallas,ficha.variantes)
      returning * into guardada;
  else
    update public.kumo_prendas set
      nombre=ficha.nombre, categoria=ficha.categoria, descripcion=ficha.descripcion,
      precio=ficha.precio, colores=ficha.colores, tallas=ficha.tallas,
      variantes=ficha.variantes, revision=revision+1
      where id=p_id and revision=p_revision and not eliminada
      returning * into guardada;
    if not found then return; end if;
  end if;

  delete from public.kumo_stock where prenda_id=p_id;
  if p_stock is not null then
    if ficha.variantes is null or jsonb_typeof(p_stock) <> 'object' then
      raise exception 'Inventario incompleto';
    end if;
    -- Exigir una cantidad por combinación. Un valor ausente anula todo el guardado.
    insert into public.kumo_stock (prenda_id, variante, talla, cantidad)
      select p_id, v->>'id', t, (p_stock ->> ((v->>'id') ||
             case when t='U' then '' else ':' || t end))::integer
      from jsonb_array_elements(ficha.variantes) as variantes(v)
      cross join unnest(case when cardinality(ficha.tallas)=0 then array['U'] else ficha.tallas end) as tallas(t);
  end if;
  return next guardada;
end;
$$;
revoke all on function public.kumo_guardar_prenda(uuid,text,integer,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.kumo_guardar_prenda(uuid,text,integer,jsonb,jsonb) to authenticated;

-- Las prendas originales dejan una marca al eliminarlas. Retirar su inventario.
create or replace function public.kumo_limpiar_stock() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  delete from public.kumo_stock where prenda_id=new.id;
  return new;
end;
$$;
revoke all on function public.kumo_limpiar_stock() from public, anon, authenticated;
drop trigger if exists kumo_limpiar_stock on public.kumo_prendas;
create trigger kumo_limpiar_stock after update of eliminada on public.kumo_prendas
  for each row when (new.eliminada) execute function public.kumo_limpiar_stock();
notify pgrst, 'reload schema';
commit;

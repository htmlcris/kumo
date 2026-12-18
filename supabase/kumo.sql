-- Ejecutar como propietario del proyecto. Las cuentas se crean en Authentication.
begin;

create table public.kumo_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  rol text not null check (rol in ('administrador', 'usuario'))
);
alter table public.kumo_roles enable row level security;
revoke all on public.kumo_roles from public, anon, authenticated;
grant select on public.kumo_roles to authenticated;
create policy "KUMO leer rol propio" on public.kumo_roles for select to authenticated
  using (user_id = (select auth.uid()));

-- No acepta un UID del navegador. La consulta usa la sesión y las políticas del llamante.
create function public.kumo_es_admin() returns boolean
language sql stable security invoker set search_path = ''
as $$
  select exists (
    select 1 from public.kumo_roles
    where user_id = (select auth.uid()) and rol = 'administrador'
  );
$$;
revoke all on function public.kumo_es_admin() from public, anon, authenticated;
grant execute on function public.kumo_es_admin() to authenticated;

create table public.kumo_prendas (
  id uuid primary key,
  nombre text not null check (length(btrim(nombre)) between 1 and 60),
  categoria text not null check (categoria in ('Camisetas', 'Sudaderas', 'Calentadores')),
  descripcion text not null check (length(btrim(descripcion)) between 1 and 500),
  colores text[] not null check (
    cardinality(colores) between 1 and 6 and array_ndims(colores) = 1 and
    colores <@ array['Negro', 'Blanco', 'Crema', 'Verde oscuro', 'Gris jaspeado', 'Café']
  ),
  tallas text[] not null check (
    cardinality(tallas) between 1 and 3 and array_ndims(tallas) = 1 and
    tallas <@ array['S', 'M', 'L']
  ),
  creado_en timestamptz not null default now()
);
alter table public.kumo_prendas enable row level security;
revoke all on public.kumo_prendas from public, anon, authenticated;
grant select on public.kumo_prendas to anon, authenticated;
grant insert (id, nombre, categoria, descripcion, colores, tallas) on public.kumo_prendas to authenticated;
create policy "KUMO catálogo público" on public.kumo_prendas for select to anon, authenticated using (true);
create policy "KUMO publicar prendas" on public.kumo_prendas for insert to authenticated
  with check ((select public.kumo_es_admin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('kumo-prendas', 'kumo-prendas', true, 5242880, array['image/webp']);

-- Las políticas restrictivas protegen el bucket incluso si hay permisos generales en Storage.
create policy "KUMO impedir altas anónimas" on storage.objects as restrictive for insert to anon
  with check (bucket_id <> 'kumo-prendas');
create policy "KUMO validar altas" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'kumo-prendas' or (
    (select public.kumo_es_admin()) and
    name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-5]\.webp$'
  ));
create policy "KUMO subir fotos" on storage.objects for insert to authenticated
  with check (bucket_id = 'kumo-prendas' and (select public.kumo_es_admin()));
create policy "KUMO impedir reemplazos" on storage.objects as restrictive for update to anon, authenticated
  using (bucket_id <> 'kumo-prendas') with check (bucket_id <> 'kumo-prendas');
create policy "KUMO impedir borrados anónimos" on storage.objects as restrictive for delete to anon
  using (bucket_id <> 'kumo-prendas');
create policy "KUMO proteger fotos publicadas" on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'kumo-prendas' or (
    (select public.kumo_es_admin()) and not exists (
      select 1 from public.kumo_prendas p where p.id::text = split_part(storage.objects.name, '/', 1)
    )
  ));
create policy "KUMO consultar fotos" on storage.objects for select to authenticated
  using (bucket_id = 'kumo-prendas' and (select public.kumo_es_admin()));
create policy "KUMO limpiar cargas incompletas" on storage.objects for delete to authenticated
  using (bucket_id = 'kumo-prendas' and (select public.kumo_es_admin()));

-- Asignación del administrador de KUMO. El UID debe existir en Authentication.
insert into public.kumo_roles (user_id, rol)
values ('6d584563-2b63-44fb-96d2-53ff696e2ffe', 'administrador')
on conflict (user_id) do update set rol = excluded.rol
returning user_id, rol;

commit;

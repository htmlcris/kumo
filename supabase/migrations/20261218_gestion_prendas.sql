-- Ejecutar en el SQL Editor de KUMO después de kumo.sql. Conserva productos y roles.
begin;

alter table public.kumo_prendas
  add column if not exists precio numeric(9,2) check (precio > 0 and precio < 10000000),
  add column if not exists original text unique check (original in
    ('calentador','spider','core','web','gothic','arachne','thorn','spider-white','mini')),
  add column if not exists variantes jsonb,
  add column if not exists revision integer not null default 1;

-- Las prendas anteriores siguen usando sus fotos por índice hasta la primera edición.
alter table public.kumo_prendas
  drop constraint if exists kumo_prendas_colores_check,
  drop constraint if exists kumo_prendas_tallas_check,
  drop constraint if exists kumo_prendas_variantes_check;
alter table public.kumo_prendas
  add constraint kumo_prendas_colores_check check (
    cardinality(colores) between 1 and 6 and array_ndims(colores) = 1
    and array_position(colores, null) is null
  ),
  add constraint kumo_prendas_tallas_check check (
    (original is not null and cardinality(tallas) = 0) or
    (cardinality(tallas) between 1 and 3 and array_ndims(tallas) = 1 and tallas <@ array['S','M','L'])
  ),
  add constraint kumo_prendas_variantes_check check (
    variantes is null or (jsonb_typeof(variantes) = 'array' and jsonb_array_length(variantes) = cardinality(colores))
  );

grant insert (precio, original, variantes) on public.kumo_prendas to authenticated;
grant update (nombre, categoria, descripcion, colores, tallas, precio, variantes, revision)
  on public.kumo_prendas to authenticated;
drop policy if exists "KUMO editar prendas" on public.kumo_prendas;
create policy "KUMO editar prendas" on public.kumo_prendas for update to authenticated
  using ((select public.kumo_es_admin())) with check ((select public.kumo_es_admin()));

-- Una foto de sustitución usa una ruta nueva. Protegerla también si falla la respuesta al cliente.
alter policy "KUMO proteger fotos publicadas" on storage.objects
  using (bucket_id <> 'kumo-prendas' or (
    (select public.kumo_es_admin()) and not exists (
      select 1 from public.kumo_prendas p
      where (p.variantes is null and p.id::text = split_part(storage.objects.name, '/', 1))
         or p.variantes @> jsonb_build_array(jsonb_build_object('foto',storage.objects.name))
    )
  ));

notify pgrst, 'reload schema';
commit;

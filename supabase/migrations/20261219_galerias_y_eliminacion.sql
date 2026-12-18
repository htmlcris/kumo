-- Aplicar después de 20261218_gestion_prendas.sql. No modifica las prendas existentes.
begin;

-- Cada variante conserva "foto" como portada. "extras" contiene hasta siete
-- rutas adicionales. Un null representa la foto incluida en el sitio.
alter table public.kumo_prendas
  add column if not exists eliminada boolean not null default false
    check (not eliminada or original is not null),
  drop constraint if exists kumo_prendas_colores_check,
  drop constraint if exists kumo_prendas_galerias_check;
alter table public.kumo_prendas
  add constraint kumo_prendas_colores_check check (
    cardinality(colores) between 1 and 24 and array_ndims(colores) = 1
    and array_position(colores, null) is null
  ),
  add constraint kumo_prendas_galerias_check check (
    variantes is null or not jsonb_path_exists(variantes,
      '$[*] ? (@.extras.type() != "array" || @.extras.size() > 7)')
  );

-- Las originales vienen también en la exportación estática. Conservar una
-- marca pública en su lugar evita que el catálogo las vuelva a mostrar.
grant insert (eliminada), update (eliminada), delete on public.kumo_prendas to authenticated;
alter policy "KUMO editar prendas" on public.kumo_prendas
  using (not eliminada and (select public.kumo_es_admin()))
  with check ((select public.kumo_es_admin()));
drop policy if exists "KUMO eliminar prendas" on public.kumo_prendas;
create policy "KUMO eliminar prendas" on public.kumo_prendas for delete to authenticated
  using (original is null and (select public.kumo_es_admin()));

alter policy "KUMO validar altas" on storage.objects
  with check (bucket_id <> 'kumo-prendas' or (
    (select public.kumo_es_admin()) and
    name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9]{1,3}\.webp$'
  ));
alter policy "KUMO proteger fotos publicadas" on storage.objects
  using (bucket_id <> 'kumo-prendas' or (
    (select public.kumo_es_admin()) and not exists (
      select 1 from public.kumo_prendas p
      where not p.eliminada and (
        (p.variantes is null and p.id::text = split_part(storage.objects.name, '/', 1))
        or p.variantes @> jsonb_build_array(jsonb_build_object('foto', storage.objects.name))
        or p.variantes @> jsonb_build_array(jsonb_build_object('extras', jsonb_build_array(storage.objects.name)))
      )
    )
  ));

notify pgrst, 'reload schema';
commit;

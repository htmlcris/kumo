-- Después de 20261220_stock_privado.sql. Conserva también las fotos de modelo
-- si el guardado termina en el servidor pero se pierde la respuesta al cliente.
begin;
drop policy if exists "KUMO proteger modelos publicados" on storage.objects;
create policy "KUMO proteger modelos publicados" on storage.objects
  as restrictive for delete to authenticated
  using (bucket_id <> 'kumo-prendas' or not exists (
    select 1 from public.kumo_prendas p
    where not p.eliminada and p.variantes @> jsonb_build_array(
      jsonb_build_object('modelo', jsonb_build_object('ruta', storage.objects.name))
    )
  ));
commit;

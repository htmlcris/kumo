import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

// PostgreSQL aislado. Solo se simulan los esquemas de Auth y Storage que suministra Supabase.
const db = new PGlite();
const admin = '6d584563-2b63-44fb-96d2-53ff696e2ffe';
const regular = '11111111-1111-4111-8111-111111111111';
const garment = '22222222-2222-4222-8222-222222222222';
const insert = `insert into public.kumo_prendas (id,nombre,categoria,descripcion,colores,tallas)
  values ('${garment}','Prueba','Camisetas','Detalle',array['Crema'],array['M'])`;
const upload = `insert into storage.objects values ('kumo-prendas','${garment}/0.webp')`;
const denied = sql => assert.rejects(db.exec(sql), { code: '42501' });
const asUser = id => db.exec(`reset role; set role authenticated; set request.jwt.claim.sub = '${id}';`);
const hasRole = async () => (await db.query('select public.kumo_es_admin() as permitido')).rows[0].permitido;
try {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema storage;
    create table auth.users (id uuid primary key);
    insert into auth.users values ('${admin}'), ('${regular}');
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
    $$;
    create table storage.buckets (id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage,auth to anon,authenticated;
    grant all on storage.objects to anon,authenticated;
    create policy general on storage.objects for all to anon,authenticated using(true) with check(true);
  `);
  await db.exec(await readFile('supabase/kumo.sql','utf8'));
  await db.exec('set role anon');
  await denied(insert);
  await denied(upload);
  await denied('select * from public.kumo_roles');
  await asUser(regular);
  assert.equal(await hasRole(),false);
  assert.equal((await db.query('select * from public.kumo_roles')).rows.length, 0);
  await denied(`insert into public.kumo_roles values ('${regular}','administrador')`);
  await denied("update public.kumo_roles set rol='administrador'");
  await denied(insert);
  await denied(upload);
  await db.exec("insert into storage.objects values ('otro','foto.png')");
  await asUser(admin);
  assert.equal(await hasRole(), true);
  await denied("update public.kumo_roles set rol='usuario'");
  await denied(upload.replace('0.webp','0.svg'));
  await db.exec(upload);
  await db.exec("delete from storage.objects where bucket_id='kumo-prendas'");
  assert.equal((await db.query("select * from storage.objects where bucket_id='kumo-prendas'")).rows.length,0);
  await db.exec(upload);
  await db.exec(insert);
  await denied("update public.kumo_prendas set nombre='Cambio'");
  await db.exec('reset role');
  const migration = await readFile('supabase/migrations/20261218_gestion_prendas.sql','utf8');
  await db.exec(migration);
  await db.exec(migration);
  await asUser(admin);
  const edit = `update public.kumo_prendas set precio=22.50, colores=array['Azul'],
    variantes='[{"id":"azul","hex":"#0055aa","foto":"${garment}/0.webp"}]',revision=2 where revision=1 returning precio`;
  assert.equal((await db.query(edit)).rows[0].precio, "22.50");
  assert.equal((await db.query(edit)).rows.length, 0);
  await assert.rejects(db.exec('update public.kumo_prendas set precio=-5'),{code:'23514'});
  await denied("update public.kumo_prendas set original='web'");
  await db.exec(`insert into public.kumo_prendas(id,nombre,categoria,descripcion,colores,tallas,precio,original,variantes)
    values ('${regular}','Core','Sudaderas','Detalle',array['Blanco'],'{}',19.99,'core','[{"id":"core"}]')`);
  await db.exec('reset role; set role anon');
  await denied(edit);
  assert.equal((await db.query("select precio from public.kumo_prendas where original='core'")).rows[0].precio,'19.99');
  await asUser(regular);
  assert.equal((await db.query("update public.kumo_prendas set precio=1 returning id")).rows.length,0);
  await asUser(admin);
  await denied("delete from public.kumo_prendas");
  await assert.rejects(db.exec(insert.replace(garment,regular).replace("'M'","'XXL'")), {code:"23514"});
  await db.exec("delete from storage.objects where bucket_id='kumo-prendas'");
  assert.equal((await db.query("select * from storage.objects where bucket_id='kumo-prendas'")).rows.length,1);
  await db.exec("reset role; set role anon");
  assert.equal((await db.query("select * from public.kumo_prendas")).rows.length,2);
  await asUser(regular);
  assert.equal((await db.query("select * from public.kumo_prendas")).rows.length,2);
  await db.exec("update storage.objects set name='cambio' where bucket_id='kumo-prendas'");
  await db.exec("delete from storage.objects where bucket_id='kumo-prendas'");
  await asUser(admin);
  assert.equal((await db.query("select name from storage.objects where bucket_id='kumo-prendas'")).rows[0].name,garment+'/0.webp');
  await db.exec("reset role");
  const gallery = await readFile('supabase/migrations/20261219_galerias_y_eliminacion.sql','utf8');
  await db.exec(gallery);
  await db.exec(gallery);
  await db.exec("set role anon");
  await denied("delete from public.kumo_prendas");
  await denied("update public.kumo_prendas set eliminada=true");
  await asUser(regular);
  assert.equal((await db.query("delete from public.kumo_prendas returning id")).rows.length,0);
  assert.equal((await db.query("update public.kumo_prendas set eliminada=true returning id")).rows.length,0);
  await asUser(admin);
  await db.exec(upload.replace("0.webp","191.webp"));
  await db.exec(`update public.kumo_prendas set variantes=jsonb_set(variantes,'{0,extras}','["${garment}/191.webp"]')
    where id='${garment}'`);
  assert.equal((await db.query("delete from storage.objects where bucket_id='kumo-prendas' returning name")).rows.length,0);
  await assert.rejects(db.exec(`update public.kumo_prendas set variantes=jsonb_set(variantes,'{0,extras}','[1,2,3,4,5,6,7,8]')`),{code:"23514"});
  await db.exec("update public.kumo_prendas set colores=array_fill('Azul'::text,array[24]), variantes=null where original='core'");
  await assert.rejects(db.exec("update public.kumo_prendas set colores=array_fill('Azul'::text,array[25]) where original='core'"),{code:"23514"});
  assert.equal((await db.query("update public.kumo_prendas set eliminada=true where original='core' returning id")).rows.length,1);
  assert.equal((await db.query("update public.kumo_prendas set eliminada=false where original='core' returning id")).rows.length,0);
  assert.deepEqual((await db.query("delete from public.kumo_prendas returning id")).rows,[{id:garment}]);
  assert.equal((await db.query("delete from storage.objects where bucket_id='kumo-prendas' returning name")).rows.length,2);
  await db.exec("reset role; set role anon");
  assert.deepEqual((await db.query("select original,eliminada from public.kumo_prendas")).rows,[{original:"core",eliminada:true}]);
  await db.exec("reset role");
  const stock = await readFile('supabase/migrations/20261220_stock_privado.sql','utf8');
  await db.exec(stock);
  await db.exec(stock);
  const model = await readFile('supabase/migrations/20261221_foto_modelo.sql','utf8');
  await db.exec(model);
  await db.exec(model);
  const save = (revision, counts) => `select * from public.kumo_guardar_prenda('${garment}',null,${revision},
    '{"nombre":"Prueba","categoria":"Camisetas","descripcion":"Detalle","colores":["Rojo","Azul"],
      "tallas":["S","M"],"variantes":[{"id":"rojo"},{"id":"azul"}]}',
    ${counts ? "'"+JSON.stringify(counts)+"'" : "null"})`;
  const units = {"rojo:S":0, "rojo:M":4, "azul:S":1, "azul:M":2};
  const availability = async () => (await db.query(`select public.kumo_disponibilidad('{"rojo:M":4,"azul:S":2}') as estado`)).rows[0].estado;
  await asUser(admin);
  await db.exec(upload);
  const withModel = save(null,units)
    .replace('{"id":"rojo"}', `{"id":"rojo","extras":["${garment}/1.webp"],"contraportada":null}`)
    .replace('{"id":"azul"}',
      `{"id":"azul","extras":["${garment}/2.webp","${garment}/3.webp"],"contraportada":2,"modelo":{"ruta":"${garment}/0.webp","ancho":728,"alto":1536}}`);
  const published = (await db.query(withModel)).rows[0];
  assert.equal(published.revision,1);
  assert.equal(published.variantes[1].modelo.ruta,garment+'/0.webp');
  assert.deepEqual(published.variantes.map(v=>v.contraportada),[null,2]);
  const removeModel = "delete from storage.objects where bucket_id='kumo-prendas' returning name";
  assert.equal((await db.query(removeModel)).rows.length,0);
  assert.equal((await db.query("select * from public.kumo_stock")).rows.length,4);
  await assert.rejects(db.exec(save(1,{...units,"rojo:M":-1})),{code:"23514"});
  await assert.rejects(db.exec(save(1,{})),{code:"23502"});
  assert.equal((await db.query(save(9,null))).rows.length,0);
  await db.exec("reset role; set role anon");
  const views = (await db.query(`select variantes from public.kumo_prendas where id='${garment}'`)).rows[0].variantes;
  assert.equal(views[0].contraportada,null);
  assert.equal(views[1].extras[views[1].contraportada-1],garment+'/3.webp');
  await denied("select cantidad from public.kumo_stock");
  await denied(save(1,null));
  assert.deepEqual(await availability(),{agotados:["rojo:S"],insuficientes:["azul:S"]});
  await asUser(regular);
  assert.equal((await db.query("select * from public.kumo_stock")).rows.length,0);
  assert.equal((await db.query("update public.kumo_stock set cantidad=9 returning cantidad")).rows.length,0);
  await denied(save(1,null));
  assert.deepEqual(await availability(),{agotados:["rojo:S"],insuficientes:["azul:S"]});
  await asUser(admin);
  assert.equal((await db.query(save(1,{...units,"rojo:S":3}))).rows[0].revision,2);
  assert.deepEqual((await db.query(removeModel)).rows,[{name:garment+'/0.webp'}]);
  assert.deepEqual((await availability()).agotados,[]);
  await db.exec(save(2,null));
  assert.equal((await db.query("select * from public.kumo_stock")).rows.length,0);
  await db.exec(save(3,units));
  await db.exec("delete from public.kumo_prendas where original is null");
  assert.equal((await db.query("select * from public.kumo_stock")).rows.length,0);
  await db.exec(save(null,{rojo:0,azul:2}).replace("null,null,", "'spider',null,").replace('["S","M"]','[]'));
  assert.deepEqual((await availability()).agotados,["rojo"]);
  await db.exec("update public.kumo_prendas set eliminada=true where original='spider'");
  assert.equal((await db.query("select * from public.kumo_stock")).rows.length,0);
  await db.exec("reset role; delete from public.kumo_roles; set role authenticated");
  assert.equal(await hasRole(),false);
  assert.equal((await db.query("update public.kumo_prendas set precio=1 returning id")).rows.length,0);
  await denied(insert.replace(garment,regular));
  await denied(upload);
  console.log('Permisos verificados en PostgreSQL local. Visitante, usuario, administrador y revocación.');
} finally {
  await db.close();
}

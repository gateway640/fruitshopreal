-- 20261224000005_storage_buckets.sql
-- Storage buckets for menu item photos and shop branding logo.
-- Upsert requires INSERT + SELECT + UPDATE for the admin role.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('menu-images', 'menu-images', true, 2097152, array['image/webp', 'image/jpeg', 'image/png']),
  ('shop-assets', 'shop-assets', true, 2097152, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy "shop_media_public_read" on storage.objects
  for select to anon, authenticated
  using (bucket_id in ('menu-images', 'shop-assets'));

create policy "shop_media_admin_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('menu-images', 'shop-assets')
    and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "shop_media_admin_update" on storage.objects
  for update to authenticated
  using (
    bucket_id in ('menu-images', 'shop-assets')
    and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  )
  with check (
    bucket_id in ('menu-images', 'shop-assets')
    and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

create policy "shop_media_admin_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('menu-images', 'shop-assets')
    and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

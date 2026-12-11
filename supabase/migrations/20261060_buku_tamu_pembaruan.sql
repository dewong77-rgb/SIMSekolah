-- Buku tamu, pembaruan Desember 2026:
-- 1. Yang dituju dipilih dari daftar PTK (bertemu_ptk_id). Guru atau staf itu melihat tamunya di lonceng portal dan menandai "sudah ditemui".
-- 2. Tamu yang mengisi mandiri bisa mencatat pulang sendiri dengan token yang hanya dipegang perangkatnya.
--    Kunjungan hari sebelumnya yang tidak dicatat pulang tampil sebagai "tidak tercatat pulang" (dihitung, tanpa kolom).
-- 3. Foto tamu di bucket privat "foto-tamu/{npsn}/{id kunjungan}.jpg". Disimpan paling lama 90 hari.

alter table public.tamu_kunjungan
  add column if not exists bertemu_ptk_id uuid references public.ptk(id) on delete set null,
  add column if not exists ditemui_pada timestamptz,
  add column if not exists token_pulang uuid not null default gen_random_uuid();
create index if not exists tamu_kunjungan_ptk_idx on public.tamu_kunjungan (bertemu_ptk_id, tanggal) where bertemu_ptk_id is not null;

-- Daftar pilihan "bertemu dengan". Jalur publik wajib membawa kode gerbang dan hanya membuka nama serta jenis PTK.
create or replace function private.tamu_tujuan_ptk(p_npsn text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id,
           'nama', btrim(concat_ws(' ', nullif(p.gelar_depan,''), p.nama || coalesce(', ' || nullif(p.gelar_belakang,''), ''))),
           'ket', coalesce(nullif(p.tugas_tambahan,''), nullif(p.jenis_ptk,''), ''))
         order by p.nama), '[]'::jsonb)
    from public.ptk p where p.npsn = p_npsn
$$;

create or replace function public.tamu_tujuan_publik(p_kode text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_npsn text := private.npsn_tamu_publik();
begin
  if not exists (select 1 from public.tamu_pengaturan where npsn = v_npsn and kode_gerbang = btrim(coalesce(p_kode,''))) then
    raise exception 'Tautan buku tamu tidak berlaku.';
  end if;
  return private.tamu_tujuan_ptk(v_npsn);
end $$;

create or replace function public.tamu_tujuan() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.punya_izin('tamu.catat') then raise exception 'Anda tidak berwenang.'; end if;
  return private.tamu_tujuan_ptk(private.npsn_saya());
end $$;

-- Penyimpanan inti: tambah bertemu_ptk_id. Bila PTK dipilih dan kolom bertemu kosong, nama PTK dipakai sebagai teks bertemu.
drop function if exists private.tamu_simpan(text,text,text,text,text,text,text,text,int,text,uuid,text);
create or replace function private.tamu_simpan(
  p_npsn text, p_sumber text, p_nama text, p_asal text, p_kategori text, p_tujuan text, p_keperluan text,
  p_bertemu text, p_jumlah int, p_telepon text, p_oleh uuid, p_oleh_nama text, p_bertemu_ptk uuid
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tgl date := (now() at time zone 'Asia/Jakarta')::date; v_n int; v_id uuid; v_token uuid;
  v_hp text := nullif(regexp_replace(coalesce(p_telepon,''), '[^0-9+]', '', 'g'), '');
  v_ptk_nama text;
begin
  if length(btrim(coalesce(p_nama,''))) < 2 or length(p_nama) > 120 then raise exception 'Nama wajib diisi (2 sampai 120 karakter).'; end if;
  if length(btrim(coalesce(p_asal,''))) < 2 or length(p_asal) > 200 then raise exception 'Asal instansi atau alamat wajib diisi.'; end if;
  if length(coalesce(p_keperluan,'')) > 500 or length(coalesce(p_bertemu,'')) > 150 then raise exception 'Isian terlalu panjang.'; end if;
  if v_hp is not null and v_hp !~ '^\+?[0-9]{8,15}$' then raise exception 'Nomor telepon tidak valid.'; end if;
  if coalesce(p_jumlah,1) not between 1 and 200 then raise exception 'Jumlah tamu 1 sampai 200.'; end if;
  if p_kategori not in ('orang_tua','dinas','mitra_industri','alumni','vendor','calon_siswa','lainnya') then raise exception 'Kategori tidak valid.'; end if;
  if p_tujuan not in ('bertemu_pimpinan','bertemu_guru','urusan_administrasi','jemput_siswa','kerja_sama','antar_barang','kunjungan_dinas','lainnya') then raise exception 'Tujuan tidak valid.'; end if;
  if p_bertemu_ptk is not null then
    select nama into v_ptk_nama from public.ptk where id = p_bertemu_ptk and npsn = p_npsn;
    if v_ptk_nama is null then raise exception 'Guru atau staf yang dituju tidak ditemukan.'; end if;
  end if;
  insert into public.tamu_nomor (npsn, tanggal, terakhir) values (p_npsn, v_tgl, 1)
    on conflict (npsn, tanggal) do update set terakhir = public.tamu_nomor.terakhir + 1 returning terakhir into v_n;
  insert into public.tamu_kunjungan (npsn, tanggal, urut, nama, asal, kategori, tujuan, keperluan, bertemu, bertemu_ptk_id, jumlah, telepon, sumber, dicatat_oleh, dicatat_nama)
  values (p_npsn, v_tgl, v_n, btrim(p_nama), btrim(p_asal), p_kategori, p_tujuan, nullif(btrim(coalesce(p_keperluan,'')),''),
          coalesce(nullif(btrim(coalesce(p_bertemu,'')),''), v_ptk_nama), p_bertemu_ptk, coalesce(p_jumlah,1), v_hp, p_sumber, p_oleh, p_oleh_nama)
  returning id, token_pulang into v_id, v_token;
  return jsonb_build_object('id', v_id, 'npsn', p_npsn, 'urut', v_n, 'nama', btrim(p_nama), 'token', v_token);
end $$;

drop function if exists public.tamu_isi_mandiri(text,text,text,text,text,text,text,int,text,text);
create or replace function public.tamu_isi_mandiri(
  p_kode text, p_nama text, p_asal text, p_kategori text, p_tujuan text, p_keperluan text default null,
  p_bertemu text default null, p_jumlah int default 1, p_telepon text default null, p_jebakan text default null, p_bertemu_ptk uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_npsn text := private.npsn_tamu_publik();
begin
  if coalesce(p_jebakan,'') <> '' then return jsonb_build_object('urut', 0, 'nama', coalesce(p_nama,'')); end if;
  if not exists (select 1 from public.tamu_pengaturan where npsn = v_npsn and kode_gerbang = btrim(coalesce(p_kode,''))) then
    raise exception 'Tautan buku tamu tidak berlaku. Pindai kode QR di pos jaga atau minta bantuan petugas.';
  end if;
  if (select count(*) from public.tamu_kunjungan where npsn = v_npsn and sumber = 'mandiri' and jam_datang > now() - interval '10 minutes') >= 20 then
    raise exception 'Terlalu banyak isian dalam waktu singkat. Silakan minta bantuan petugas.';
  end if;
  return private.tamu_simpan(v_npsn, 'mandiri', p_nama, p_asal, p_kategori, p_tujuan, p_keperluan, p_bertemu, p_jumlah, p_telepon, null, null, p_bertemu_ptk);
end $$;

drop function if exists public.tamu_catat(text,text,text,text,text,text,int,text);
create or replace function public.tamu_catat(
  p_nama text, p_asal text, p_kategori text, p_tujuan text, p_keperluan text default null,
  p_bertemu text default null, p_jumlah int default 1, p_telepon text default null, p_bertemu_ptk uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_nama text;
begin
  if not private.punya_izin('tamu.catat') then raise exception 'Anda tidak berwenang mencatat tamu.'; end if;
  select coalesce((select nama from public.ptk where id = private.ptk_id_saya()), (select nama_lengkap from public.profil_admin where user_id = (select auth.uid())), 'Petugas') into v_nama;
  return private.tamu_simpan(private.npsn_saya(), 'petugas', p_nama, p_asal, p_kategori, p_tujuan, p_keperluan, p_bertemu, p_jumlah, p_telepon, (select auth.uid()), v_nama, p_bertemu_ptk);
end $$;

-- Pulang mandiri: tamu hanya bisa menutup kunjungannya sendiri hari ini (id dan token dari perangkatnya).
create or replace function public.tamu_pulang_mandiri(p_id uuid, p_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_jam timestamptz;
begin
  update public.tamu_kunjungan set jam_pulang = now()
   where id = p_id and token_pulang = p_token and jam_pulang is null
     and tanggal = (now() at time zone 'Asia/Jakarta')::date
  returning jam_pulang into v_jam;
  if v_jam is null then
    select jam_pulang into v_jam from public.tamu_kunjungan where id = p_id and token_pulang = p_token;
    if v_jam is null then raise exception 'Kunjungan tidak ditemukan atau sudah lewat hari. Lapor ke petugas.'; end if;
  end if;
  return jsonb_build_object('jam_pulang', v_jam);
end $$;

-- Tamu untuk saya (guru atau staf yang dituju): hari ini, belum ditandai ditemui.
create or replace function public.tamu_untuk_saya() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nama', t.nama, 'asal', t.asal, 'jumlah', t.jumlah, 'tujuan', t.tujuan,
           'keperluan', t.keperluan, 'jam_datang', t.jam_datang) order by t.jam_datang desc), '[]'::jsonb)
    from public.tamu_kunjungan t
   where private.ptk_id_saya() is not null and t.bertemu_ptk_id = private.ptk_id_saya()
     and t.tanggal = (now() at time zone 'Asia/Jakarta')::date and t.ditemui_pada is null and t.jam_pulang is null
$$;

create or replace function public.tamu_ditemui(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.tamu_kunjungan set ditemui_pada = now()
   where id = p_id and bertemu_ptk_id = private.ptk_id_saya() and ditemui_pada is null;
  if not found then raise exception 'Kunjungan tidak ditemukan.'; end if;
end $$;

-- Daftar: tambah ditemui_pada, ada_foto, dan status "tak_pulang" (hari sebelumnya, belum dicatat pulang).
create or replace function public.tamu_daftar(
  p_dari date default null, p_sampai date default null, p_cari text default null, p_status text default null, p_hal int default 1, p_ukuran int default 10
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_hari date := (now() at time zone 'Asia/Jakarta')::date;
  v_semua boolean := private.punya_izin('tamu.baca_semua');
  v_npsn text := private.npsn_saya();
  v_dari date; v_sampai date; v_k text := nullif(btrim(coalesce(p_cari,'')),'');
  v_ukuran int := least(greatest(coalesce(p_ukuran,10),1),1000); v_hal int := greatest(coalesce(p_hal,1),1); v_total int; v_baris jsonb;
begin
  if not (v_semua or private.punya_izin('tamu.catat')) then raise exception 'Anda tidak berwenang melihat buku tamu.'; end if;
  v_dari := case when v_semua then coalesce(p_dari, v_hari) else v_hari end;
  v_sampai := case when v_semua then coalesce(p_sampai, v_hari) else v_hari end;
  with pilih as (
    select t.* from public.tamu_kunjungan t
     where t.npsn = v_npsn and t.tanggal between v_dari and v_sampai
       and (p_status is null
            or (p_status = 'di_sekolah' and t.jam_pulang is null and t.tanggal = v_hari)
            or (p_status = 'pulang' and t.jam_pulang is not null)
            or (p_status = 'tak_pulang' and t.jam_pulang is null and t.tanggal < v_hari))
       and (v_k is null or t.nama ilike '%'||v_k||'%' or t.asal ilike '%'||v_k||'%' or coalesce(t.bertemu,'') ilike '%'||v_k||'%' or coalesce(t.keperluan,'') ilike '%'||v_k||'%')
  ), halaman as (
    select t.id, t.tanggal, t.urut, t.nama, t.asal, t.kategori, t.tujuan, t.keperluan, t.bertemu, t.jumlah, t.telepon, t.sumber, t.dicatat_nama,
           t.jam_datang, t.jam_pulang, t.ditemui_pada,
           (t.jam_pulang is null and t.tanggal < v_hari) as tak_pulang,
           exists (select 1 from storage.objects o where o.bucket_id = 'foto-tamu' and o.name = t.npsn || '/' || t.id || '.jpg') as ada_foto
      from pilih t order by t.jam_datang desc offset (v_hal-1)*v_ukuran limit v_ukuran)
  select (select count(*) from pilih), (select coalesce(jsonb_agg(to_jsonb(x) order by x.jam_datang desc), '[]'::jsonb) from halaman x)
    into v_total, v_baris;
  return jsonb_build_object('total', v_total, 'baris', v_baris, 'dari', v_dari, 'sampai', v_sampai);
end $$;

-- Rekap: tambah jumlah kunjungan yang tidak tercatat pulang.
create or replace function public.tamu_rekap(p_dari date, p_sampai date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_npsn text := private.npsn_saya(); v_hari date := (now() at time zone 'Asia/Jakarta')::date;
begin
  if not private.punya_izin('tamu.baca_semua') then raise exception 'Anda tidak berwenang melihat rekap.'; end if;
  if p_dari is null or p_sampai is null or p_sampai < p_dari or p_sampai - p_dari > 400 then raise exception 'Rentang tanggal tidak valid (maksimal 400 hari).'; end if;
  return jsonb_build_object(
    'kunjungan', (select count(*) from public.tamu_kunjungan where npsn = v_npsn and tanggal between p_dari and p_sampai),
    'orang', (select coalesce(sum(jumlah),0) from public.tamu_kunjungan where npsn = v_npsn and tanggal between p_dari and p_sampai),
    'tak_pulang', (select count(*) from public.tamu_kunjungan where npsn = v_npsn and tanggal between p_dari and p_sampai and tanggal < v_hari and jam_pulang is null),
    'per_kategori', (select coalesce(jsonb_agg(jsonb_build_object('kunci', kategori, 'n', n) order by n desc), '[]'::jsonb)
                       from (select kategori, count(*) n from public.tamu_kunjungan where npsn = v_npsn and tanggal between p_dari and p_sampai group by 1) a),
    'per_tujuan', (select coalesce(jsonb_agg(jsonb_build_object('kunci', tujuan, 'n', n) order by n desc), '[]'::jsonb)
                     from (select tujuan, count(*) n from public.tamu_kunjungan where npsn = v_npsn and tanggal between p_dari and p_sampai group by 1) a),
    'per_asal', (select coalesce(jsonb_agg(jsonb_build_object('kunci', asal, 'n', n) order by n desc), '[]'::jsonb)
                   from (select initcap(lower(btrim(asal))) asal, count(*) n from public.tamu_kunjungan where npsn = v_npsn and tanggal between p_dari and p_sampai group by 1 order by 2 desc limit 15) a),
    'per_hari', (select coalesce(jsonb_agg(jsonb_build_object('kunci', tanggal, 'n', n) order by tanggal), '[]'::jsonb)
                   from (select tanggal, count(*) n from public.tamu_kunjungan where npsn = v_npsn and tanggal between p_dari and p_sampai group by 1) a));
end $$;

-- Foto tamu.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('foto-tamu', 'foto-tamu', false, 307200, array['image/jpeg'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Menulis: hanya untuk kunjungan yang baru dibuat (15 menit).
-- Ada di skema public agar dapat dievaluasi untuk anon; hanya mengembalikan ya/tidak untuk id acak yang harus sudah diketahui. Anon hanya untuk isian mandiri; petugas dengan izin tamu.catat.
create or replace function public.tamu_foto_boleh_unggah(p_nama text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_nama ~ '^[0-9]+/[0-9a-f-]{36}\.jpg$'
     and exists (
       select 1 from public.tamu_kunjungan t
        where t.npsn = (storage.foldername(p_nama))[1] and t.id::text = split_part(storage.filename(p_nama), '.', 1)
          and t.jam_datang > now() - interval '15 minutes'
          and t.npsn = private.npsn_tamu_publik()
          and (t.sumber = 'mandiri' or private.punya_izin('tamu.catat')))
$$;

-- Membaca: pemegang tamu.baca_semua, petugas tamu.catat untuk tamu hari ini, dan PTK yang dituju.
create or replace function private.tamu_foto_baca(p_nama text) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.tamu_kunjungan t
     where t.npsn = private.npsn_saya() and t.npsn || '/' || t.id || '.jpg' = p_nama
       and (private.punya_izin('tamu.baca_semua')
            or (private.punya_izin('tamu.catat') and t.tanggal = (now() at time zone 'Asia/Jakarta')::date)
            or (t.bertemu_ptk_id is not null and t.bertemu_ptk_id = private.ptk_id_saya())))
$$;

-- Menghapus: pemegang tamu.baca_semua atau super admin, hanya foto yang lebih tua dari 90 hari.
create or replace function private.tamu_foto_hapus(p_nama text, p_dibuat timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select (private.punya_izin('tamu.baca_semua') or private.adalah_super())
     and (storage.foldername(p_nama))[1] = private.npsn_saya()
     and p_dibuat < now() - interval '90 days'
$$;

drop policy if exists tamu_foto_tulis on storage.objects;
create policy tamu_foto_tulis on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'foto-tamu' and (select public.tamu_foto_boleh_unggah(name)));
drop policy if exists tamu_foto_baca on storage.objects;
create policy tamu_foto_baca on storage.objects for select to authenticated
  using (bucket_id = 'foto-tamu' and (select private.tamu_foto_baca(name)));
drop policy if exists tamu_foto_hapus on storage.objects;
create policy tamu_foto_hapus on storage.objects for delete to authenticated
  using (bucket_id = 'foto-tamu' and (select private.tamu_foto_hapus(name, created_at)));

-- Daftar foto yang sudah lewat 90 hari, untuk dibersihkan dari portal (Storage API) oleh pemegang tamu.baca_semua.
create or replace function public.tamu_foto_kedaluwarsa() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(o.name), '{}') from (
    select name from storage.objects
     where bucket_id = 'foto-tamu' and (storage.foldername(name))[1] = private.npsn_saya()
       and created_at < now() - interval '90 days'
       and (private.punya_izin('tamu.baca_semua') or private.adalah_super())
     limit 500) o
$$;

do $do$
declare f text;
begin
  foreach f in array array[
    'public.tamu_catat(text,text,text,text,text,text,int,text,uuid)', 'public.tamu_tujuan()', 'public.tamu_untuk_saya()',
    'public.tamu_ditemui(uuid)', 'public.tamu_daftar(date,date,text,text,int,int)', 'public.tamu_rekap(date,date)',
    'public.tamu_foto_kedaluwarsa()'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array[
    'public.tamu_isi_mandiri(text,text,text,text,text,text,text,int,text,text,uuid)', 'public.tamu_tujuan_publik(text)',
    'public.tamu_pulang_mandiri(uuid,uuid)'] loop
    execute format('revoke execute on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated', f);
  end loop;
  -- Fungsi pemeriksa policy storage. Pemeriksa unggah ada di skema public karena dipakai anon (anon tidak punya akses ke skema private).
  grant execute on function public.tamu_foto_boleh_unggah(text) to anon, authenticated;
  grant execute on function private.tamu_foto_baca(text) to authenticated;
  grant execute on function private.tamu_foto_hapus(text, timestamptz) to authenticated;
end $do$;

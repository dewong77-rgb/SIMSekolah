-- SPMI bagian E: peran sesuai SK tim dan akses tulis sesuai tugas masing-masing PTK.
-- - Jabatan baru Koordinator SPMI (koordinator tim pengembang, koordinator tim monev): tulis penuh tanpa hapus.
-- - Anggota SPMI hanya menulis yang menjadi tanggungannya: indikator dan capaian standar yang ia pegang,
--   serta program, bukti, dan evaluasi program yang ia pimpin.
-- - Peran dalam tim mengikuti SK: penanggung jawab, pengarah, ketua, sekretaris, koordinator, anggota.

insert into public.jabatan (kode, nama, kelompok, lingkup, induk_kode, urutan, tampil_publik, satu_pemegang, bagan) values
  ('koordinator_spmi', 'Koordinator Tim SPMI', 'Penjaminan mutu', 'sekolah', 'ketua_spmi', 61, true, false, true)
on conflict (kode) do nothing;
update public.jabatan set urutan = 62 where kode = 'anggota_spmi' and urutan = 61;

insert into public.izin (kode, nama, bidang) values
  ('spmi.koordinasi', 'Mengoordinasikan seluruh isian SPMI (tanpa menghapus)', 'Penjaminan mutu')
on conflict (kode) do nothing;
insert into public.jabatan_izin (jabatan_kode, izin_kode) values
  ('koordinator_spmi', 'spmi.koordinasi'), ('koordinator_spmi', 'spmi.catat'), ('koordinator_spmi', 'spmi.lihat')
on conflict do nothing;

-- Penanggung jawab standar sebagai PTK (teks lama tetap ada untuk keterangan).
alter table public.spmi_standar add column if not exists pj_ptk_id uuid references public.ptk(id) on delete set null;

-- Peran dan kelompok tim sesuai SK.
alter table public.spmi_tim drop constraint if exists spmi_tim_peran_check;
alter table public.spmi_tim add constraint spmi_tim_peran_check check (peran in
  ('penanggung_jawab','pengarah','ketua','sekretaris','koordinator_pengembang','koordinator_monev','anggota'));
alter table public.spmi_tim add column if not exists kelompok text
  check (kelompok is null or kelompok in ('pengembang','monev','dokumentasi'));
alter table public.spmi_tim add column if not exists jabatan_sekolah text;
alter table public.spmi_tim add column if not exists urutan int not null default 100;

-- Fungsi bantu ------------------------------------------------------------------------------
create or replace function private.spmi_penuh() returns boolean
language sql stable security definer set search_path = '' as $fn$
  select auth.uid() is not null and (private.punya_izin('spmi.kelola', null) or private.punya_izin('spmi.koordinasi', null))
$fn$;

create or replace function private.spmi_pj_standar(p_standar uuid) returns boolean
language sql stable security definer set search_path = '' as $fn$
  select private.punya_izin('spmi.catat', null) and exists (
    select 1 from public.spmi_standar s where s.id = p_standar and s.pj_ptk_id = private.ptk_id_saya())
$fn$;

create or replace function private.spmi_pj_indikator(p_indikator uuid) returns boolean
language sql stable security definer set search_path = '' as $fn$
  select exists (select 1 from public.spmi_indikator i where i.id = p_indikator and private.spmi_pj_standar(i.standar_id))
$fn$;

create or replace function private.spmi_pj_program(p_program uuid) returns boolean
language sql stable security definer set search_path = '' as $fn$
  select private.punya_izin('spmi.catat', null) and exists (
    select 1 from public.spmi_program p where p.id = p_program and p.pj_ptk_id = private.ptk_id_saya())
$fn$;

revoke all on function private.spmi_penuh(), private.spmi_pj_standar(uuid), private.spmi_pj_indikator(uuid), private.spmi_pj_program(uuid) from public, anon;
grant execute on function private.spmi_penuh(), private.spmi_pj_standar(uuid), private.spmi_pj_indikator(uuid), private.spmi_pj_program(uuid) to authenticated;

-- Izin yang dikirim ke halaman: tambah 'koordinasi' dan id PTK pengguna.
create or replace function public.spmi_izin() returns text[]
language sql stable security definer set search_path = '' as $fn$
  select coalesce(array_remove(array[
    case when private.punya_izin('spmi.kelola', null) then 'kelola' end,
    case when private.spmi_penuh() then 'koordinasi' end,
    case when private.spmi_boleh_tulis() then 'catat' end,
    case when private.spmi_boleh_lihat() then 'lihat' end,
    case when private.ptk_id_saya() is not null then 'ptk:' || private.ptk_id_saya()::text end
  ], null), array[]::text[])
  where auth.uid() is not null
$fn$;

-- Kebijakan tulis baru. Baca tidak berubah. -------------------------------------------------
-- Standar: ketua saja.
drop policy if exists spmi_standar_tambah on public.spmi_standar;
drop policy if exists spmi_standar_ubah on public.spmi_standar;
create policy spmi_standar_tambah on public.spmi_standar for insert to authenticated
  with check ((select private.punya_izin('spmi.kelola', null)) and npsn = (select private.npsn_saya()));
create policy spmi_standar_ubah on public.spmi_standar for update to authenticated
  using ((select private.punya_izin('spmi.kelola', null)) and npsn = (select private.npsn_saya()))
  with check ((select private.punya_izin('spmi.kelola', null)) and npsn = (select private.npsn_saya()));

-- Indikator: ketua, koordinator, atau PJ standarnya.
drop policy if exists spmi_indikator_tambah on public.spmi_indikator;
drop policy if exists spmi_indikator_ubah on public.spmi_indikator;
create policy spmi_indikator_tambah on public.spmi_indikator for insert to authenticated
  with check (((select private.spmi_penuh()) or private.spmi_pj_standar(standar_id)) and npsn = (select private.npsn_saya()));
create policy spmi_indikator_ubah on public.spmi_indikator for update to authenticated
  using (((select private.spmi_penuh()) or private.spmi_pj_standar(standar_id)) and npsn = (select private.npsn_saya()))
  with check (((select private.spmi_penuh()) or private.spmi_pj_standar(standar_id)) and npsn = (select private.npsn_saya()));

-- Capaian: ketua, koordinator, atau PJ standar indikatornya.
drop policy if exists spmi_capaian_tambah on public.spmi_capaian;
drop policy if exists spmi_capaian_ubah on public.spmi_capaian;
create policy spmi_capaian_tambah on public.spmi_capaian for insert to authenticated
  with check (((select private.spmi_penuh()) or private.spmi_pj_indikator(indikator_id)) and npsn = (select private.npsn_saya()));
create policy spmi_capaian_ubah on public.spmi_capaian for update to authenticated
  using (((select private.spmi_penuh()) or private.spmi_pj_indikator(indikator_id)) and npsn = (select private.npsn_saya()))
  with check (((select private.spmi_penuh()) or private.spmi_pj_indikator(indikator_id)) and npsn = (select private.npsn_saya()));

-- Dokumen, Rapor Pendidikan, masalah, evaluasi: ketua dan koordinator.
do $do$
declare t text;
begin
  foreach t in array array['spmi_dokumen','spmi_rapor','spmi_masalah','spmi_evaluasi'] loop
    execute format('drop policy if exists %I on public.%I', t || '_tambah', t);
    execute format('drop policy if exists %I on public.%I', t || '_ubah', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select private.spmi_penuh()) and npsn = (select private.npsn_saya()))', t || '_tambah', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select private.spmi_penuh()) and npsn = (select private.npsn_saya())) with check ((select private.spmi_penuh()) and npsn = (select private.npsn_saya()))', t || '_ubah', t);
  end loop;
end $do$;

-- Program: tambah oleh ketua dan koordinator; ubah juga oleh PJ program (PJ tidak dapat memindahkan program ke orang lain).
drop policy if exists spmi_program_tambah on public.spmi_program;
drop policy if exists spmi_program_ubah on public.spmi_program;
create policy spmi_program_tambah on public.spmi_program for insert to authenticated
  with check ((select private.spmi_penuh()) and npsn = (select private.npsn_saya()));
create policy spmi_program_ubah on public.spmi_program for update to authenticated
  using (((select private.spmi_penuh()) or (pj_ptk_id = (select private.ptk_id_saya()) and (select private.punya_izin('spmi.catat', null)))) and npsn = (select private.npsn_saya()))
  with check (((select private.spmi_penuh()) or (pj_ptk_id = (select private.ptk_id_saya()) and (select private.punya_izin('spmi.catat', null)))) and npsn = (select private.npsn_saya()));

-- Bukti: ketua, koordinator, atau PJ programnya.
drop policy if exists spmi_bukti_tambah on public.spmi_bukti;
drop policy if exists spmi_bukti_ubah on public.spmi_bukti;
create policy spmi_bukti_tambah on public.spmi_bukti for insert to authenticated
  with check (((select private.spmi_penuh()) or private.spmi_pj_program(program_id)) and npsn = (select private.npsn_saya()));
create policy spmi_bukti_ubah on public.spmi_bukti for update to authenticated
  using (((select private.spmi_penuh()) or private.spmi_pj_program(program_id)) and npsn = (select private.npsn_saya()))
  with check (((select private.spmi_penuh()) or private.spmi_pj_program(program_id)) and npsn = (select private.npsn_saya()));

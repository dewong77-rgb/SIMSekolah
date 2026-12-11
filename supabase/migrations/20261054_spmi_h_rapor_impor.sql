-- Paket H: impor berkas Rapor Pendidikan (PBD .xlsx) ke SPMI.
-- spmi_rapor diperluas agar memuat isi laporan lengkap; rekomendasi prioritas disimpan terpisah;
-- satu RPC mengganti isi satu tahun sekaligus (upsert per kode, rujukan masalah tetap terjaga).

alter table public.spmi_rapor
  add column if not exists induk text,                 -- kode indikator utama (A.1 untuk A.1.3)
  add column if not exists level smallint,             -- 1 indikator utama, 2 subindikator
  add column if not exists urutan int,
  add column if not exists label text,                 -- label capaian apa adanya
  add column if not exists definisi text,
  add column if not exists definisi_capaian text,
  add column if not exists satuan text check (satuan is null or satuan in ('%')),
  add column if not exists rentang text,               -- 2021 memakai skala 1-3
  add column if not exists nilai_lalu numeric,
  add column if not exists peringkat_provinsi text,
  add column if not exists peringkat_nasional text,
  add column if not exists sumber text,
  add column if not exists rincian jsonb,              -- proporsi kemampuan: [{label,nilai,lalu}]
  add column if not exists pembanding jsonb;           -- 2021: {serupa,kabkota,provinsi,nasional}

create table if not exists public.spmi_rapor_rekomendasi (
  id uuid primary key default gen_random_uuid(),
  npsn text not null default private.npsn_saya(),
  tahun int not null check (tahun between 2020 and 2100),
  nomor int not null,
  indikator_kode text,
  indikator_nama text not null,
  capaian text,
  skor numeric,
  akar_utama text,
  akar_kode text,
  akar_nama text,
  kegiatan text,
  inspirasi text,
  tautan text,
  arkas text,
  unique (npsn, tahun, nomor)
);

create table if not exists public.spmi_rapor_impor (
  npsn text not null default private.npsn_saya(),
  tahun int not null check (tahun between 2020 and 2100),
  berkas_nama text,
  diperbarui text,                                     -- "Laporan diperbarui ..." dari berkas
  jumlah_indikator int not null default 0,
  jumlah_rekomendasi int not null default 0,
  oleh uuid default auth.uid(),
  pada timestamptz not null default now(),
  primary key (npsn, tahun)
);

alter table public.spmi_rapor_rekomendasi enable row level security;
alter table public.spmi_rapor_impor enable row level security;
create policy spmi_rapor_rekomendasi_baca on public.spmi_rapor_rekomendasi for select to authenticated
  using ((select private.spmi_boleh_lihat()) and npsn = (select private.npsn_saya()));
create policy spmi_rapor_impor_baca on public.spmi_rapor_impor for select to authenticated
  using ((select private.spmi_boleh_lihat()) and npsn = (select private.npsn_saya()));
-- Tulis hanya lewat RPC di bawah.

create or replace function public.spmi_impor_rapor(p_tahun int, p_indikator jsonb, p_rekomendasi jsonb,
  p_berkas_nama text default null, p_diperbarui text default null)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  v_npsn text := private.npsn_saya();
  v_ind int; v_rek int; v_hapus int; v_tahan int;
begin
  if not private.spmi_penuh() then raise exception 'Hanya ketua atau koordinator SPMI yang boleh mengimpor Rapor Pendidikan.'; end if;
  if v_npsn is null then raise exception 'Akun belum terhubung ke sekolah.'; end if;
  if p_tahun is null or p_tahun not between 2020 and 2100 then raise exception 'Tahun rapor tidak sah.'; end if;
  if jsonb_typeof(p_indikator) <> 'array' or jsonb_array_length(p_indikator) = 0 then raise exception 'Tidak ada indikator yang terbaca.'; end if;

  insert into public.spmi_rapor as r (npsn, tahun, kode, nama, nilai, kategori, perubahan, induk, level, urutan, label, definisi,
    definisi_capaian, satuan, rentang, nilai_lalu, peringkat_provinsi, peringkat_nasional, sumber, rincian, pembanding)
  select v_npsn, p_tahun, x.kode, x.nama, x.nilai,
         case when x.kategori in ('baik','sedang','kurang') then x.kategori end,
         x.perubahan, x.induk, x.level, x.urutan, x.label, x.definisi, x.definisi_capaian,
         case when x.satuan = '%' then '%' end, x.rentang, x.nilai_lalu, x.peringkat_provinsi, x.peringkat_nasional,
         x.sumber, x.rincian, x.pembanding
  from jsonb_to_recordset(p_indikator) as x(kode text, nama text, nilai numeric, kategori text, perubahan numeric, induk text,
       level smallint, urutan int, label text, definisi text, definisi_capaian text, satuan text, rentang text, nilai_lalu numeric,
       peringkat_provinsi text, peringkat_nasional text, sumber text, rincian jsonb, pembanding jsonb)
  where coalesce(trim(x.kode), '') <> '' and coalesce(trim(x.nama), '') <> ''
  on conflict (npsn, tahun, kode) do update set
    nama = excluded.nama, nilai = excluded.nilai, kategori = excluded.kategori, perubahan = excluded.perubahan,
    induk = excluded.induk, level = excluded.level, urutan = excluded.urutan, label = excluded.label,
    definisi = excluded.definisi, definisi_capaian = excluded.definisi_capaian, satuan = excluded.satuan,
    rentang = excluded.rentang, nilai_lalu = excluded.nilai_lalu, peringkat_provinsi = excluded.peringkat_provinsi,
    peringkat_nasional = excluded.peringkat_nasional, sumber = excluded.sumber, rincian = excluded.rincian,
    pembanding = excluded.pembanding;
  get diagnostics v_ind = row_count;

  -- Kode lama yang tidak ada lagi di berkas: hapus, kecuali sudah dirujuk masalah SPMI.
  with sisa as (
    select r.id from public.spmi_rapor r
    where r.npsn = v_npsn and r.tahun = p_tahun
      and r.kode not in (select x->>'kode' from jsonb_array_elements(p_indikator) x)
  )
  select count(*) filter (where exists (select 1 from public.spmi_masalah m where m.rapor_id = s.id)) into v_tahan from sisa s;
  delete from public.spmi_rapor r
  where r.npsn = v_npsn and r.tahun = p_tahun
    and r.kode not in (select x->>'kode' from jsonb_array_elements(p_indikator) x)
    and not exists (select 1 from public.spmi_masalah m where m.rapor_id = r.id);
  get diagnostics v_hapus = row_count;

  delete from public.spmi_rapor_rekomendasi where npsn = v_npsn and tahun = p_tahun;
  insert into public.spmi_rapor_rekomendasi (npsn, tahun, nomor, indikator_kode, indikator_nama, capaian, skor, akar_utama,
    akar_kode, akar_nama, kegiatan, inspirasi, tautan, arkas)
  select v_npsn, p_tahun, x.nomor, x.indikator_kode, x.indikator_nama, x.capaian, x.skor, x.akar_utama, x.akar_kode,
         x.akar_nama, left(x.kegiatan, 8000), left(x.inspirasi, 8000), left(x.tautan, 1000), left(x.arkas, 8000)
  from jsonb_to_recordset(coalesce(p_rekomendasi, '[]'::jsonb)) as x(nomor int, indikator_kode text, indikator_nama text,
       capaian text, skor numeric, akar_utama text, akar_kode text, akar_nama text, kegiatan text, inspirasi text, tautan text, arkas text)
  where x.nomor is not null and coalesce(trim(x.indikator_nama), '') <> ''
  on conflict (npsn, tahun, nomor) do nothing;
  get diagnostics v_rek = row_count;

  insert into public.spmi_rapor_impor (npsn, tahun, berkas_nama, diperbarui, jumlah_indikator, jumlah_rekomendasi, oleh, pada)
  values (v_npsn, p_tahun, left(p_berkas_nama, 300), left(p_diperbarui, 100), v_ind, v_rek, auth.uid(), now())
  on conflict (npsn, tahun) do update set berkas_nama = excluded.berkas_nama, diperbarui = excluded.diperbarui,
    jumlah_indikator = excluded.jumlah_indikator, jumlah_rekomendasi = excluded.jumlah_rekomendasi, oleh = excluded.oleh, pada = now();

  return jsonb_build_object('indikator', v_ind, 'rekomendasi', v_rek, 'dihapus', v_hapus, 'ditahan', v_tahan);
end $fn$;

revoke all on function public.spmi_impor_rapor(int, jsonb, jsonb, text, text) from public, anon;
grant execute on function public.spmi_impor_rapor(int, jsonb, jsonb, text, text) to authenticated;

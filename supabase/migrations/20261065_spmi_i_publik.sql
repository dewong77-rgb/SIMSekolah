-- SPMI bagian I: ringkasan penjaminan mutu untuk situs publik (/mutu).
-- Hanya data yang layak konsumsi publik, lewat satu fungsi security definer untuk anon. Tabel SPMI tetap tertutup RLS.
-- Ditampilkan: siklus dan tahap berjalan, standar + jumlah target, program (PJ hanya berupa jabatan), kemajuan agregat,
-- kategori Rapor Pendidikan per dimensi (jumlah baik/sedang/kurang, tanpa skor), pimpinan tim, dokumen final bertanda publik.
-- Tidak ditampilkan: skor/rekomendasi Rapor per butir, masalah, data pribadi PTK, draf, bukti, evaluasi, anggaran.

alter table public.spmi_dokumen add column if not exists tampil_publik boolean not null default false;

-- Penanda publik hanya diatur ketua/koordinator, dan hanya untuk dokumen final. Dokumen yang keluar dari final otomatis ditarik.
create or replace function private.spmi_dokumen_jaga_publik() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.tampil_publik is distinct from (case when tg_op = 'INSERT' then false else old.tampil_publik end)
     and not private.spmi_penuh() then
    raise exception 'Hanya ketua atau koordinator SPMI yang dapat menerbitkan dokumen ke situs publik.' using errcode = '42501';
  end if;
  if new.status <> 'final' or new.diarsipkan then
    new.tampil_publik := false;
  end if;
  return new;
end $$;
drop trigger if exists spmi_dokumen_jaga_publik on public.spmi_dokumen;
create trigger spmi_dokumen_jaga_publik before insert or update on public.spmi_dokumen
  for each row execute function private.spmi_dokumen_jaga_publik();

create or replace function public.spmi_publik() returns jsonb
language sql stable security definer set search_path = '' as $$
  with s as (
    select * from public.spmi_siklus order by tahun_ajaran desc limit 1
  ), prog as (
    select p.* from public.spmi_program p join s on p.siklus_id = s.id where p.status <> 'batal'
  ), dok as (
    select d.* from public.spmi_dokumen d join s on d.siklus_id = s.id where not d.diarsipkan
  ), rap as (
    select r.tahun, left(r.kode, 1) as dimensi,
           count(*) filter (where r.kategori = 'baik') as baik,
           count(*) filter (where r.kategori = 'sedang') as sedang,
           count(*) filter (where r.kategori = 'kurang') as kurang
      from public.spmi_rapor r
     where r.level = 1 and r.kategori is not null and r.npsn = (select npsn from s)
     group by 1, 2
    having count(*) >= 3  -- dimensi dengan 1-2 indikator sama saja membuka kategori per butir
  )
  select case when not exists (select 1 from s) then null else jsonb_build_object(
    'siklus', (select jsonb_build_object('tahun_ajaran', s.tahun_ajaran, 'tahap', s.tahap, 'mulai', s.mulai, 'selesai', s.selesai,
                 'fokus', s.fokus, 'tujuan', s.tujuan, 'sk_nomor', s.sk_nomor) from s),
    'standar', (select coalesce(jsonb_agg(jsonb_build_object('kode', st.kode, 'nama', st.nama, 'uraian', st.uraian,
                   'target', (select count(*) from public.spmi_indikator i where i.standar_id = st.id and i.aktif))
                   order by st.urutan, st.kode), '[]'::jsonb)
                  from public.spmi_standar st where st.aktif and st.npsn = (select npsn from s)),
    'program', (select coalesce(jsonb_agg(jsonb_build_object('nama', p.nama, 'tahap', p.tahap, 'tw_mulai', p.tw_mulai,
                   'tw_selesai', p.tw_selesai, 'status', p.status, 'target_output', p.target_output,
                   -- PJ ditampilkan sebagai label jabatan (mis. "Waka Hubin"); disembunyikan bila memuat nama PTK.
                   'pj', case when k.nama is not null and position(lower(btrim(k.nama)) in lower(p.pj_nama)) > 0 then null else p.pj_nama end)
                   order by p.urutan, p.nama), '[]'::jsonb)
                  from prog p left join public.ptk k on k.id = p.pj_ptk_id),
    'kemajuan', jsonb_build_object(
       'program', (select count(*) from prog),
       'program_berjalan', (select count(*) from prog where status = 'berjalan'),
       'program_selesai', (select count(*) from prog where status = 'selesai'),
       'dokumen', (select count(*) from dok),
       'dokumen_final', (select count(*) from dok where status = 'final')),
    'rapor', (select coalesce(jsonb_agg(jsonb_build_object('tahun', tahun, 'dimensi', dimensi, 'baik', baik, 'sedang', sedang, 'kurang', kurang)
                 order by tahun, dimensi), '[]'::jsonb) from rap),
    'tim', jsonb_build_object(
       'pimpinan', (select coalesce(jsonb_agg(jsonb_build_object('nama', t.nama, 'peran', t.peran, 'jabatan', t.jabatan_sekolah) order by t.urutan), '[]'::jsonb)
                      from public.spmi_tim t join s on t.siklus_id = s.id
                     where t.peran in ('penanggung_jawab','pengarah','ketua','sekretaris','koordinator_pengembang','koordinator_monev')),
       'unsur', (select coalesce(jsonb_object_agg(u.unsur, u.n), '{}'::jsonb)
                   from (select t.unsur, count(*) n from public.spmi_tim t join s on t.siklus_id = s.id group by 1) u),
       'jumlah', (select count(*) from public.spmi_tim t join s on t.siklus_id = s.id)),
    'dokumen', (select coalesce(jsonb_agg(jsonb_build_object('judul', d.judul, 'jenis', d.jenis, 'nomor', d.nomor, 'tahun', d.tahun,
                   'tautan', d.tautan) order by d.urutan, d.judul), '[]'::jsonb)
                  from dok d where d.status = 'final' and d.tampil_publik)
  ) end
$$;
revoke all on function public.spmi_publik() from public;
grant execute on function public.spmi_publik() to anon, authenticated;

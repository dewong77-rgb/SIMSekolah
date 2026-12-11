-- SPMI bagian D: tahap memetakan (masalah dan akar masalah), merencanakan dan melaksanakan
-- (program peningkatan mutu dan bukti pelaksanaan), mengevaluasi dan mengendalikan
-- (evaluasi program dan keputusan tindak lanjut), serta ringkasan untuk dasbor Ketua SPMI.

create table if not exists public.spmi_masalah (
  id uuid primary key default gen_random_uuid(),
  npsn text not null default private.npsn_saya(),
  siklus_id uuid not null references public.spmi_siklus(id) on delete cascade,
  indikator_id uuid references public.spmi_indikator(id) on delete set null,
  rapor_id uuid references public.spmi_rapor(id) on delete set null,
  judul text not null,
  kesenjangan text,
  akar_masalah text,
  prioritas int not null default 3 check (prioritas between 1 and 5),
  dibuat_pada timestamptz not null default now(),
  diubah_pada timestamptz not null default now()
);
create index if not exists spmi_masalah_siklus_idx on public.spmi_masalah (siklus_id);

create table if not exists public.spmi_program (
  id uuid primary key default gen_random_uuid(),
  npsn text not null default private.npsn_saya(),
  siklus_id uuid not null references public.spmi_siklus(id) on delete cascade,
  masalah_id uuid references public.spmi_masalah(id) on delete set null,
  nama text not null,
  tujuan text,
  kegiatan text,
  pj_ptk_id uuid references public.ptk(id) on delete set null,
  pj_nama text,
  mulai date,
  selesai date,
  anggaran numeric check (anggaran is null or anggaran >= 0),
  sumber_dana text,
  indikator_keberhasilan text,
  progres int not null default 0 check (progres between 0 and 100),
  status text not null default 'rencana' check (status in ('rencana','berjalan','selesai','tertunda','batal')),
  dibuat_pada timestamptz not null default now(),
  diubah_pada timestamptz not null default now(),
  check (selesai is null or mulai is null or selesai >= mulai)
);
create index if not exists spmi_program_siklus_idx on public.spmi_program (siklus_id);
create index if not exists spmi_program_masalah_idx on public.spmi_program (masalah_id);

create table if not exists public.spmi_bukti (
  id uuid primary key default gen_random_uuid(),
  npsn text not null default private.npsn_saya(),
  program_id uuid not null references public.spmi_program(id) on delete cascade,
  tanggal date not null default current_date,
  uraian text not null,
  tautan text check (tautan is null or tautan ~* '^https://\S+$'),
  dicatat_oleh uuid default auth.uid(),
  dibuat_pada timestamptz not null default now()
);
create index if not exists spmi_bukti_program_idx on public.spmi_bukti (program_id);

-- Satu evaluasi per program. Bagian keputusan adalah tahap mengendalikan.
create table if not exists public.spmi_evaluasi (
  id uuid primary key default gen_random_uuid(),
  npsn text not null default private.npsn_saya(),
  program_id uuid not null unique references public.spmi_program(id) on delete cascade,
  kondisi_awal text,
  kondisi_akhir text,
  ketercapaian text check (ketercapaian is null or ketercapaian in ('tercapai','sebagian','belum')),
  hambatan text,
  pembelajaran text,
  keputusan text check (keputusan is null or keputusan in ('korektif','preventif','pemeliharaan')),
  tindak_lanjut text,
  bawa_ke_siklus_berikut boolean not null default false,
  diubah_pada timestamptz not null default now()
);

create trigger spmi_masalah_sentuh before update on public.spmi_masalah for each row execute function private.spmi_sentuh();
create trigger spmi_program_sentuh before update on public.spmi_program for each row execute function private.spmi_sentuh();
create trigger spmi_evaluasi_sentuh before update on public.spmi_evaluasi for each row execute function private.spmi_sentuh();

alter table public.spmi_masalah enable row level security;
alter table public.spmi_program enable row level security;
alter table public.spmi_bukti enable row level security;
alter table public.spmi_evaluasi enable row level security;

do $do$
declare t text;
begin
  foreach t in array array['spmi_masalah','spmi_program','spmi_bukti','spmi_evaluasi'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select private.spmi_boleh_lihat()) and npsn = (select private.npsn_saya()))', t || '_baca', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select private.spmi_boleh_tulis()) and npsn = (select private.npsn_saya()))', t || '_tambah', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select private.spmi_boleh_tulis()) and npsn = (select private.npsn_saya())) with check ((select private.spmi_boleh_tulis()) and npsn = (select private.npsn_saya()))', t || '_ubah', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select private.punya_izin(''spmi.kelola'', null)) and npsn = (select private.npsn_saya()))', t || '_hapus', t);
  end loop;
end $do$;

-- Ringkasan satu siklus untuk dasbor.
create or replace function public.spmi_ringkasan(p_siklus uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $fn$
declare v_npsn text := private.npsn_saya(); v jsonb;
begin
  if not private.spmi_boleh_lihat() then
    raise exception 'Tidak berwenang.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.spmi_siklus s where s.id = p_siklus and s.npsn = v_npsn) then
    raise exception 'Siklus tidak ditemukan.' using errcode = 'P0002';
  end if;

  with ind as (
    select i.id, i.target_angka, i.arah, c.nilai_awal, c.nilai_akhir,
           coalesce(c.nilai_akhir, c.nilai_awal) as nilai
      from public.spmi_indikator i
      join public.spmi_standar s on s.id = i.standar_id and s.aktif
      left join public.spmi_capaian c on c.indikator_id = i.id and c.siklus_id = p_siklus
     where i.npsn = v_npsn and i.aktif
  ), tim as (
    select unsur from public.spmi_tim where siklus_id = p_siklus
  ), prog as (
    select p.*, exists (select 1 from public.spmi_evaluasi e where e.program_id = p.id and e.ketercapaian is not null) as dievaluasi,
           exists (select 1 from public.spmi_evaluasi e where e.program_id = p.id and e.keputusan is not null) as dikendalikan
      from public.spmi_program p where p.siklus_id = p_siklus
  )
  select jsonb_build_object(
    'indikator', (select count(*) from ind),
    'target_angka', (select count(*) from ind where target_angka is not null),
    'terisi', (select count(*) from ind where nilai is not null),
    'tercapai', (select count(*) from ind where nilai is not null and target_angka is not null
                  and ((arah = 'naik' and nilai >= target_angka) or (arah = 'turun' and nilai <= target_angka))),
    'belum_tercapai', (select count(*) from ind where nilai is not null and target_angka is not null
                  and not ((arah = 'naik' and nilai >= target_angka) or (arah = 'turun' and nilai <= target_angka))),
    'tim', (select count(*) from tim),
    'tim_pimpinan', (select count(*) from tim where unsur = 'pimpinan'),
    'tim_pendidik', (select count(*) from tim where unsur = 'pendidik'),
    'tim_komite', (select count(*) from tim where unsur = 'komite'),
    'masalah', (select count(*) from public.spmi_masalah m where m.siklus_id = p_siklus),
    'masalah_tanpa_program', (select count(*) from public.spmi_masalah m where m.siklus_id = p_siklus
                               and not exists (select 1 from public.spmi_program p where p.masalah_id = m.id)),
    'program', (select count(*) from prog where status <> 'batal'),
    'program_berjalan', (select count(*) from prog where status = 'berjalan'),
    'program_selesai', (select count(*) from prog where status = 'selesai'),
    'program_terlambat', (select count(*) from prog where status in ('rencana','berjalan','tertunda') and selesai < current_date),
    'program_dievaluasi', (select count(*) from prog where dievaluasi),
    'program_dikendalikan', (select count(*) from prog where dikendalikan),
    'anggaran', (select coalesce(sum(anggaran), 0) from prog where status <> 'batal'),
    'bukti', (select count(*) from public.spmi_bukti b join prog on prog.id = b.program_id),
    'rapor_tahun', (select max(tahun) from public.spmi_rapor r where r.npsn = v_npsn),
    'rapor_kurang', (select count(*) from public.spmi_rapor r where r.npsn = v_npsn and r.kategori = 'kurang'
                      and r.tahun = (select max(tahun) from public.spmi_rapor r2 where r2.npsn = v_npsn))
  ) into v;
  return v;
end $fn$;
revoke all on function public.spmi_ringkasan(uuid) from public, anon;
grant execute on function public.spmi_ringkasan(uuid) to authenticated;

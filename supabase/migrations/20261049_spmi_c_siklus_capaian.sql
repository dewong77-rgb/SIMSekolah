-- SPMI bagian C: kerangka siklus Permendikdasmen 21/2026 (menetapkan, memetakan, merencanakan,
-- melaksanakan, mengevaluasi, mengendalikan), tim per siklus (wajib memuat pimpinan, pendidik, komite),
-- capaian indikator per siklus, indikator otomatis dari data SIMSekolah, dan isian Rapor Pendidikan.
-- Akses mengikuti bagian A: baca untuk pemegang izin SPMI, tulis untuk ketua dan anggota, hapus untuk ketua.

-- Siklus per tahun ajaran -----------------------------------------------------------------
create table if not exists public.spmi_siklus (
  id uuid primary key default gen_random_uuid(),
  npsn text not null default private.npsn_saya(),
  tahun_ajaran text not null check (tahun_ajaran ~ '^\d{4}/\d{4}$'),
  tahap text not null default 'menetapkan'
    check (tahap in ('menetapkan','memetakan','merencanakan','melaksanakan','mengevaluasi','mengendalikan','selesai')),
  mulai date,
  selesai date,
  sk_nomor text,
  sk_tautan text check (sk_tautan is null or sk_tautan ~* '^https://\S+$'),
  catatan text,
  dibuat_pada timestamptz not null default now(),
  diubah_pada timestamptz not null default now(),
  unique (npsn, tahun_ajaran),
  check (selesai is null or mulai is null or selesai >= mulai)
);

-- Tim penjaminan mutu per siklus. Anggota dari luar PTK (komite, orang tua, DUDI) cukup dengan nama.
create table if not exists public.spmi_tim (
  id uuid primary key default gen_random_uuid(),
  npsn text not null default private.npsn_saya(),
  siklus_id uuid not null references public.spmi_siklus(id) on delete cascade,
  ptk_id uuid references public.ptk(id) on delete set null,
  nama text not null,
  unsur text not null check (unsur in ('pimpinan','pendidik','tendik','komite','orang_tua','dudi','lainnya')),
  peran text not null default 'anggota' check (peran in ('ketua','sekretaris','anggota')),
  dibuat_pada timestamptz not null default now()
);
create index if not exists spmi_tim_siklus_idx on public.spmi_tim (siklus_id);

-- Indikator: target angka, arah, dan kaitan ke hitungan otomatis --------------------------
alter table public.spmi_indikator add column if not exists target_angka numeric;
alter table public.spmi_indikator add column if not exists arah text not null default 'naik' check (arah in ('naik','turun'));
alter table public.spmi_indikator add column if not exists kode_otomatis text;

-- Target bawaan yang berupa angka ikut disalin ke target_angka.
update public.spmi_indikator set target_angka = target::numeric
 where target_angka is null and target ~ '^\d+(\.\d+)?$';

-- Capaian indikator per siklus -------------------------------------------------------------
create table if not exists public.spmi_capaian (
  id uuid primary key default gen_random_uuid(),
  npsn text not null default private.npsn_saya(),
  siklus_id uuid not null references public.spmi_siklus(id) on delete cascade,
  indikator_id uuid not null references public.spmi_indikator(id) on delete cascade,
  nilai_awal numeric,
  nilai_akhir numeric,
  keterangan_awal text,
  keterangan_akhir text,
  bukti_tautan text check (bukti_tautan is null or bukti_tautan ~* '^https://\S+$'),
  catatan text,
  diubah_pada timestamptz not null default now(),
  unique (siklus_id, indikator_id)
);
create index if not exists spmi_capaian_indikator_idx on public.spmi_capaian (indikator_id);

-- Rapor Pendidikan (diisi manual dari raporpendidikan.kemendikdasmen.go.id) -------------
create table if not exists public.spmi_rapor (
  id uuid primary key default gen_random_uuid(),
  npsn text not null default private.npsn_saya(),
  tahun int not null check (tahun between 2020 and 2100),
  kode text not null,
  nama text not null,
  nilai numeric,
  kategori text check (kategori is null or kategori in ('baik','sedang','kurang')),
  perubahan numeric,
  catatan text,
  diubah_pada timestamptz not null default now(),
  unique (npsn, tahun, kode)
);

create trigger spmi_siklus_sentuh before update on public.spmi_siklus for each row execute function private.spmi_sentuh();
create trigger spmi_capaian_sentuh before update on public.spmi_capaian for each row execute function private.spmi_sentuh();
create trigger spmi_rapor_sentuh before update on public.spmi_rapor for each row execute function private.spmi_sentuh();

alter table public.spmi_siklus enable row level security;
alter table public.spmi_tim enable row level security;
alter table public.spmi_capaian enable row level security;
alter table public.spmi_rapor enable row level security;

-- Siklus dan tim: hanya ketua yang menulis. Capaian dan rapor: ketua dan anggota.
do $do$
declare t text;
begin
  foreach t in array array['spmi_siklus','spmi_tim'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select private.spmi_boleh_lihat()) and npsn = (select private.npsn_saya()))', t || '_baca', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select private.punya_izin(''spmi.kelola'', null)) and npsn = (select private.npsn_saya()))', t || '_tambah', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select private.punya_izin(''spmi.kelola'', null)) and npsn = (select private.npsn_saya())) with check ((select private.punya_izin(''spmi.kelola'', null)) and npsn = (select private.npsn_saya()))', t || '_ubah', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select private.punya_izin(''spmi.kelola'', null)) and npsn = (select private.npsn_saya()))', t || '_hapus', t);
  end loop;
  foreach t in array array['spmi_capaian','spmi_rapor'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select private.spmi_boleh_lihat()) and npsn = (select private.npsn_saya()))', t || '_baca', t);
    execute format('create policy %I on public.%I for insert to authenticated with check ((select private.spmi_boleh_tulis()) and npsn = (select private.npsn_saya()))', t || '_tambah', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select private.spmi_boleh_tulis()) and npsn = (select private.npsn_saya())) with check ((select private.spmi_boleh_tulis()) and npsn = (select private.npsn_saya()))', t || '_ubah', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select private.punya_izin(''spmi.kelola'', null)) and npsn = (select private.npsn_saya()))', t || '_hapus', t);
  end loop;
end $do$;

-- Indikator otomatis ---------------------------------------------------------------------
-- Menghitung ukuran mutu dari data yang sudah ada di SIMSekolah. Satu baris per ukuran:
-- kode, standar, nama, nilai, satuan, dasar (penjelasan pembilang/penyebut). Nilai null bila datanya belum ada.
create or replace function public.spmi_hitung_otomatis()
returns table (kode text, standar text, nama text, nilai numeric, satuan text, dasar text)
language plpgsql stable security definer set search_path = '' as $fn$
declare
  v_npsn text := private.npsn_saya();
  v_sem text := private.semester_sekarang();
  v_ta text := public.tahun_ajaran_sekarang();
  a numeric; b numeric;
begin
  if not private.spmi_boleh_lihat() then
    raise exception 'Tidak berwenang.' using errcode = '42501';
  end if;

  -- PROSES
  select count(*) filter (where k.status in ('hadir','terlambat')), count(*) into a, b
    from public.kehadiran_harian k join public.rombel r on r.id = k.rombel_id
   where r.npsn = v_npsn and r.semester_id = v_sem;
  return query select 'PROS.kehadiran_siswa', 'PROS', 'Kehadiran harian siswa semester ini',
    case when b > 0 then round(100 * a / b, 1) end, '%', format('%s hadir dari %s catatan', a, b);

  select count(distinct k.rombel_id), (select count(*) from public.rombel r2 where r2.npsn = v_npsn and r2.semester_id = v_sem and r2.jenis_rombel = 'Kelas Utama')
    into a, b
    from public.kehadiran_harian k join public.rombel r on r.id = k.rombel_id
   where r.npsn = v_npsn and r.semester_id = v_sem and r.jenis_rombel = 'Kelas Utama' and k.tanggal >= current_date - 30;
  return query select 'PROS.presensi_terisi', 'PROS', 'Rombel yang mengisi presensi harian 30 hari terakhir',
    case when b > 0 then round(100 * a / b, 1) end, '%', format('%s dari %s rombel kelas utama', a, b);

  select count(*) filter (where exists (select 1 from public.pertemuan p join public.materi m on m.pertemuan_id = p.id where p.kelas_ajar_id = ka.id)), count(*)
    into a, b from public.kelas_ajar ka where ka.npsn = v_npsn and ka.semester_id = v_sem and ka.aktif;
  return query select 'PROS.kelas_bermateri', 'PROS', 'Kelas ajar yang memiliki materi di LMS',
    case when b > 0 then round(100 * a / b, 1) end, '%', format('%s dari %s kelas ajar aktif', a, b);

  select count(*) filter (where exists (select 1 from public.jurnal_mengajar j where j.kelas_ajar_id = ka.id and not j.dihapus)), count(*)
    into a, b from public.kelas_ajar ka where ka.npsn = v_npsn and ka.semester_id = v_sem and ka.aktif;
  return query select 'PROS.jurnal_terisi', 'PROS', 'Kelas ajar dengan jurnal mengajar terisi',
    case when b > 0 then round(100 * a / b, 1) end, '%', format('%s dari %s kelas ajar aktif', a, b);

  -- PENILAIAN
  select count(*) filter (where exists (select 1 from public.asesmen s where s.kelas_ajar_id = ka.id and not coalesce(s.diarsipkan, false))), count(*)
    into a, b from public.kelas_ajar ka where ka.npsn = v_npsn and ka.semester_id = v_sem and ka.aktif;
  return query select 'PEN.kelas_berasesmen', 'PEN', 'Kelas ajar yang melaksanakan asesmen di LMS',
    case when b > 0 then round(100 * a / b, 1) end, '%', format('%s dari %s kelas ajar aktif', a, b);

  select count(*) filter (where kt.nilai is not null), count(*) into a, b
    from public.kumpul_tugas kt join public.tugas t on t.id = kt.tugas_id join public.kelas_ajar ka on ka.id = t.kelas_ajar_id
   where ka.npsn = v_npsn and ka.semester_id = v_sem and not t.dihapus;
  return query select 'PEN.tugas_dinilai', 'PEN', 'Tugas siswa yang sudah dinilai guru',
    case when b > 0 then round(100 * a / b, 1) end, '%', format('%s dari %s pengumpulan', a, b);

  -- PENDIDIK DAN TENAGA KEPENDIDIKAN
  select count(*) filter (where p.jenjang_pendidikan in ('D4','S1','S2','S3')), count(*) into a, b
    from public.ptk p where p.npsn = v_npsn and p.jenis_ptk in ('Guru','Kepala Sekolah');
  return query select 'GTK.kualifikasi', 'GTK', 'Guru berkualifikasi minimal S1/D4',
    case when b > 0 then round(100 * a / b, 1) end, '%', format('%s dari %s guru', a, b);

  select count(*) filter (where coalesce(trim(p.sertifikasi), '') not in ('', '-', 'Tidak', 'Belum')), count(*) into a, b
    from public.ptk p where p.npsn = v_npsn and p.jenis_ptk in ('Guru','Kepala Sekolah');
  return query select 'GTK.sertifikasi', 'GTK', 'Guru bersertifikat pendidik',
    case when b > 0 then round(100 * a / b, 1) end, '%', format('%s dari %s guru (data Dapodik)', a, b);

  select count(*) filter (where x.jp >= 24), count(*) into a, b
    from (select kb.ptk_id, sum(kb.jp) jp from public.kur_beban kb join public.ptk p on p.id = kb.ptk_id
           where p.npsn = v_npsn group by kb.ptk_id) x;
  return query select 'GTK.beban_24', 'GTK', 'Guru dengan beban mengajar minimal 24 JP per minggu',
    case when b > 0 then round(100 * a / b, 1) end, '%', format('%s dari %s guru yang punya pembagian tugas', a, b);

  -- SARANA DAN PRASARANA
  select coalesce(sum(s.laik), 0), coalesce(sum(s.jumlah), 0) into a, b from public.sarana s where s.npsn = v_npsn;
  return query select 'SAR.sarana_laik', 'SAR', 'Sarana dalam kondisi laik',
    case when b > 0 then round(100 * a / b, 1) end, '%', format('%s laik dari %s unit (data Dapodik)', a, b);

  -- PENGELOLAAN
  select count(*) filter (where m.tgl_selesai is null or m.tgl_selesai >= current_date), count(*) into a, b
    from public.mou_kerjasama m where m.npsn = v_npsn and not coalesce(m.diarsipkan, false);
  return query select 'KEL.mou_berlaku', 'KEL', 'MoU kemitraan DUDI yang masih berlaku',
    a, 'MoU', format('%s berlaku dari %s MoU tercatat', a, b);

  -- KOMPETENSI LULUSAN
  select count(*) filter (where exists (select 1 from public.tracer_alumni t where t.peserta_didik_id = pd.id)), count(*) into a, b
    from public.peserta_didik pd
   where pd.npsn = v_npsn and pd.status_peserta_didik = 'lulus' and pd.tanggal_keluar >= current_date - interval '3 years';
  return query select 'SKL.tracer_terisi', 'SKL', 'Lulusan tiga tahun terakhir yang terlacak',
    case when b > 0 then round(100 * a / b, 1) end, '%', format('%s dari %s lulusan', a, b);

  select count(*) filter (where t.status_utama in ('bekerja','wirausaha','kuliah','bekerja_kuliah')), count(*) into a, b
    from public.tracer_alumni t where t.npsn = v_npsn;
  return query select 'SKL.keterserapan', 'SKL', 'Lulusan terlacak yang bekerja, kuliah, atau berwirausaha',
    case when b > 0 then round(100 * a / b, 1) end, '%', format('%s dari %s lulusan terlacak', a, b);

  select count(*), null::numeric into a, b from public.prestasi_siswa p
   where p.npsn = v_npsn and p.tahun_ajaran = v_ta and p.status = 'terverifikasi' and not p.dihapus;
  return query select 'SKL.prestasi', 'SKL', 'Prestasi siswa terverifikasi tahun ajaran ini', a, 'prestasi', 'Modul kesiswaan';

  select count(*), (select count(*) from public.peserta_didik pd where pd.npsn = v_npsn and pd.status_peserta_didik = 'aktif') into a, b
    from public.pelanggaran_siswa p where p.npsn = v_npsn and p.tahun_ajaran = v_ta and p.status = 'terverifikasi' and not p.dihapus;
  return query select 'SKL.pelanggaran', 'SKL', 'Pelanggaran terverifikasi per 100 siswa aktif',
    case when b > 0 then round(100 * a / b, 1) end, 'per 100 siswa', format('%s pelanggaran, %s siswa aktif', a, b);
end $fn$;

revoke all on function public.spmi_hitung_otomatis() from public, anon;
grant execute on function public.spmi_hitung_otomatis() to authenticated;

-- Menautkan indikator bawaan ke hitungan otomatis yang paling dekat. Hanya mengisi yang masih kosong.
update public.spmi_indikator set kode_otomatis = m.kode
  from (values
    ('Presensi dan jurnal kelas terisi', 'PROS.presensi_terisi'),
    ('Modul ajar tersedia untuk setiap guru dan mata pelajaran', 'PROS.kelas_bermateri'),
    ('Asesmen formatif dan sumatif dilaksanakan dan dianalisis', 'PEN.kelas_berasesmen'),
    ('Kualifikasi dan kompetensi guru sesuai bidang', 'GTK.kualifikasi'),
    ('Lulusan terlacak (bekerja, studi lanjut, wirausaha)', 'SKL.tracer_terisi')
  ) as m(uraian, kode)
 where public.spmi_indikator.uraian = m.uraian and public.spmi_indikator.kode_otomatis is null;

-- Membuka siklus tahun ajaran berjalan bila belum ada. Ketua SPMI saja.
create or replace function public.spmi_buka_siklus(p_tahun_ajaran text default null) returns uuid
language plpgsql security definer set search_path = '' as $fn$
declare v_ta text := coalesce(p_tahun_ajaran, public.tahun_ajaran_sekarang()); v_id uuid;
begin
  if not private.punya_izin('spmi.kelola', null) then
    raise exception 'Hanya Ketua SPMI yang dapat membuka siklus.' using errcode = '42501';
  end if;
  insert into public.spmi_siklus (npsn, tahun_ajaran) values (private.npsn_saya(), v_ta)
  on conflict (npsn, tahun_ajaran) do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from public.spmi_siklus where npsn = private.npsn_saya() and tahun_ajaran = v_ta;
  end if;
  return v_id;
end $fn$;
revoke all on function public.spmi_buka_siklus(text) from public, anon;
grant execute on function public.spmi_buka_siklus(text) to authenticated;

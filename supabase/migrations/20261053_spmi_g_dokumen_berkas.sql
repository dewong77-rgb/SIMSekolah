-- SPMI G: dokumen mutu bisa diunggah (Google Drive), diketik langsung, atau disusun dari templat.
-- Dokumen terikat ke siklus, tahap, dan program. PJ program boleh mengisi dokumen programnya sendiri.

-- 1. Kolom baru dokumen
alter table public.spmi_dokumen
  add column if not exists siklus_id uuid references public.spmi_siklus(id) on delete cascade,
  add column if not exists program_id uuid references public.spmi_program(id) on delete set null,
  add column if not exists tahap text,
  add column if not exists pj_ptk_id uuid references public.ptk(id) on delete set null,
  add column if not exists status text not null default 'belum',
  add column if not exists isi text,
  add column if not exists berkas_id uuid references public.berkas(id) on delete set null,
  add column if not exists berkas_nama text,
  add column if not exists templat text,
  add column if not exists tw smallint,
  add column if not exists urutan integer not null default 100,
  add column if not exists diubah_oleh uuid;

alter table public.spmi_dokumen drop constraint if exists spmi_dokumen_jenis_check;
alter table public.spmi_dokumen add constraint spmi_dokumen_jenis_check
  check (jenis in ('kebijakan','manual','standar','formulir','laporan','lainnya','sk','rencana','instrumen','berita_acara'));
alter table public.spmi_dokumen drop constraint if exists spmi_dokumen_tahap_check;
alter table public.spmi_dokumen add constraint spmi_dokumen_tahap_check
  check (tahap is null or tahap in ('menetapkan','memetakan','merencanakan','melaksanakan','mengevaluasi','mengendalikan'));
alter table public.spmi_dokumen drop constraint if exists spmi_dokumen_status_check;
alter table public.spmi_dokumen add constraint spmi_dokumen_status_check check (status in ('belum','draf','final'));
alter table public.spmi_dokumen drop constraint if exists spmi_dokumen_isi_check;
alter table public.spmi_dokumen add constraint spmi_dokumen_isi_check check (isi is null or length(isi) <= 200000);
alter table public.spmi_dokumen drop constraint if exists spmi_dokumen_tw_check;
alter table public.spmi_dokumen add constraint spmi_dokumen_tw_check check (tw is null or tw between 1 and 4);
alter table public.spmi_dokumen drop constraint if exists spmi_dokumen_templat_check;
alter table public.spmi_dokumen add constraint spmi_dokumen_templat_check check (templat is null or templat in (
  'sk_tim','kebijakan_mutu','standar_mutu','sop','eds_peta_mutu','rencana_kerja','instrumen_monev','formulir',
  'laporan_kegiatan','laporan_monev','berita_acara','tindakan_korektif','laporan_akhir','umum'));

create index if not exists spmi_dokumen_siklus_idx on public.spmi_dokumen(siklus_id);
create index if not exists spmi_dokumen_program_idx on public.spmi_dokumen(program_id);
create index if not exists spmi_dokumen_berkas_idx on public.spmi_dokumen(berkas_id);

-- 2. Hak tulis per dokumen
create or replace function private.spmi_dok_tulis(p_dokumen uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.spmi_dokumen d
    where d.id = p_dokumen and d.npsn = private.npsn_saya()
      and (private.spmi_penuh()
           or (private.punya_izin('spmi.catat', null)
               and (d.pj_ptk_id = private.ptk_id_saya() or private.spmi_pj_program(d.program_id)))))
$$;
revoke all on function private.spmi_dok_tulis(uuid) from public, anon;
grant execute on function private.spmi_dok_tulis(uuid) to authenticated;

drop policy if exists spmi_dokumen_tambah on public.spmi_dokumen;
create policy spmi_dokumen_tambah on public.spmi_dokumen for insert to authenticated
  with check (npsn = (select private.npsn_saya())
    and ((select private.spmi_penuh()) or (program_id is not null and private.spmi_pj_program(program_id))));
drop policy if exists spmi_dokumen_ubah on public.spmi_dokumen;
create policy spmi_dokumen_ubah on public.spmi_dokumen for update to authenticated
  using (npsn = (select private.npsn_saya())
    and ((select private.spmi_penuh())
         or ((select private.punya_izin('spmi.catat', null))
             and (pj_ptk_id = (select private.ptk_id_saya()) or private.spmi_pj_program(program_id)))))
  with check (npsn = (select private.npsn_saya())
    and ((select private.spmi_penuh())
         or ((select private.punya_izin('spmi.catat', null))
             and (pj_ptk_id = (select private.ptk_id_saya()) or private.spmi_pj_program(program_id)))));

-- 3. Penjaga: anggota tidak boleh memindah dokumen, mengganti PJ, atau menetapkan final;
--    berkas yang ditautkan harus berkas SPMI milik dokumen ini.
create or replace function private.spmi_dokumen_jaga() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.berkas_id is not null and (tg_op = 'INSERT' or new.berkas_id is distinct from old.berkas_id) then
    if not exists (select 1 from public.berkas b where b.id = new.berkas_id and b.kategori = 'spmi'
                   and b.rujukan_id = new.id and b.status = 'tersimpan' and b.npsn = new.npsn) then
      raise exception 'Berkas tidak cocok dengan dokumen ini.' using errcode = '42501';
    end if;
  end if;
  if not private.spmi_penuh() then
    if tg_op = 'INSERT' then
      if new.status = 'final' then raise exception 'Status final ditetapkan ketua atau koordinator SPMI.' using errcode = '42501'; end if;
    else
      if new.siklus_id is distinct from old.siklus_id or new.program_id is distinct from old.program_id
         or new.pj_ptk_id is distinct from old.pj_ptk_id or new.tahap is distinct from old.tahap then
        raise exception 'Hanya ketua atau koordinator SPMI yang dapat memindah dokumen atau mengganti penanggung jawab.' using errcode = '42501';
      end if;
      if new.status = 'final' and old.status <> 'final' then
        raise exception 'Status final ditetapkan ketua atau koordinator SPMI.' using errcode = '42501';
      end if;
      if old.status = 'final' then
        raise exception 'Dokumen final hanya dapat diubah ketua atau koordinator SPMI.' using errcode = '42501';
      end if;
    end if;
  end if;
  if new.status = 'belum' and (new.berkas_id is not null or nullif(btrim(coalesce(new.isi, '')), '') is not null or new.tautan is not null) then
    new.status := 'draf';
  end if;
  new.diubah_oleh := auth.uid();
  return new;
end $$;
drop trigger if exists spmi_dokumen_jaga on public.spmi_dokumen;
create trigger spmi_dokumen_jaga before insert or update on public.spmi_dokumen
  for each row execute function private.spmi_dokumen_jaga();

-- 4. Berkas kategori 'spmi'
alter table public.berkas drop constraint if exists berkas_kategori_check;
alter table public.berkas add constraint berkas_kategori_check check (kategori in
  ('perangkat_ajar','modul_ajar','materi','tugas_siswa','berkas_pribadi','arsip_surat','galeri','lainnya','spmi'));

create or replace function public.berkas_siapkan(p_kategori text, p_nama text, p_mime text, p_ukuran bigint, p_rujukan uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $function$
declare
  v_user uuid := auth.uid();
  v_npsn text := private.npsn_saya();
  v_nama text := btrim(coalesce(p_nama, ''));
  v_admin boolean := private.adalah_super() or private.peran_saya() = 'admin_tu';
  v_jalur text; v_id uuid; v_kelas uuid;
  v_mime_ok text[] := array[
    'application/pdf','application/msword','application/vnd.ms-excel','application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/jpeg','image/png','image/webp','text/plain'];
begin
  if v_user is null then raise exception 'Harus masuk dulu.' using errcode = '42501'; end if;
  if v_npsn is null then raise exception 'Akun belum tertaut ke sekolah.' using errcode = '42501'; end if;
  if v_nama = '' or length(v_nama) > 200 then raise exception 'Nama berkas tidak valid.' using errcode = '22023'; end if;
  if p_ukuran is null or p_ukuran <= 0 or p_ukuran > 26214400 then
    raise exception 'Ukuran berkas maksimal 25 MB.' using errcode = '22023'; end if;
  if not (p_mime = any (v_mime_ok)) then raise exception 'Jenis berkas tidak diizinkan.' using errcode = '22023'; end if;
  if (select count(*) from public.berkas where pemilik_user_id = v_user and status = 'menunggu_unggah'
        and dibuat_pada > now() - interval '1 hour') >= 20 then
    raise exception 'Terlalu banyak unggahan tertunda. Coba lagi nanti.' using errcode = '54000'; end if;

  if p_kategori in ('perangkat_ajar','modul_ajar') then
    if private.ptk_id_saya() is null then raise exception 'Hanya untuk guru dan staf.' using errcode = '42501'; end if;
  elsif p_kategori = 'materi' then
    if p_rujukan is null or not private.lms_kelola(p_rujukan) then
      raise exception 'Bukan kelas ajar Anda.' using errcode = '42501'; end if;
  elsif p_kategori = 'tugas_siswa' then
    if private.pd_id_saya() is null then raise exception 'Hanya untuk siswa.' using errcode = '42501'; end if;
    select t.kelas_ajar_id into v_kelas from public.tugas t where t.id = p_rujukan and not t.dihapus;
    if v_kelas is null or not private.lms_anggota(v_kelas) then
      raise exception 'Tugas tidak ditemukan.' using errcode = 'P0002'; end if;
  elsif p_kategori = 'berkas_pribadi' then
    if private.ptk_id_saya() is null and private.pd_id_saya() is null then
      raise exception 'Akun belum tertaut ke data pribadi.' using errcode = '42501'; end if;
  elsif p_kategori = 'arsip_surat' then
    if not v_admin then raise exception 'Hanya TU yang dapat mengarsipkan surat.' using errcode = '42501'; end if;
  elsif p_kategori = 'galeri' then
    if not (v_admin or private.punya_izin('hubin.kelola_humas')) then
      raise exception 'Tidak berwenang mengelola galeri.' using errcode = '42501'; end if;
    if p_mime not in ('image/jpeg','image/png','image/webp') then
      raise exception 'Galeri hanya menerima gambar.' using errcode = '22023'; end if;
  elsif p_kategori = 'lainnya' then
    if not v_admin then raise exception 'Tidak berwenang.' using errcode = '42501'; end if;
  elsif p_kategori = 'spmi' then
    if p_rujukan is null or not private.spmi_dok_tulis(p_rujukan) then
      raise exception 'Bukan dokumen SPMI tanggungan Anda.' using errcode = '42501'; end if;
  else
    raise exception 'Kategori tidak dikenal.' using errcode = '22023';
  end if;

  v_jalur := private.berkas_jalur(p_kategori, v_user, p_rujukan, private.berkas_ta(now()));
  insert into public.berkas (npsn, kategori, nama_asli, mime, ukuran, pemilik_user_id, rujukan_id, jalur)
  values (v_npsn, p_kategori, v_nama, p_mime, p_ukuran, v_user, p_rujukan, v_jalur)
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'jalur', v_jalur, 'nama', v_nama, 'mime', p_mime, 'ukuran', p_ukuran);
end $function$;

create or replace function public.berkas_akses(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
declare b record; v_ok boolean := false; v_kelas uuid;
begin
  if auth.uid() is null then return null; end if;
  select * into b from public.berkas where id = p_id and status = 'tersimpan';
  if not found then return null; end if;
  if private.adalah_super() then v_ok := true;
  elsif b.npsn = private.npsn_saya() then
    if b.pemilik_user_id = auth.uid() then v_ok := true;
    elsif b.kategori in ('perangkat_ajar','modul_ajar','berkas_pribadi','arsip_surat','lainnya') then
      v_ok := private.peran_saya() = 'admin_tu';
    elsif b.kategori = 'materi' then
      v_ok := b.rujukan_id is not null and (private.lms_kelola(b.rujukan_id) or private.lms_anggota(b.rujukan_id));
    elsif b.kategori = 'tugas_siswa' then
      select t.kelas_ajar_id into v_kelas from public.tugas t where t.id = b.rujukan_id;
      v_ok := v_kelas is not null and private.lms_kelola(v_kelas);
    elsif b.kategori = 'galeri' then
      v_ok := private.peran_saya() = 'admin_tu' or private.punya_izin('hubin.kelola_humas');
    elsif b.kategori = 'spmi' then
      v_ok := private.spmi_boleh_lihat() or private.spmi_penuh();
    end if;
  end if;
  if not v_ok then return null; end if;
  return jsonb_build_object('id', b.id, 'drive_file_id', b.drive_file_id, 'nama', b.nama_asli, 'mime', b.mime, 'ukuran', b.ukuran);
end $function$;

create or replace function public.berkas_kelola(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
declare b record;
begin
  if auth.uid() is null then return null; end if;
  select * into b from public.berkas where id = p_id and status in ('tersimpan','menunggu_unggah');
  if not found then return null; end if;
  if private.adalah_super()
     or (b.npsn = private.npsn_saya() and (b.pemilik_user_id = auth.uid() or private.peran_saya() = 'admin_tu'
         or (b.kategori = 'spmi' and private.spmi_penuh()))) then
    return jsonb_build_object('id', b.id, 'drive_file_id', b.drive_file_id, 'status', b.status);
  end if;
  return null;
end $function$;

create or replace function private.berkas_jalur(p_kategori text, p_user uuid, p_rujukan uuid, p_ta text)
returns text language plpgsql stable security definer set search_path = '' as $function$
declare
  pr record; v_nama text; v_kode text; v_kelompok text; v_orang text; v_jurusan text;
  v_judul text; v_mapel text; v_rombel text; v_dasar text; v_tahap text; v_ta_siklus text;
begin
  if p_kategori = 'galeri' then return 'Sekolah/Galeri'; end if;
  if p_kategori = 'lainnya' then return 'Sekolah/Dokumen Lainnya'; end if;
  if p_kategori = 'arsip_surat' then return 'Tenaga Kependidikan/Arsip Surat/' || p_ta; end if;
  if p_kategori = 'spmi' then
    select d.tahap, s.tahun_ajaran into v_tahap, v_ta_siklus
      from public.spmi_dokumen d left join public.spmi_siklus s on s.id = d.siklus_id where d.id = p_rujukan;
    return 'Sekolah/SPMI/' || replace(coalesce(v_ta_siklus, 'Dokumen Induk'), '/', '-')
      || coalesce('/' || array_position(array['menetapkan','memetakan','merencanakan','melaksanakan','mengevaluasi','mengendalikan'], v_tahap)
                  || ' ' || initcap(v_tahap), '');
  end if;

  select * into pr from public.profil_pengguna where user_id = p_user;
  if not found then return 'Sekolah/Dokumen Lainnya'; end if;

  if pr.peserta_didik_id is not null then
    select d.nama, d.nisn into v_nama, v_kode from public.peserta_didik d where d.id = pr.peserta_didik_id;
    select split_part(r.nama, ' ', 2) into v_jurusan from public.keanggotaan_rombel k join public.rombel r on r.id = k.rombel_id
      where k.peserta_didik_id = pr.peserta_didik_id
      order by (r.jenis_rombel = 'Kelas Utama') desc, r.semester_id desc limit 1;
    v_kelompok := 'Siswa';
    v_kode := regexp_replace(coalesce(v_kode, ''), '\D', '', 'g');
  elsif pr.ptk_id is not null then
    select p.nama, coalesce(nullif(p.nuptk, ''), nullif(p.nip, '')) into v_nama, v_kode from public.ptk p where p.id = pr.ptk_id;
    v_kelompok := case when pr.peran = 'guru' then 'Guru' else 'Tenaga Kependidikan' end;
    v_kode := right(regexp_replace(coalesce(v_kode, ''), '\D', '', 'g'), 4);
  else
    return 'Sekolah/Dokumen Lainnya';
  end if;

  if v_kode = '' then v_kode := left(p_user::text, 4); end if;
  v_orang := coalesce(nullif(private.berkas_bersih(v_nama), ''), 'Tanpa Nama') || ' (' || v_kode || ')';

  if v_kelompok = 'Siswa' then
    v_dasar := 'Siswa/' || coalesce(nullif(private.berkas_bersih(v_jurusan, 20), ''), 'Tanpa Jurusan') || '/' || v_orang;
  else
    v_dasar := v_kelompok || '/' || v_orang;
  end if;

  if p_kategori = 'berkas_pribadi' then return v_dasar || '/Berkas Pribadi'; end if;
  if p_kategori = 'modul_ajar' then return v_dasar || '/Modul Ajar/' || p_ta; end if;
  if p_kategori = 'perangkat_ajar' then return v_dasar || '/Perangkat Ajar/' || p_ta; end if;

  if p_kategori = 'materi' then
    select k.mapel, r.nama into v_mapel, v_rombel from public.kelas_ajar k left join public.rombel r on r.id = k.rombel_id where k.id = p_rujukan;
    return v_dasar || '/Materi/' || p_ta || '/'
      || coalesce(nullif(private.berkas_bersih(coalesce(v_rombel, '') || ' ' || coalesce(v_mapel, ''), 50), ''), 'Tanpa Kelas');
  end if;

  if p_kategori = 'tugas_siswa' then
    select t.judul, k.mapel into v_judul, v_mapel from public.tugas t left join public.kelas_ajar k on k.id = t.kelas_ajar_id where t.id = p_rujukan;
    return v_dasar || '/Tugas/' || p_ta || '/'
      || coalesce(nullif(private.berkas_bersih(v_judul, 40), ''), 'Tugas')
      || coalesce(' - ' || nullif(private.berkas_bersih(v_mapel, 25), ''), '');
  end if;

  return 'Sekolah/Dokumen Lainnya';
end $function$;

-- 5. Templat untuk dokumen induk yang sudah ada (lintas siklus)
update public.spmi_dokumen set templat = case
    when judul ilike 'SK Tim%' then 'sk_tim'
    when judul ilike 'SK kebijakan%' then 'kebijakan_mutu'
    when jenis = 'manual' then 'sop'
    when jenis = 'standar' then 'standar_mutu'
    when judul ilike '%evaluasi diri%' or judul ilike 'Formulir monitoring%' then 'instrumen_monev'
    when judul ilike '%tindak lanjut%' then 'tindakan_korektif'
    when judul ilike 'Laporan pemetaan%' then 'eds_peta_mutu'
    when judul ilike 'Laporan monitoring%' then 'laporan_monev'
    when judul ilike 'Notulen%' then 'berita_acara'
    when jenis = 'formulir' then 'formulir'
    else 'umum' end
  where templat is null and siklus_id is null;

-- 6. Daftar dokumen wajib per siklus, diturunkan dari program
create or replace function public.spmi_siapkan_dokumen_siklus(p_siklus uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_npsn text := private.npsn_saya(); v_n integer := 0; v_m integer; v_ta text;
begin
  if not private.spmi_penuh() then raise exception 'Hanya ketua atau koordinator SPMI.' using errcode = '42501'; end if;
  select tahun_ajaran into v_ta from public.spmi_siklus where id = p_siklus and npsn = v_npsn;
  if v_ta is null then raise exception 'Siklus tidak ditemukan.' using errcode = 'P0002'; end if;

  with sumber as (
    select p.id program_id, p.tahap, p.tw_selesai tw, p.urutan,
      case
        when p.tahap = 'melaksanakan' then 'Laporan kegiatan: ' || p.nama
        when p.target_output is not null and p.target_output !~* '^data:' then replace(p.target_output, '; ', ', ')
        when p.target_output is null and p.tahap = 'menetapkan' then 'Dokumen ' || regexp_replace(p.nama, '^Menetapkan ', '', 'i')
        when p.target_output is null and p.tahap = 'mengevaluasi' then 'Instrumen dan hasil ' || lower(left(p.nama, 1)) || substr(p.nama, 2)
      end judul
    from public.spmi_program p where p.siklus_id = p_siklus
    union all
    select p.id, p.tahap, p.tw_selesai, p.urutan, p.target_output
    from public.spmi_program p
    where p.siklus_id = p_siklus and p.tahap = 'melaksanakan' and p.target_output ~* '^(dokumen|modul)'
  ), siap as (
    select s.*,
      case
        when s.judul ~* 'korektif' then 'tindakan_korektif'
        when s.judul ~* 'rencana kerja' then 'rencana_kerja'
        when s.judul ~* '(EDS|peta mutu)' then 'eds_peta_mutu'
        when s.judul ~* 'berita acara' then 'berita_acara'
        when s.judul ~* '(laporan monev|audit mutu|ketercapaian)' then 'laporan_monev'
        when s.judul ~* '^instrumen' then 'instrumen_monev'
        when s.judul ~* '(formulir|checklist)' then 'formulir'
        when s.judul ~* '^SK ' then 'sk_tim'
        when s.judul ~* 'kebijakan' then 'kebijakan_mutu'
        when s.judul ~* 'SOP' then 'sop'
        when s.judul ~* 'standar' then 'standar_mutu'
        when s.judul ~* 'laporan' then 'laporan_kegiatan'
        else 'umum' end templat
    from sumber s where s.judul is not null
  ), baru as (
    insert into public.spmi_dokumen (npsn, siklus_id, program_id, tahap, jenis, judul, templat, tw, urutan, tahun)
    select v_npsn, p_siklus, s.program_id, s.tahap,
      case s.templat when 'sk_tim' then 'sk' when 'kebijakan_mutu' then 'kebijakan' when 'standar_mutu' then 'standar'
        when 'sop' then 'manual' when 'rencana_kerja' then 'rencana' when 'instrumen_monev' then 'instrumen'
        when 'formulir' then 'formulir' when 'berita_acara' then 'berita_acara' when 'umum' then 'lainnya' else 'laporan' end,
      left(s.judul, 300), s.templat, s.tw, s.urutan, left(v_ta, 4)::int
    from siap s
    where not exists (select 1 from public.spmi_dokumen d where d.siklus_id = p_siklus and d.program_id = s.program_id and d.judul = left(s.judul, 300))
    returning 1
  ) select count(*) into v_n from baru;

  insert into public.spmi_dokumen (npsn, siklus_id, tahap, jenis, judul, templat, tw, urutan, tahun, pj_ptk_id)
  select v_npsn, p_siklus, 'mengendalikan', 'laporan', 'Laporan pelaksanaan SPMI siklus ' || v_ta, 'laporan_akhir', 4, 999, left(v_ta, 4)::int,
    (select t.ptk_id from public.spmi_tim t where t.siklus_id = p_siklus and t.peran = 'ketua' limit 1)
  where not exists (select 1 from public.spmi_dokumen d where d.siklus_id = p_siklus and d.templat = 'laporan_akhir');
  get diagnostics v_m = row_count;
  return v_n + v_m;
end $$;
revoke all on function public.spmi_siapkan_dokumen_siklus(uuid) from public, anon;
grant execute on function public.spmi_siapkan_dokumen_siklus(uuid) to authenticated;

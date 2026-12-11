-- SPMI bagian F: menampung dokumen program siklus SPMI sekolah.
-- - Siklus punya fokus (mis. Teaching Factory), tujuan, dan analisis SWOT.
-- - Program kerja ada di setiap tahap siklus (bukan hanya pelaksanaan) dan dijadwalkan per triwulan.
-- - Masalah mencatat dampak, strategi pemecahan, dan status verifikasi (daftar awal sering berupa potensi kendala).

alter table public.spmi_siklus add column if not exists fokus text;
alter table public.spmi_siklus add column if not exists tujuan text;
alter table public.spmi_siklus add column if not exists swot_kekuatan text;
alter table public.spmi_siklus add column if not exists swot_kelemahan text;
alter table public.spmi_siklus add column if not exists swot_peluang text;
alter table public.spmi_siklus add column if not exists swot_ancaman text;

alter table public.spmi_program add column if not exists tahap text not null default 'melaksanakan'
  check (tahap in ('menetapkan','memetakan','merencanakan','melaksanakan','mengevaluasi','mengendalikan'));
alter table public.spmi_program add column if not exists tw_mulai int check (tw_mulai between 1 and 4);
alter table public.spmi_program add column if not exists tw_selesai int check (tw_selesai between 1 and 4);
alter table public.spmi_program add column if not exists target_output text;
alter table public.spmi_program add column if not exists urutan int not null default 100;
alter table public.spmi_program drop constraint if exists spmi_program_tw_check;
alter table public.spmi_program add constraint spmi_program_tw_check
  check (tw_mulai is null or tw_selesai is null or tw_selesai >= tw_mulai);
create index if not exists spmi_program_tahap_idx on public.spmi_program (siklus_id, tahap);

alter table public.spmi_masalah add column if not exists dampak text;
alter table public.spmi_masalah add column if not exists strategi text;
alter table public.spmi_masalah add column if not exists terverifikasi boolean not null default false;

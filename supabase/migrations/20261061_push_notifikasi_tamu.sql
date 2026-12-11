-- Notifikasi HP (Web Push) untuk guru atau staf yang dituju tamu. Gratis: tanpa WhatsApp atau layanan pihak ketiga.
-- Alur: tamu tersimpan -> peramban pengisi memanggil fungsi edge "notif-tamu" dengan id kunjungan -> fungsi (service role)
-- mengirim push ke semua perangkat milik akun PTK yang dituju. Satu kunjungan hanya dikirimi satu kali (notif_pada).
-- Kunci privat VAPID disimpan di Vault dengan nama 'vapid_privat' (diisi terpisah, bukan di berkas ini).

alter table public.tamu_kunjungan add column if not exists notif_pada timestamptz;

create table if not exists public.push_langganan (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  perangkat text,
  dibuat_pada timestamptz not null default now()
);
create index if not exists push_langganan_user_idx on public.push_langganan (user_id);
alter table public.push_langganan enable row level security;

create or replace function public.push_daftar(p_endpoint text, p_p256dh text, p_auth text, p_perangkat text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Belum masuk.'; end if;
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 or length(p_p256dh) > 200 or length(p_auth) > 100 then raise exception 'Langganan tidak valid.'; end if;
  insert into public.push_langganan (user_id, endpoint, p256dh, auth, perangkat)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_perangkat, 200))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, perangkat = excluded.perangkat, dibuat_pada = now();
end $$;

create or replace function public.push_hapus(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_langganan where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- Dipakai fungsi edge (service role saja): ambil sasaran push satu kunjungan dan tandai sudah dikirim.
create or replace function public.tamu_notif_sasaran(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  update public.tamu_kunjungan set notif_pada = now()
   where id = p_id and notif_pada is null and bertemu_ptk_id is not null and jam_datang > now() - interval '10 minutes'
  returning id, nama, asal, jumlah, keperluan, bertemu_ptk_id into t;
  if t.id is null then return null; end if;
  return jsonb_build_object(
    'nama', t.nama, 'asal', t.asal, 'jumlah', t.jumlah, 'keperluan', t.keperluan,
    'langganan', (select coalesce(jsonb_agg(jsonb_build_object('endpoint', l.endpoint, 'p256dh', l.p256dh, 'auth', l.auth)), '[]'::jsonb)
                    from public.push_langganan l join public.profil_pengguna p on p.user_id = l.user_id
                   where p.ptk_id = t.bertemu_ptk_id));
end $$;

create or replace function public.push_vapid_privat() returns text
language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'vapid_privat' limit 1
$$;

create or replace function public.push_hapus_mati(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.push_langganan where endpoint = p_endpoint
$$;

revoke execute on function public.push_daftar(text,text,text,text) from public, anon;
grant execute on function public.push_daftar(text,text,text,text) to authenticated;
revoke execute on function public.push_hapus(text) from public, anon;
grant execute on function public.push_hapus(text) to authenticated;
revoke execute on function public.tamu_notif_sasaran(uuid) from public, anon, authenticated;
grant execute on function public.tamu_notif_sasaran(uuid) to service_role;
revoke execute on function public.push_vapid_privat() from public, anon, authenticated;
grant execute on function public.push_vapid_privat() to service_role;
revoke execute on function public.push_hapus_mati(text) from public, anon, authenticated;
grant execute on function public.push_hapus_mati(text) to service_role;

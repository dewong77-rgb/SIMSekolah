// Kirim notifikasi HP (Web Push) ke guru atau staf yang dituju tamu. Dipanggil peramban pengisi buku tamu
// (anon atau petugas) segera setelah kunjungan tersimpan. Tanpa JWT: penjaganya ada di basis data
// (tamu_notif_sasaran hanya melayani kunjungan berumur di bawah 10 menit, sekali per kunjungan).
import { createClient } from 'npm:@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const VAPID_PUBLIK = 'BEkVXKEkRFJYNpoE_hDXNPkqHIh-XlxYhavFNV06XQ4ruDQfJJu7hKV9eBwND-V-LR3M5e52RC60610buMp-oUw'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

type Sasaran = { nama: string; asal: string; jumlah: number; keperluan: string | null; langganan: { endpoint: string; p256dh: string; auth: string }[] }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ galat: 'metode tidak diizinkan' }, 405)
  let id = ''
  try { id = String((await req.json()).id ?? '') } catch { return json({ galat: 'permintaan tidak valid' }, 400) }
  if (!/^[0-9a-f-]{36}$/.test(id)) return json({ galat: 'id tidak valid' }, 400)

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data: s, error } = await db.rpc('tamu_notif_sasaran', { p_id: id })
  if (error) return json({ galat: error.message }, 500)
  const sasaran = s as Sasaran | null
  if (!sasaran || sasaran.langganan.length === 0) return json({ terkirim: 0 })

  const { data: privat } = await db.rpc('push_vapid_privat')
  if (!privat) return json({ galat: 'kunci VAPID belum disiapkan' }, 500)
  webpush.setVapidDetails('https://simsekolah-one.vercel.app', VAPID_PUBLIK, String(privat))

  const isi = JSON.stringify({
    judul: `Tamu untuk Anda: ${sasaran.nama}${sasaran.jumlah > 1 ? ` (${sasaran.jumlah} orang)` : ''}`,
    isi: `${sasaran.asal}${sasaran.keperluan ? `. ${sasaran.keperluan}` : ''}`,
    url: '/portal',
  })
  let terkirim = 0
  await Promise.all(sasaran.langganan.map(async (l) => {
    try {
      await webpush.sendNotification({ endpoint: l.endpoint, keys: { p256dh: l.p256dh, auth: l.auth } }, isi, { TTL: 3600, urgency: 'high' })
      terkirim++
    } catch (e) {
      const kode = (e as { statusCode?: number }).statusCode
      if (kode === 404 || kode === 410) await db.rpc('push_hapus_mati', { p_endpoint: l.endpoint })
    }
  }))
  return json({ terkirim })
})

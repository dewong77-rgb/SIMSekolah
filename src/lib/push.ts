import { supabase } from './supabase'
import { panggil } from './rpc'

// Notifikasi HP (Web Push). Kunci publik VAPID; pasangan privatnya ada di Vault Supabase.
const VAPID_PUBLIK = 'BEkVXKEkRFJYNpoE_hDXNPkqHIh-XlxYhavFNV06XQ4ruDQfJJu7hKV9eBwND-V-LR3M5e52RC60610buMp-oUw'

export type StatusPush = 'tidak_didukung' | 'ditolak' | 'mati' | 'aktif'

export const pushDidukung = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function registrasi() {
  return (await navigator.serviceWorker.getRegistration('/sw-notif.js')) ?? navigator.serviceWorker.register('/sw-notif.js')
}

export async function statusPush(): Promise<StatusPush> {
  if (!pushDidukung()) return 'tidak_didukung'
  if (Notification.permission === 'denied') return 'ditolak'
  const reg = await navigator.serviceWorker.getRegistration('/sw-notif.js')
  return (await reg?.pushManager.getSubscription()) ? 'aktif' : 'mati'
}

const kunci = (s: string) => {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4))
  return Uint8Array.from(b, (c) => c.charCodeAt(0))
}

export async function aktifkanPush(): Promise<StatusPush> {
  if (!pushDidukung()) return 'tidak_didukung'
  if ((await Notification.requestPermission()) !== 'granted') return 'ditolak'
  const reg = await registrasi()
  await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: kunci(VAPID_PUBLIK) }))
  const j = sub.toJSON()
  await panggil('push_daftar', { p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth, p_perangkat: navigator.userAgent.slice(0, 200) })
  return 'aktif'
}

export async function matikanPush(): Promise<StatusPush> {
  const reg = await navigator.serviceWorker.getRegistration('/sw-notif.js')
  const sub = await reg?.pushManager.getSubscription()
  if (sub) { await panggil('push_hapus', { p_endpoint: sub.endpoint }).catch(() => undefined); await sub.unsubscribe() }
  return 'mati'
}

/** Minta server mengirim notifikasi ke orang yang dituju tamu. Tidak menunggu dan tidak melempar galat. */
export function kabariTujuan(id: string) {
  void supabase.functions.invoke('notif-tamu', { body: { id } }).catch(() => undefined)
}

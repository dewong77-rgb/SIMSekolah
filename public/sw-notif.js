// Service worker khusus notifikasi HP (Web Push). Tidak menyimpan cache halaman.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('push', (e) => {
  let d = { judul: 'SIM Sekolah', isi: '', url: '/portal' }
  try { d = { ...d, ...e.data.json() } } catch { /* isi bukan JSON */ }
  e.waitUntil(self.registration.showNotification(d.judul, { body: d.isi, data: { url: d.url }, tag: 'tamu', renotify: true }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = (e.notification.data && e.notification.data.url) || '/portal'
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    for (const w of ws) if ('focus' in w) { w.navigate(url); return w.focus() }
    return self.clients.openWindow(url)
  }))
})

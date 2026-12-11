// Pilihan buku tamu. Kunci sama dengan batasan check di tabel tamu_kunjungan.
export const kategoriTamu: Record<string, string> = {
  orang_tua: 'Orang tua atau wali siswa',
  dinas: 'Dinas atau instansi pemerintah',
  mitra_industri: 'Mitra industri (DU/DI)',
  alumni: 'Alumni',
  calon_siswa: 'Calon siswa atau pendaftar',
  vendor: 'Penyedia barang atau jasa',
  lainnya: 'Lainnya',
}

export const tujuanTamu: Record<string, string> = {
  bertemu_pimpinan: 'Bertemu pimpinan sekolah',
  bertemu_guru: 'Bertemu guru atau staf',
  urusan_administrasi: 'Urusan administrasi (surat, data, legalisir)',
  jemput_siswa: 'Menjemput atau menemui siswa',
  kerja_sama: 'Kerja sama atau kunjungan industri',
  kunjungan_dinas: 'Pembinaan, monitoring, atau kunjungan dinas',
  antar_barang: 'Mengantar atau mengambil barang',
  lainnya: 'Lainnya',
}

export type Kunjungan = {
  id: string; tanggal: string; urut: number; nama: string; asal: string; kategori: string; tujuan: string
  keperluan: string | null; bertemu: string | null; jumlah: number; telepon: string | null; sumber: string
  dicatat_nama: string | null; jam_datang: string; jam_pulang: string | null
  ditemui_pada?: string | null; tak_pulang?: boolean; ada_foto?: boolean
}

/** Guru atau staf yang bisa dipilih sebagai orang yang dituju. */
export type PtkTujuan = { id: string; nama: string; ket: string }

/** Hasil simpan kunjungan. Token hanya untuk isian mandiri: dipakai tamu mencatat pulang sendiri dari perangkatnya. */
export type HasilSimpan = { id: string; npsn: string; urut: number; nama: string; token?: string }

/** Cocokkan teks "bertemu" dengan daftar PTK. Nama yang persis sama (tanpa beda huruf besar) dianggap memilih PTK itu. */
export function cocokPtk(teks: string, daftar: PtkTujuan[]): PtkTujuan | null {
  const k = teks.trim().toLowerCase()
  if (!k) return null
  return daftar.find((p) => p.nama.toLowerCase() === k || `${p.nama} (${p.ket})`.toLowerCase() === k) ?? null
}

const BUCKET_FOTO = 'foto-tamu'
export const jalurFoto = (npsn: string, id: string) => `${npsn}/${id}.jpg`

/** Foto kamera HP bisa 3 sampai 8 MB. Dikecilkan ke sisi terpanjang 480 px, JPEG, sekitar 30 sampai 60 KB. */
export async function kecilkanFotoTamu(f: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(f)
  const skala = Math.min(1, 480 / Math.max(bmp.width, bmp.height))
  const kanvas = document.createElement('canvas')
  kanvas.width = Math.round(bmp.width * skala)
  kanvas.height = Math.round(bmp.height * skala)
  kanvas.getContext('2d')!.drawImage(bmp, 0, 0, kanvas.width, kanvas.height)
  bmp.close()
  for (const mutu of [0.75, 0.6, 0.45]) {
    const b = await new Promise<Blob | null>((r) => kanvas.toBlob(r, 'image/jpeg', mutu))
    if (b && b.size <= 280_000) return b
  }
  throw new Error('Foto gagal dikecilkan. Coba ambil ulang.')
}

export async function unggahFotoTamu(npsn: string, id: string, foto: Blob): Promise<void> {
  const { supabase } = await import('./supabase')
  const { error } = await supabase.storage.from(BUCKET_FOTO).upload(jalurFoto(npsn, id), foto, { contentType: 'image/jpeg', upsert: false })
  if (error) throw new Error(error.message)
}

export async function urlFotoTamu(npsn: string, id: string): Promise<string> {
  const { supabase } = await import('./supabase')
  const { data, error } = await supabase.storage.from(BUCKET_FOTO).createSignedUrl(jalurFoto(npsn, id), 600)
  if (error || !data) throw new Error(error?.message ?? 'Foto tidak tersedia.')
  return data.signedUrl
}

/** Hapus foto yang lewat 90 hari. Dijalankan diam-diam saat pemegang izin baca membuka buku tamu. */
export async function bersihkanFotoLama(): Promise<void> {
  const { supabase } = await import('./supabase')
  const { panggil } = await import('./rpc')
  const nama = await panggil<string[]>('tamu_foto_kedaluwarsa')
  if (nama.length) await supabase.storage.from(BUCKET_FOTO).remove(nama)
}

/** Kunjungan mandiri yang disimpan di perangkat tamu, untuk tombol "Catat pulang". */
export type KunjunganSaya = { id: string; token: string; nama: string; tanggal: string; jam: string }
const KUNCI_LOKAL = 'sims:tamu-saya'
export const tanggalJakarta = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10)
export function bacaKunjunganSaya(): KunjunganSaya[] {
  try {
    const d = JSON.parse(localStorage.getItem(KUNCI_LOKAL) ?? '[]') as KunjunganSaya[]
    return Array.isArray(d) ? d.filter((x) => x.tanggal === tanggalJakarta()) : []
  } catch { return [] }
}
export function simpanKunjunganSaya(d: KunjunganSaya[]) {
  try { localStorage.setItem(KUNCI_LOKAL, JSON.stringify(d.filter((x) => x.tanggal === tanggalJakarta()))) } catch { /* mode privat */ }
}

export const jam = (x: string | null | undefined) =>
  x ? new Date(x).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).replace('.', ':') : '-'

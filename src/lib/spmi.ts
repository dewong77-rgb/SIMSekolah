// Modul SPMI (Sistem Penjaminan Mutu Internal): tipe, konstanta, dan hook izin.
import { useEffect, useState } from 'react'
import { panggil } from './rpc'

export type IzinSpmi = 'kelola' | 'koordinasi' | 'catat' | 'lihat'

export function useIzinSpmi() {
  const [izin, setIzin] = useState<string[] | null>(null)
  useEffect(() => {
    let batal = false
    panggil<string[]>('spmi_izin').then((x) => { if (!batal) setIzin(x ?? []) }).catch(() => { if (!batal) setIzin([]) })
    return () => { batal = true }
  }, [])
  return { izin: izin ?? [], memuat: izin === null, punya: (...k: IzinSpmi[]) => (izin ?? []).some((i) => (k as string[]).includes(i)) }
}

export const JENIS_DOKUMEN = [
  ['kebijakan', 'Kebijakan mutu'], ['manual', 'Manual mutu'], ['standar', 'Dokumen standar'],
  ['formulir', 'Formulir'], ['laporan', 'Laporan'], ['sk', 'Surat keputusan'], ['rencana', 'Rencana kerja'],
  ['instrumen', 'Instrumen monev'], ['berita_acara', 'Berita acara'], ['lainnya', 'Lainnya'],
] as const

export type Standar = {
  id: string; kode: string; nama: string; uraian: string | null; urutan: number; penanggung_jawab: string | null; aktif: boolean
  pj_ptk_id: string | null
}
export type Indikator = {
  id: string; standar_id: string; uraian: string; target: string | null; satuan: string | null; sumber_data: string | null; aktif: boolean
  target_angka: number | null; arah: 'naik' | 'turun'; kode_otomatis: string | null
}
export type DokumenSpmi = {
  id: string; jenis: string; judul: string; nomor: string | null; tahun: number | null; tautan: string | null; catatan: string | null; diarsipkan: boolean
  siklus_id: string | null; program_id: string | null; tahap: string | null; pj_ptk_id: string | null
  status: 'belum' | 'draf' | 'final'; isi: string | null; berkas_id: string | null; berkas_nama: string | null; templat: string | null; tw: number | null; urutan: number
  diubah_pada: string; tampil_publik: boolean
}
export const KOLOM_DOKUMEN = 'id,jenis,judul,nomor,tahun,tautan,catatan,diarsipkan,siklus_id,program_id,tahap,pj_ptk_id,status,berkas_id,berkas_nama,templat,tw,urutan,diubah_pada,tampil_publik'
export const STATUS_DOKUMEN = [['belum', 'Belum ada'], ['draf', 'Draf'], ['final', 'Final']] as const

// Siklus SPMI menurut Permendikdasmen 21/2026: enam tahap, paling sedikit sekali setahun.
export const TAHAP = [
  ['menetapkan', 'Menetapkan', 'Standar mutu dan target terukur ditetapkan.'],
  ['memetakan', 'Memetakan', 'Capaian dibandingkan dengan standar, kesenjangan dan akar masalah dicari.'],
  ['merencanakan', 'Merencanakan', 'Program perbaikan disusun dengan penanggung jawab, jadwal, dan anggaran.'],
  ['melaksanakan', 'Melaksanakan', 'Program dijalankan, progres dan bukti dicatat.'],
  ['mengevaluasi', 'Mengevaluasi', 'Kondisi sebelum dan sesudah program dibandingkan.'],
  ['mengendalikan', 'Mengendalikan', 'Tindakan korektif, preventif, atau pemeliharaan diputuskan.'],
] as const
export type KodeTahap = (typeof TAHAP)[number][0] | 'selesai'
export const namaTahap = (k: string) => (k === 'selesai' ? 'Selesai' : TAHAP.find((t) => t[0] === k)?.[1] ?? k)

export const UNSUR_TIM = [
  ['pimpinan', 'Pimpinan sekolah'], ['pendidik', 'Pendidik'], ['tendik', 'Tenaga kependidikan'],
  ['komite', 'Komite sekolah'], ['orang_tua', 'Orang tua'], ['dudi', 'Dunia usaha dan industri'], ['lainnya', 'Lainnya'],
] as const
export const PERAN_TIM = [
  ['penanggung_jawab', 'Penanggung jawab'], ['pengarah', 'Pengarah'], ['ketua', 'Ketua'], ['sekretaris', 'Sekretaris'],
  ['koordinator_pengembang', 'Koordinator tim pengembang'], ['koordinator_monev', 'Koordinator tim monitoring dan evaluasi'], ['anggota', 'Anggota'],
] as const
export const KELOMPOK_TIM = [['pengembang', 'Tim pengembang'], ['monev', 'Tim audit internal (monev)'], ['dokumentasi', 'Tim dokumentasi']] as const

/** Hak tulis pengguna: ketua (kelola), ketua atau koordinator (penuh), anggota (catat, terbatas pada tanggungannya). */
export function hakSpmi(izin: string[]) {
  const ptk = izin.find((x) => x.startsWith('ptk:'))?.slice(4) ?? null
  const kelola = izin.includes('kelola')
  const penuh = kelola || izin.includes('koordinasi')
  const catat = penuh || izin.includes('catat')
  return { kelola, penuh, catat, ptk, milik: (pj: string | null | undefined) => penuh || (catat && !!ptk && pj === ptk) }
}

export const STATUS_PROGRAM = [
  ['rencana', 'Rencana'], ['berjalan', 'Berjalan'], ['selesai', 'Selesai'], ['tertunda', 'Tertunda'], ['batal', 'Batal'],
] as const
export const KETERCAPAIAN = [['tercapai', 'Tercapai'], ['sebagian', 'Tercapai sebagian'], ['belum', 'Belum tercapai']] as const
export const KEPUTUSAN = [
  ['korektif', 'Korektif', 'Program belum efektif: perbaiki cara atau sasarannya.'],
  ['preventif', 'Preventif', 'Cegah masalah serupa muncul di bagian lain.'],
  ['pemeliharaan', 'Pemeliharaan', 'Program berhasil: pertahankan sebagai praktik baku.'],
] as const

/** Saran indikator Rapor Pendidikan SMK. Kode dan nama bisa disesuaikan dengan laman Rapor Pendidikan. */
export const SARAN_RAPOR = [
  ['A.1', 'Kemampuan literasi'], ['A.2', 'Kemampuan numerasi'], ['A.3', 'Indeks karakter'],
  ['D.1', 'Kualitas pembelajaran'], ['D.4', 'Iklim keamanan satuan pendidikan'],
  ['D.8', 'Iklim kebinekaan'], ['D.10', 'Iklim inklusivitas'],
] as const

export type Siklus = {
  id: string; tahun_ajaran: string; tahap: KodeTahap; mulai: string | null; selesai: string | null
  sk_nomor: string | null; sk_tautan: string | null; catatan: string | null
  fokus: string | null; tujuan: string | null; swot_kekuatan: string | null; swot_kelemahan: string | null; swot_peluang: string | null; swot_ancaman: string | null
}
export type AnggotaTim = { id: string; siklus_id: string; ptk_id: string | null; nama: string; unsur: string; peran: string; kelompok: string | null; jabatan_sekolah: string | null; urutan: number }
export type Capaian = {
  id: string; siklus_id: string; indikator_id: string; nilai_awal: number | null; nilai_akhir: number | null
  keterangan_awal: string | null; keterangan_akhir: string | null; bukti_tautan: string | null; catatan: string | null
}
export type Otomatis = { kode: string; standar: string; nama: string; nilai: number | null; satuan: string; dasar: string }
export type Rapor = {
  id: string; tahun: number; kode: string; nama: string; nilai: number | null; kategori: 'baik' | 'sedang' | 'kurang' | null
  perubahan: number | null; catatan: string | null
  induk: string | null; level: number | null; urutan: number | null; label: string | null; definisi: string | null
  definisi_capaian: string | null; satuan: string | null; rentang: string | null; nilai_lalu: number | null
  peringkat_provinsi: string | null; peringkat_nasional: string | null; sumber: string | null
  rincian: { label: string; nilai: number | null; lalu: number | null }[] | null
}
export const KOLOM_RAPOR = 'id,tahun,kode,nama,nilai,kategori,perubahan,catatan,induk,level,urutan,label,definisi,definisi_capaian,satuan,rentang,nilai_lalu,peringkat_provinsi,peringkat_nasional,sumber,rincian'
export type RekomendasiRapor = {
  id: string; tahun: number; nomor: number; indikator_kode: string | null; indikator_nama: string; capaian: string | null; skor: number | null
  akar_utama: string | null; akar_kode: string | null; akar_nama: string | null; kegiatan: string | null; inspirasi: string | null; tautan: string | null; arkas: string | null
}
export type ImporRapor = { tahun: number; berkas_nama: string | null; diperbarui: string | null; jumlah_indikator: number; jumlah_rekomendasi: number; pada: string }

/** Dimensi Rapor Pendidikan (huruf depan kode indikator). */
export const DIMENSI_RAPOR: Record<string, string> = {
  A: 'Mutu dan relevansi hasil belajar', B: 'Pemerataan pendidikan', C: 'Kompetensi dan kinerja PTK',
  D: 'Mutu dan relevansi pembelajaran', E: 'Pengelolaan sekolah',
}
/**
 * Padanan bawaan indikator Rapor Pendidikan ke standar SPMI (kode spmi_standar).
 * Ini pemetaan awal tim pengembang, bukan ketentuan resmi; urutan dicek dari yang paling khusus.
 */
const PADANAN_STANDAR: [RegExp, string][] = [
  [/^D\.17\.2$/, 'TEFA'], [/^D\.17(\.|$)/, 'TEFA'],
  [/^A\.[1-6](\.|$)/, 'SKL'],
  [/^C\./, 'GTK'],
  [/^D\.1(\.|$)/, 'PROS'], [/^D\.2(\.|$)/, 'PROS'], [/^D\.19(\.|$)/, 'PROS'],
  [/^D\.3(\.|$)/, 'KEL'], [/^D\.(4|6|8|10)(\.|$)/, 'KEL'], [/^D\.18(\.|$)/, 'SAR'],
  [/^E\.(1|5)(\.|$)/, 'KEL'], [/^E\.(2|3)(\.|$)/, 'BIA'], [/^E\.(6|7)(\.|$)/, 'SAR'],
]
export const standarRapor = (kode: string) => PADANAN_STANDAR.find(([r]) => r.test(kode))?.[1] ?? null
/** Nilai yang bisa dibandingkan antartahun (skala 0-100). Rapor 2021 memakai skala 1-3, jadi diambil dari kolom "tahun lalu" rapor 2022. */
export function nilaiSeragam(semua: Rapor[], kode: string, tahun: number): number | null {
  const x = semua.find((r) => r.tahun === tahun && r.kode === kode)
  if (x && x.nilai !== null && x.rentang !== '1 - 3') return x.nilai
  const depan = semua.find((r) => r.tahun === tahun + 1 && r.kode === kode)
  return depan?.nilai_lalu ?? null
}
export type Masalah = {
  id: string; siklus_id: string; indikator_id: string | null; rapor_id: string | null; judul: string
  kesenjangan: string | null; akar_masalah: string | null; prioritas: number
  dampak: string | null; strategi: string | null; terverifikasi: boolean
}
export type Program = {
  id: string; siklus_id: string; masalah_id: string | null; nama: string; tujuan: string | null; kegiatan: string | null
  pj_ptk_id: string | null; pj_nama: string | null; mulai: string | null; selesai: string | null; anggaran: number | null
  sumber_dana: string | null; indikator_keberhasilan: string | null; progres: number; status: string
  tahap: string; tw_mulai: number | null; tw_selesai: number | null; target_output: string | null; urutan: number
}
export type Bukti = { id: string; program_id: string; tanggal: string; uraian: string; tautan: string | null }
export type Evaluasi = {
  id: string; program_id: string; kondisi_awal: string | null; kondisi_akhir: string | null; ketercapaian: string | null
  hambatan: string | null; pembelajaran: string | null; keputusan: string | null; tindak_lanjut: string | null; bawa_ke_siklus_berikut: boolean
}
export type Ringkasan = Record<string, number | null>

export const kosong = (s: string | null | undefined) => (s ?? '').trim() || null
export const angka = (s: string | number | null | undefined) => {
  if (s === null || s === undefined || String(s).trim() === '') return null
  const n = Number(String(s).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}
export const tautanSah = (s: string | null | undefined) => !s?.trim() || /^https:\/\/\S+$/i.test(s.trim())

/** Status capaian terhadap target: tercapai, belum, atau tanpa penilaian. */
export function statusCapaian(nilai: number | null, target: number | null, arah: string): 'tercapai' | 'belum' | null {
  if (nilai === null || target === null) return null
  return (arah === 'turun' ? nilai <= target : nilai >= target) ? 'tercapai' : 'belum'
}

export const KOLOM_SIKLUS = 'id,tahun_ajaran,tahap,mulai,selesai,sk_nomor,sk_tautan,catatan,fokus,tujuan,swot_kekuatan,swot_kelemahan,swot_peluang,swot_ancaman'
export const KOLOM_PROGRAM = 'id,siklus_id,masalah_id,nama,tujuan,kegiatan,pj_ptk_id,pj_nama,mulai,selesai,anggaran,sumber_dana,indikator_keberhasilan,progres,status,tahap,tw_mulai,tw_selesai,target_output,urutan'
export const KOLOM_MASALAH = 'id,siklus_id,indikator_id,rapor_id,judul,kesenjangan,akar_masalah,prioritas,dampak,strategi,terverifikasi'
export const TRIWULAN = ['I', 'II', 'III', 'IV'] as const
export const teksTw = (a: number | null, b: number | null) =>
  !a ? '-' : !b || a === b ? `TW ${TRIWULAN[a - 1]}` : `TW ${TRIWULAN[a - 1]}–${TRIWULAN[b - 1]}`

/** Persentase capaian terhadap target (realisasi/target x 100) dan kategorinya, sesuai program siklus sekolah. */
export function persenCapaian(nilai: number | null, target: number | null, arah: string): number | null {
  if (nilai === null || target === null) return null
  if (arah === 'turun') return nilai <= 0 ? 100 : Math.min(100, Math.round((target / nilai) * 1000) / 10)
  if (target === 0) return 100
  return Math.round((nilai / target) * 1000) / 10
}
export function kategoriCapaian(persen: number | null): { nama: string; saran: string; kelas: string } | null {
  if (persen === null) return null
  if (persen >= 90) return { nama: 'Sangat baik', saran: 'Dipertahankan dan dikembangkan', kelas: 'catatan sukses' }
  if (persen >= 80) return { nama: 'Baik', saran: 'Peningkatan pada aspek tertentu', kelas: 'catatan sukses' }
  if (persen >= 70) return { nama: 'Cukup', saran: 'Memerlukan perbaikan', kelas: 'catatan' }
  return { nama: 'Perlu perbaikan', saran: 'Perlu tindakan korektif prioritas', kelas: 'catatan galat' }
}

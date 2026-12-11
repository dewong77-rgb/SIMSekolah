// Templat dokumen SPMI. Setiap templat disusun sebagai Blok (lihat dokumenDraf) lalu bisa:
// diunduh sebagai .docx untuk disunting di Word, dicetak/PDF, atau dijadikan teks untuk diketik langsung di SIMS.
// Isian diambil dari data siklus (tim, standar, capaian, masalah, program, evaluasi) bila tersedia.
import { supabase } from './supabase'
import { KOP, tanggalIndonesia, type Blok } from './dokumenDraf'
import {
  KOLOM_MASALAH, KOLOM_PROGRAM, KOLOM_SIKLUS, KEPUTUSAN, KETERCAPAIAN, TAHAP, kategoriCapaian, namaTahap, persenCapaian, teksTw,
  type AnggotaTim, type Bukti, type Capaian, type Evaluasi, type Indikator, type Masalah, type Program, type Rapor, type Siklus, type Standar,
} from './spmi'

export const TEMPLAT = [
  ['sk_tim', 'Surat keputusan tim'],
  ['kebijakan_mutu', 'Kebijakan mutu'],
  ['standar_mutu', 'Dokumen standar mutu'],
  ['sop', 'SOP / manual mutu'],
  ['eds_peta_mutu', 'EDS dan peta mutu'],
  ['rencana_kerja', 'Rencana kerja dan RAB'],
  ['instrumen_monev', 'Instrumen monitoring'],
  ['formulir', 'Formulir / checklist'],
  ['laporan_kegiatan', 'Laporan kegiatan'],
  ['laporan_monev', 'Laporan monev dan AMI'],
  ['berita_acara', 'Berita acara rapat'],
  ['tindakan_korektif', 'Tindakan korektif dan RTL'],
  ['laporan_akhir', 'Laporan akhir siklus'],
  ['umum', 'Dokumen umum'],
] as const
export type KodeTemplat = (typeof TEMPLAT)[number][0]
export const namaTemplat = (k: string | null) => TEMPLAT.find((t) => t[0] === k)?.[1] ?? 'Dokumen umum'

export type DataSpmi = {
  siklus: Siklus | null; tim: AnggotaTim[]; standar: Standar[]; indikator: Indikator[]; capaian: Capaian[]
  masalah: Masalah[]; program: Program[]; evaluasi: Evaluasi[]; bukti: Bukti[]; rapor: Rapor[]; ptk: Map<string, string>
}

export async function muatDataSpmi(siklusId: string | null): Promise<DataSpmi> {
  const kosongkan = { data: [] as never[], error: null }
  const [si, tim, st, ind, cap, mas, prog, rap] = await Promise.all([
    siklusId ? supabase.from('spmi_siklus').select(KOLOM_SIKLUS).eq('id', siklusId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    siklusId ? supabase.from('spmi_tim').select('id,siklus_id,ptk_id,nama,unsur,peran,kelompok,jabatan_sekolah,urutan').eq('siklus_id', siklusId).order('urutan') : Promise.resolve(kosongkan),
    supabase.from('spmi_standar').select('id,kode,nama,uraian,urutan,penanggung_jawab,aktif,pj_ptk_id').eq('aktif', true).order('urutan'),
    supabase.from('spmi_indikator').select('id,standar_id,uraian,target,satuan,sumber_data,aktif,target_angka,arah,kode_otomatis').eq('aktif', true).order('dibuat_pada'),
    siklusId ? supabase.from('spmi_capaian').select('id,siklus_id,indikator_id,nilai_awal,nilai_akhir,keterangan_awal,keterangan_akhir,bukti_tautan,catatan').eq('siklus_id', siklusId) : Promise.resolve(kosongkan),
    siklusId ? supabase.from('spmi_masalah').select(KOLOM_MASALAH).eq('siklus_id', siklusId).order('prioritas') : Promise.resolve(kosongkan),
    siklusId ? supabase.from('spmi_program').select(KOLOM_PROGRAM).eq('siklus_id', siklusId).neq('status', 'batal').order('urutan') : Promise.resolve(kosongkan),
    supabase.from('spmi_rapor').select('id,tahun,kode,nama,nilai,kategori,perubahan,catatan').order('tahun', { ascending: false }).order('kode'),
  ])
  const program = (prog.data ?? []) as Program[]
  const ids = program.map((p) => p.id)
  const [ev, bk] = ids.length
    ? await Promise.all([
      supabase.from('spmi_evaluasi').select('id,program_id,kondisi_awal,kondisi_akhir,ketercapaian,hambatan,pembelajaran,keputusan,tindak_lanjut,bawa_ke_siklus_berikut').in('program_id', ids),
      supabase.from('spmi_bukti').select('id,program_id,tanggal,uraian,tautan').in('program_id', ids).order('tanggal'),
    ])
    : [kosongkan, kosongkan]
  const ptk = new Map<string, string>()
  try {
    const { data } = await supabase.rpc('ptk_pilihan')
    for (const p of (data ?? []) as { id: string; nama: string }[]) ptk.set(p.id, p.nama)
  } catch { /* nama PJ tidak wajib */ }
  const rapor = (rap.data ?? []) as Rapor[]
  const tahunTerbaru = rapor[0]?.tahun
  return {
    siklus: (si.data ?? null) as Siklus | null, tim: (tim.data ?? []) as AnggotaTim[], standar: (st.data ?? []) as Standar[],
    indikator: (ind.data ?? []) as Indikator[], capaian: (cap.data ?? []) as Capaian[], masalah: (mas.data ?? []) as Masalah[],
    program, evaluasi: (ev.data ?? []) as Evaluasi[], bukti: (bk.data ?? []) as Bukti[],
    rapor: rapor.filter((r) => r.tahun === tahunTerbaru), ptk,
  }
}

export type DokumenTemplat = { judul: string; templat: string | null; nomor: string | null; program_id: string | null; tahap: string | null; pj_ptk_id: string | null }

// ---------------------------------------------------------------- pembantu
const P = (teks: string, o: Partial<Extract<Blok, { t: 'p' }>> = {}): Blok => ({ t: 'p', teks, ...o })
const H = (teks: string): Blok => P(teks, { tebal: true, jarak: 4 })
const T = (kepala: string[], lebar: number[], baris: string[][], kosongBaris = 0): Blok =>
  ({ t: 'tabel', kepala, lebar, baris: baris.length ? baris : Array.from({ length: kosongBaris }, (_, i) => [String(i + 1), ...kepala.slice(1).map(() => '')]) })
const TITIK = '.................................................'
const garis = (n = 3) => Array.from({ length: n }, () => P(TITIK + TITIK))
const rp = (n: number | null) => (n === null ? '-' : 'Rp' + n.toLocaleString('id-ID'))

function kop(): Blok[] {
  return KOP.map((k, i) => P(k, { rata: 'tengah', tebal: i < 2, ukuran: i === 0 ? 13 : i === 1 ? 14 : 9, garis: i === KOP.length - 1, jarak: i === KOP.length - 1 ? 10 : 0 }))
}
function kepala(judul: string, d: DataSpmi, nomor?: string | null): Blok[] {
  const b = [P(judul.toUpperCase(), { rata: 'tengah', tebal: true, ukuran: 12 })]
  if (d.siklus) b.push(P(`SIKLUS SPMI TAHUN AJARAN ${d.siklus.tahun_ajaran}`, { rata: 'tengah', tebal: true }))
  if (nomor !== undefined) b.push(P(`Nomor: ${nomor || '........................................'}`, { rata: 'tengah' }))
  b.push(P('', { jarak: 6 }))
  return b
}
const orang = (d: DataSpmi, peran: string) => d.tim.find((t) => t.peran === peran)
function ttd(d: DataSpmi, kiri?: [string, string], kanan: [string, string] = ['Kepala Sekolah', orang(d, 'penanggung_jawab')?.nama ?? TITIK]): Blok[] {
  const b: Blok[] = [P('', { jarak: 10 }), P(`Gunung Sindur, ${tanggalIndonesia(null)}`, { lekuk: 55 })]
  if (kiri) {
    b.push({ t: 'tabel', kepala: [kiri[0], kanan[0]], lebar: [50, 50], baris: [['\n\n\n' + kiri[1], '\n\n\n' + kanan[1]]] })
  } else {
    b.push(P(`${kanan[0]},`, { lekuk: 55 }), P('\n\n\n', { lekuk: 55 }), P(kanan[1], { lekuk: 55, tebal: true }), P('NIP. ' + '.......................', { lekuk: 55 }))
  }
  return b
}
const namaPj = (d: DataSpmi, p: Program) => (p.pj_ptk_id ? d.ptk.get(p.pj_ptk_id) : null) ?? p.pj_nama ?? '-'
function nilaiCapaian(d: DataSpmi, i: Indikator) {
  const c = d.capaian.find((x) => x.indikator_id === i.id)
  const nilai = c?.nilai_akhir ?? c?.nilai_awal ?? null
  const persen = persenCapaian(nilai, i.target_angka, i.arah)
  return { nilai, persen, kategori: kategoriCapaian(persen)?.nama ?? '-' }
}
function tabelCapaian(d: DataSpmi, indikator = d.indikator): Blok {
  const kode = new Map(d.standar.map((s) => [s.id, s.kode]))
  return T(['No', 'Standar', 'Indikator', 'Target', 'Realisasi', 'Capaian', 'Kategori'], [5, 9, 38, 11, 11, 11, 15],
    indikator.filter((i) => kode.has(i.standar_id)).map((i, n) => {
      const c = nilaiCapaian(d, i)
      return [String(n + 1), kode.get(i.standar_id) ?? '', i.uraian, i.target ? `${i.target}${i.satuan ? ' ' + i.satuan : ''}` : '', c.nilai === null ? '' : String(c.nilai), c.persen === null ? '' : `${c.persen}%`, c.persen === null ? '' : c.kategori]
    }), 5)
}
function cariStandar(d: DataSpmi, judul: string): Standar | null {
  const j = judul.toLowerCase()
  return d.standar.find((s) => j.includes(s.nama.toLowerCase().replace(/^standar\s+/, ''))) ??
    d.standar.find((s) => j.includes(s.kode.toLowerCase())) ??
    (/(tefa|teaching factory|produk|jasa)/.test(j) ? d.standar.find((s) => /tefa|teaching/i.test(s.kode + s.nama)) ?? null : null)
}
const KRITERIA = 'Kriteria capaian: 90–100% sangat baik (dipertahankan dan dikembangkan); 80–89% baik (peningkatan pada aspek tertentu); 70–79% cukup (memerlukan perbaikan); di bawah 70% perlu perbaikan (tindakan korektif prioritas).'

// ---------------------------------------------------------------- templat
type Penyusun = (dok: DokumenTemplat, d: DataSpmi) => Blok[]

const SUSUN: Record<KodeTemplat, Penyusun> = {
  sk_tim: (dok, d) => {
    const timSpmi = /spmi|penjaminan mutu/i.test(dok.judul)
    const tentang = dok.judul.replace(/^SK\s+/i, '').replace(/^surat keputusan\s+/i, '')
    return [
      ...kop(),
      P('KEPUTUSAN KEPALA SMK NEGERI 1 GUNUNG SINDUR', { rata: 'tengah', tebal: true, ukuran: 12 }),
      P(`Nomor: ${dok.nomor || d.siklus?.sk_nomor || '........................................'}`, { rata: 'tengah', jarak: 6 }),
      P('TENTANG', { rata: 'tengah', tebal: true }),
      P(`PEMBENTUKAN ${tentang.toUpperCase()}`, { rata: 'tengah', tebal: true }),
      P(`TAHUN AJARAN ${d.siklus?.tahun_ajaran ?? '..../....'}`, { rata: 'tengah', tebal: true, jarak: 8 }),
      { t: 'daftar', label: 'Menimbang', nomor: 'abjad', items: [
        'bahwa dalam rangka menjamin dan meningkatkan mutu pendidikan secara berkelanjutan, satuan pendidikan wajib melaksanakan sistem penjaminan mutu internal;',
        `bahwa untuk melaksanakan ${d.siklus?.fokus ? 'program ' + d.siklus.fokus : 'program penjaminan mutu'} perlu dibentuk tim yang bertanggung jawab;`,
        'bahwa berdasarkan pertimbangan sebagaimana dimaksud pada huruf a dan huruf b, perlu menetapkan Keputusan Kepala Sekolah.'] },
      { t: 'daftar', label: 'Mengingat', nomor: 'angka', items: [
        'Undang-Undang Nomor 20 Tahun 2003 tentang Sistem Pendidikan Nasional;',
        'Peraturan Pemerintah tentang Standar Nasional Pendidikan yang berlaku;',
        'Peraturan Menteri Pendidikan Dasar dan Menengah Nomor 21 Tahun 2026 tentang Sistem Penjaminan Mutu Internal;',
        '........................................'] },
      P('MEMUTUSKAN', { rata: 'tengah', tebal: true, jarak: 6 }),
      { t: 'daftar', label: 'Menetapkan', nomor: 'tanpa', items: [`Keputusan Kepala SMK Negeri 1 Gunung Sindur tentang Pembentukan ${tentang}.`] },
      { t: 'daftar', label: 'KESATU', nomor: 'tanpa', items: [`Membentuk ${tentang} dengan susunan sebagaimana tercantum dalam lampiran keputusan ini.`] },
      { t: 'daftar', label: 'KEDUA', nomor: 'tanpa', items: ['Tim bertugas menetapkan, memetakan, merencanakan, melaksanakan, mengevaluasi, dan mengendalikan mutu sesuai bidangnya, serta melaporkan hasilnya kepada Kepala Sekolah.'] },
      { t: 'daftar', label: 'KETIGA', nomor: 'tanpa', items: ['Biaya yang timbul akibat keputusan ini dibebankan pada anggaran sekolah yang sah.'] },
      { t: 'daftar', label: 'KEEMPAT', nomor: 'tanpa', items: ['Keputusan ini berlaku sejak tanggal ditetapkan dengan ketentuan akan diperbaiki apabila terdapat kekeliruan.'] },
      ...ttd(d),
      { t: 'halaman' },
      P(`Lampiran Keputusan Kepala SMK Negeri 1 Gunung Sindur tentang Pembentukan ${tentang}`, { tebal: true, jarak: 6 }),
      T(['No', 'Nama', 'Jabatan di sekolah', 'Kedudukan dalam tim'], [7, 38, 27, 28],
        timSpmi ? d.tim.map((t, i) => [String(i + 1), t.nama, t.jabatan_sekolah ?? '', t.peran.replace(/_/g, ' ')]) : [], 10),
    ]
  },

  kebijakan_mutu: (dok, d) => {
    const st = cariStandar(d, dok.judul + ' ' + (d.siklus?.fokus ?? ''))
    const ind = st ? d.indikator.filter((i) => i.standar_id === st.id) : d.indikator.filter((i) => i.target_angka !== null).slice(0, 10)
    return [
      ...kop(), ...kepala(dok.judul, d, dok.nomor),
      H('A. Pendahuluan'), P(d.siklus?.tujuan ?? TITIK),
      H('B. Visi dan Misi Sekolah'), ...garis(3),
      H('C. Pernyataan Kebijakan Mutu'),
      P(`SMK Negeri 1 Gunung Sindur berkomitmen menjalankan penjaminan mutu internal secara berkelanjutan${d.siklus?.fokus ? ` dengan fokus ${d.siklus.fokus}` : ''}, berbasis data, dan melibatkan seluruh warga sekolah serta mitra dunia usaha dan dunia industri.`),
      H('D. Sasaran Mutu'),
      T(['No', 'Sasaran / indikator', 'Target', 'Sumber data'], [7, 55, 15, 23], ind.map((i, n) => [String(n + 1), i.uraian, i.target ? `${i.target}${i.satuan ? ' ' + i.satuan : ''}` : '', i.sumber_data ?? '']), 5),
      H('E. Strategi Pencapaian'),
      { t: 'daftar', label: 'Strategi', nomor: 'angka', items: d.masalah.filter((m) => m.strategi).map((m) => m.strategi!).slice(0, 10).concat(d.masalah.some((m) => m.strategi) ? [] : [TITIK]) },
      H('F. Penutup'), P('Kebijakan mutu ini menjadi acuan seluruh unit kerja dan ditinjau sekurang-kurangnya sekali dalam setahun.'),
      ...ttd(d),
    ]
  },

  standar_mutu: (dok, d) => {
    const st = cariStandar(d, dok.judul)
    const ind = st ? d.indikator.filter((i) => i.standar_id === st.id) : []
    const pj = st?.pj_ptk_id ? d.ptk.get(st.pj_ptk_id) : null
    return [
      ...kop(), ...kepala(dok.judul, d, dok.nomor),
      T(['Unsur', 'Keterangan'], [30, 70], [
        ['Kode standar', st?.kode ?? ''], ['Nama standar', st?.nama ?? dok.judul.replace(/^Dokumen\s+/i, '')],
        ['Penanggung jawab', pj ?? st?.penanggung_jawab ?? ''], ['Tahun ajaran', d.siklus?.tahun_ajaran ?? ''],
      ]),
      H('A. Rasional'), P(st?.uraian ?? TITIK), ...garis(1),
      H('B. Pernyataan Standar dan Indikator'),
      T(['No', 'Pernyataan / indikator', 'Target', 'Sumber data'], [7, 55, 15, 23], ind.map((i, n) => [String(n + 1), i.uraian, i.target ? `${i.target}${i.satuan ? ' ' + i.satuan : ''}` : '', i.sumber_data ?? '']), 5),
      H('C. Strategi Pencapaian'), ...garis(3),
      H('D. Dokumen dan Formulir Terkait'), ...garis(2),
      H('E. Referensi'), P('Standar Nasional Pendidikan; Permendikdasmen 21/2026 tentang SPMI; kebutuhan dunia usaha dan dunia industri.'),
      ...ttd(d),
    ]
  },

  sop: (dok, d) => [
    ...kop(), ...kepala(dok.judul, d),
    T(['Unsur', 'Keterangan'], [30, 70], [['Nomor SOP', dok.nomor ?? ''], ['Tanggal pembuatan', ''], ['Revisi ke', '0'], ['Disahkan oleh', 'Kepala Sekolah'], ['Unit pelaksana', '']]),
    H('1. Tujuan'), ...garis(2), H('2. Ruang Lingkup'), ...garis(2), H('3. Referensi'), ...garis(2), H('4. Definisi'), ...garis(2),
    H('5. Prosedur'),
    T(['No', 'Langkah kerja', 'Pelaksana', 'Waktu', 'Keluaran'], [6, 44, 18, 12, 20], [], 10),
    H('6. Dokumen dan Formulir Terkait'), ...garis(2),
    H('7. Catatan K3 / Budaya Kerja'), ...garis(2),
    ...ttd(d),
  ],

  eds_peta_mutu: (dok, d) => [
    ...kop(), ...kepala(dok.judul, d),
    H('A. Capaian Indikator Mutu'), P(KRITERIA, { ukuran: 9 }), tabelCapaian(d),
    H('B. Rapor Pendidikan'),
    T(['Kode', 'Indikator', 'Nilai', 'Kategori', 'Perubahan'], [10, 45, 13, 16, 16], d.rapor.map((r) => [r.kode, r.nama, r.nilai === null ? '' : String(r.nilai), r.kategori ?? '', r.perubahan === null ? '' : String(r.perubahan)]), 5),
    H('C. Analisis SWOT'),
    T(['Kekuatan (S)', 'Kelemahan (W)'], [50, 50], [[d.siklus?.swot_kekuatan ?? '', d.siklus?.swot_kelemahan ?? '']]),
    T(['Peluang (O)', 'Ancaman (T)'], [50, 50], [[d.siklus?.swot_peluang ?? '', d.siklus?.swot_ancaman ?? '']]),
    H('D. Analisis Kesenjangan dan Prioritas Masalah'),
    T(['No', 'Masalah', 'Kesenjangan', 'Akar masalah', 'Prioritas'], [6, 26, 28, 28, 12], d.masalah.map((m, i) => [String(i + 1), m.judul, m.kesenjangan ?? '', m.akar_masalah ?? '', String(m.prioritas)]), 5),
    H('E. Rekomendasi Program'),
    T(['No', 'Masalah', 'Strategi / rekomendasi'], [6, 40, 54], d.masalah.map((m, i) => [String(i + 1), m.judul, m.strategi ?? '']), 5),
    ...ttd(d, ['Ketua Tim SPMI', orang(d, 'ketua')?.nama ?? TITIK]),
  ],

  rencana_kerja: (dok, d) => {
    const total = d.program.reduce((s, p) => s + (p.anggaran ?? 0), 0)
    return [
      ...kop(), ...kepala(dok.judul, d),
      H('A. Fokus dan Tujuan'), P(`Fokus: ${d.siklus?.fokus ?? TITIK}`), P(`Tujuan: ${d.siklus?.tujuan ?? TITIK}`),
      H('B. Program dan Kegiatan'),
      T(['No', 'Tahap', 'Program / kegiatan', 'Indikator keberhasilan', 'Waktu', 'PJ'], [5, 13, 32, 24, 10, 16],
        d.program.map((p, i) => [String(i + 1), namaTahap(p.tahap), p.nama + (p.kegiatan ? `\n${p.kegiatan}` : ''), p.indikator_keberhasilan ?? p.target_output ?? '', teksTw(p.tw_mulai, p.tw_selesai), namaPj(d, p)]), 5),
      H('C. Rencana Anggaran Biaya (RAB)'),
      { t: 'tabel', kepala: ['No', 'Program', 'Uraian biaya', 'Anggaran', 'Sumber dana'], lebar: [5, 35, 25, 17, 18],
        baris: [...d.program.map((p, i) => [String(i + 1), p.nama, '', rp(p.anggaran), p.sumber_dana ?? '']), ['', 'JUMLAH', '', rp(total), '']],
        tebalBaris: [d.program.length] },
      H('D. Jadwal Pelaksanaan'),
      T(['No', 'Program', 'TW I', 'TW II', 'TW III', 'TW IV'], [5, 55, 10, 10, 10, 10],
        d.program.map((p, i) => [String(i + 1), p.nama, ...[1, 2, 3, 4].map((t) => (p.tw_mulai && t >= p.tw_mulai && t <= (p.tw_selesai ?? p.tw_mulai) ? '✓' : ''))]), 5),
      H('E. Penetapan Penanggung Jawab'),
      T(['No', 'Program', 'Penanggung jawab', 'Keluaran'], [5, 40, 25, 30], d.program.map((p, i) => [String(i + 1), p.nama, namaPj(d, p), p.target_output ?? '']), 5),
      ...ttd(d, ['Ketua Tim SPMI', orang(d, 'ketua')?.nama ?? TITIK]),
    ]
  },

  instrumen_monev: (dok, d) => {
    const p = d.program.find((x) => x.id === dok.program_id)
    const ind = p?.masalah_id ? d.indikator.filter((i) => d.masalah.some((m) => m.id === p.masalah_id && m.indikator_id === i.id)) : []
    const daftar = ind.length ? ind : d.indikator.filter((i) => i.target_angka !== null)
    const kode = new Map(d.standar.map((s) => [s.id, s.kode]))
    return [
      ...kop(), ...kepala(dok.judul, d),
      T(['Unsur', 'Isian'], [30, 70], [
        ['Program / sasaran', p ? `${p.nama}${p.kegiatan ? ` (${p.kegiatan})` : ''}` : ''], ['Waktu', p ? teksTw(p.tw_mulai, p.tw_selesai) : ''],
        ['Pelaksana monev', ''], ['Tanggal', ''], ['Metode', 'Telaah dokumen / observasi / wawancara / angket'],
      ]),
      P(KRITERIA, { ukuran: 9, jarak: 6 }),
      T(['No', 'Std', 'Indikator', 'Target', 'Realisasi', 'Capaian (%)', 'Kategori', 'Bukti / catatan'], [5, 8, 30, 10, 11, 11, 11, 14],
        daftar.map((i, n) => [String(n + 1), kode.get(i.standar_id) ?? '', i.uraian, i.target ? `${i.target}${i.satuan ? ' ' + i.satuan : ''}` : '', '', '', '', '']), 8),
      H('Temuan'), ...garis(3), H('Rekomendasi'), ...garis(3),
      ...ttd(d, ['Petugas monev', TITIK], ['Koordinator Tim Monev', orang(d, 'koordinator_monev')?.nama ?? TITIK]),
    ]
  },

  formulir: (dok, d) => [
    ...kop(), ...kepala(dok.judul, d),
    T(['Unsur', 'Isian'], [30, 70], [['Unit / lokasi', ''], ['Tanggal pemeriksaan', ''], ['Pemeriksa', '']]),
    P('', { jarak: 4 }),
    T(['No', 'Aspek yang diperiksa', 'Ya', 'Tidak', 'Keterangan'], [6, 54, 8, 8, 24], [], 15),
    H('Catatan dan tindak lanjut'), ...garis(3),
    ...ttd(d, ['Pemeriksa', TITIK], ['Penanggung jawab unit', TITIK]),
  ],

  laporan_kegiatan: (dok, d) => {
    const p = d.program.find((x) => x.id === dok.program_id)
    const m = p?.masalah_id ? d.masalah.find((x) => x.id === p.masalah_id) : null
    const bukti = p ? d.bukti.filter((b) => b.program_id === p.id) : []
    return [
      ...kop(), ...kepala(dok.judul, d),
      H('A. Nama Kegiatan'), P(p?.nama ?? TITIK),
      H('B. Latar Belakang'), P(m ? `${m.judul}. ${m.kesenjangan ?? ''} ${m.akar_masalah ? 'Akar masalah: ' + m.akar_masalah : ''}`.trim() : TITIK),
      H('C. Tujuan'), P(p?.tujuan ?? p?.indikator_keberhasilan ?? TITIK),
      H('D. Pelaksanaan'),
      T(['Unsur', 'Keterangan'], [30, 70], [
        ['Waktu', p ? teksTw(p.tw_mulai, p.tw_selesai) : ''], ['Tempat', ''], ['Penanggung jawab', p ? namaPj(d, p) : ''],
        ['Uraian kegiatan', p?.kegiatan ?? ''], ['Sasaran / peserta', ''], ['Anggaran', p ? rp(p.anggaran) : ''],
      ]),
      H('E. Hasil'),
      T(['Target keluaran', 'Indikator keberhasilan', 'Realisasi'], [33, 34, 33], [[p?.target_output ?? '', p?.indikator_keberhasilan ?? '', '']]),
      H('F. Kendala'), ...garis(2), H('G. Tindak Lanjut'), ...garis(2),
      H('H. Lampiran Bukti'),
      T(['No', 'Tanggal', 'Uraian', 'Tautan'], [6, 16, 48, 30], bukti.map((b, i) => [String(i + 1), tanggalIndonesia(b.tanggal), b.uraian, b.tautan ?? '']), 3),
      ...ttd(d, ['Penanggung jawab kegiatan', p ? namaPj(d, p) : TITIK]),
    ]
  },

  laporan_monev: (dok, d) => [
    ...kop(), ...kepala(dok.judul, d),
    H('A. Pendahuluan'), P(`Monitoring, evaluasi, dan audit mutu internal dilaksanakan untuk mengukur ketercapaian standar dan program${d.siklus?.fokus ? ` ${d.siklus.fokus}` : ''} siklus ${d.siklus?.tahun_ajaran ?? ''}.`),
    H('B. Metode'), P('Telaah dokumen, observasi, wawancara, angket, dan analisis data SIMSekolah. ' + KRITERIA),
    H('C. Ketercapaian Indikator'), tabelCapaian(d),
    H('D. Ketercapaian Program'),
    T(['No', 'Program', 'Progres', 'Ketercapaian', 'Hambatan'], [5, 38, 10, 17, 30],
      d.program.filter((p) => p.tahap === 'melaksanakan' || d.evaluasi.some((e) => e.program_id === p.id)).map((p, i) => {
        const e = d.evaluasi.find((x) => x.program_id === p.id)
        return [String(i + 1), p.nama, `${p.progres}%`, KETERCAPAIAN.find((k) => k[0] === e?.ketercapaian)?.[1] ?? '', e?.hambatan ?? '']
      }), 5),
    H('E. Temuan'), ...garis(3),
    H('F. Rekomendasi'),
    T(['No', 'Program', 'Keputusan', 'Tindak lanjut'], [5, 35, 18, 42],
      d.evaluasi.filter((e) => e.keputusan).map((e, i) => [String(i + 1), d.program.find((p) => p.id === e.program_id)?.nama ?? '', KEPUTUSAN.find((k) => k[0] === e.keputusan)?.[1] ?? '', e.tindak_lanjut ?? '']), 3),
    ...ttd(d, ['Koordinator Tim Monev', orang(d, 'koordinator_monev')?.nama ?? TITIK], ['Ketua Tim SPMI', orang(d, 'ketua')?.nama ?? TITIK]),
  ],

  berita_acara: (dok, d) => [
    ...kop(), ...kepala(dok.judul, d, dok.nomor),
    P(`Pada hari ini ............ tanggal ............ bertempat di SMK Negeri 1 Gunung Sindur telah dilaksanakan ${dok.judul.toLowerCase().replace(/^berita acara\s+/, '')} dengan rincian sebagai berikut.`),
    T(['Unsur', 'Keterangan'], [30, 70], [['Pimpinan rapat', orang(d, 'penanggung_jawab')?.nama ?? ''], ['Notulis', ''], ['Jumlah peserta', d.tim.length ? `${d.tim.length} orang (daftar hadir terlampir)` : '']]),
    H('Agenda'),
    { t: 'daftar', label: 'Agenda', nomor: 'angka', items: ['Laporan capaian indikator dan program SPMI', 'Hasil monitoring, evaluasi, dan audit mutu internal', 'Penetapan tindakan korektif, preventif, dan pemeliharaan', 'Rencana tindak lanjut dan rekomendasi siklus berikutnya'] },
    H('Pokok Pembahasan'), ...garis(4),
    H('Keputusan dan Rencana Tindak Lanjut'),
    T(['No', 'Program / temuan', 'Keputusan', 'Tindak lanjut', 'PJ'], [5, 30, 15, 33, 17],
      d.evaluasi.filter((e) => e.keputusan || e.tindak_lanjut).map((e, i) => {
        const p = d.program.find((x) => x.id === e.program_id)
        return [String(i + 1), p?.nama ?? '', KEPUTUSAN.find((k) => k[0] === e.keputusan)?.[1] ?? '', e.tindak_lanjut ?? '', p ? namaPj(d, p) : '']
      }), 5),
    P('Demikian berita acara ini dibuat untuk dipergunakan sebagaimana mestinya.', { jarak: 6 }),
    ...ttd(d, ['Notulis', TITIK], ['Pimpinan Rapat', orang(d, 'penanggung_jawab')?.nama ?? TITIK]),
    { t: 'halaman' },
    P('Daftar Hadir', { tebal: true, rata: 'tengah', jarak: 6 }),
    T(['No', 'Nama', 'Jabatan', 'Tanda tangan'], [6, 40, 30, 24], d.tim.map((t, i) => [String(i + 1), t.nama, t.jabatan_sekolah ?? '', '']), 15),
  ],

  tindakan_korektif: (dok, d) => [
    ...kop(), ...kepala(dok.judul, d),
    P('Keputusan: korektif (program belum efektif), preventif (mencegah masalah serupa), pemeliharaan (program berhasil, dipertahankan).', { ukuran: 9, jarak: 6 }),
    T(['No', 'Program / temuan', 'Ketercapaian', 'Akar masalah / hambatan', 'Keputusan', 'Tindakan', 'PJ', 'Verifikasi'], [4, 18, 11, 17, 11, 17, 11, 11],
      d.evaluasi.map((e, i) => {
        const p = d.program.find((x) => x.id === e.program_id)
        return [String(i + 1), p?.nama ?? '', KETERCAPAIAN.find((k) => k[0] === e.ketercapaian)?.[1] ?? '', e.hambatan ?? '', KEPUTUSAN.find((k) => k[0] === e.keputusan)?.[1] ?? '', e.tindak_lanjut ?? '', p ? namaPj(d, p) : '', '']
      }), 6),
    H('Revisi SOP atau Standar'),
    T(['No', 'Dokumen', 'Bagian yang direvisi', 'Alasan'], [6, 30, 34, 30], [], 3),
    H('Rekomendasi Siklus Berikutnya'),
    { t: 'daftar', label: 'Rekomendasi', nomor: 'angka', items: (() => {
      const r = d.evaluasi.filter((e) => e.bawa_ke_siklus_berikut).map((e) => `${d.program.find((p) => p.id === e.program_id)?.nama ?? ''}${e.tindak_lanjut ? ': ' + e.tindak_lanjut : ''}`)
      return r.length ? r : [TITIK]
    })() },
    ...ttd(d, ['Ketua Tim SPMI', orang(d, 'ketua')?.nama ?? TITIK]),
  ],

  laporan_akhir: (dok, d) => {
    const perTahap = TAHAP.map(([k, v]) => [v, String(d.program.filter((p) => p.tahap === k).length), String(d.program.filter((p) => p.tahap === k && p.status === 'selesai').length)])
    return [
      ...kop(), ...kepala(dok.judul, d),
      H('BAB I PENDAHULUAN'),
      P(`A. Latar belakang. ${d.siklus?.tujuan ?? TITIK}`),
      P('B. Dasar hukum. Undang-Undang Nomor 20 Tahun 2003 tentang Sisdiknas; Standar Nasional Pendidikan; Permendikdasmen Nomor 21 Tahun 2026 tentang SPMI.'),
      P(`C. Fokus siklus. ${d.siklus?.fokus ?? TITIK}`),
      H('BAB II PENETAPAN STANDAR'),
      T(['No', 'Kode', 'Standar', 'Jumlah indikator'], [7, 13, 60, 20], d.standar.map((s, i) => [String(i + 1), s.kode, s.nama, String(d.indikator.filter((x) => x.standar_id === s.id).length)]), 3),
      H('BAB III PEMETAAN MUTU'), tabelCapaian(d),
      T(['No', 'Masalah prioritas', 'Akar masalah'], [6, 47, 47], d.masalah.map((m, i) => [String(i + 1), m.judul, m.akar_masalah ?? '']), 3),
      H('BAB IV PERENCANAAN DAN PELAKSANAAN'),
      T(['Tahap', 'Jumlah program', 'Selesai'], [50, 25, 25], perTahap),
      H('BAB V EVALUASI'),
      T(['No', 'Program', 'Ketercapaian', 'Kondisi akhir'], [5, 40, 18, 37], d.evaluasi.map((e, i) => [String(i + 1), d.program.find((p) => p.id === e.program_id)?.nama ?? '', KETERCAPAIAN.find((k) => k[0] === e.ketercapaian)?.[1] ?? '', e.kondisi_akhir ?? '']), 3),
      H('BAB VI PENGENDALIAN'),
      T(['Keputusan', 'Jumlah program'], [60, 40], KEPUTUSAN.map(([k, v]) => [v, String(d.evaluasi.filter((e) => e.keputusan === k).length)])),
      H('BAB VII PENUTUP DAN REKOMENDASI'), ...garis(4),
      ...ttd(d, ['Ketua Tim SPMI', orang(d, 'ketua')?.nama ?? TITIK]),
    ]
  },

  umum: (dok, d) => [
    ...kop(), ...kepala(dok.judul, d, dok.nomor ?? undefined),
    H('A. Pendahuluan'), ...garis(3), H('B. Isi'), ...garis(6), H('C. Penutup'), ...garis(2),
    ...ttd(d),
  ],
}

export function susunTemplat(dok: DokumenTemplat, d: DataSpmi): Blok[] {
  const k = (TEMPLAT.some((t) => t[0] === dok.templat) ? dok.templat : 'umum') as KodeTemplat
  return SUSUN[k](dok, d)
}

// ---------------------------------------------------------------- teks ketik <-> blok
// Format teks sederhana: "# Judul" (tengah tebal), "## Subjudul" (tebal), "- butir", baris tabel "| a | b |"
// (baris pertama tabel = kepala), "---" = halaman baru. Kop surat selalu ditambahkan saat unduh atau cetak.

/** Mengubah templat menjadi teks yang bisa diketik ulang di SIMS (tanpa kop). */
export function blokKeTeks(blok: Blok[]): string {
  const keluar: string[] = []
  const kopSet = new Set(KOP)
  for (const x of blok) {
    if (x.t === 'halaman') { keluar.push('---'); continue }
    if (x.t === 'p') {
      if (kopSet.has(x.teks)) continue
      const t = x.teks.replace(/\n+$/g, '')
      if (!t.trim()) { if (keluar.length && keluar[keluar.length - 1] !== '') keluar.push(''); continue }
      keluar.push(x.tebal && x.rata === 'tengah' ? `# ${t}` : x.tebal ? `## ${t}` : t)
      continue
    }
    if (x.t === 'daftar') {
      keluar.push(`${x.label}:`)
      x.items.forEach((it, i) => keluar.push(x.nomor === 'tanpa' ? `- ${it}` : `- ${x.nomor === 'abjad' ? String.fromCharCode(97 + i) + '.' : i + 1 + '.'} ${it}`))
      keluar.push('')
      continue
    }
    const sel = (s: string) => s.replace(/\|/g, '/').replace(/\n+/g, ' ').trim()
    keluar.push(`| ${x.kepala.map(sel).join(' | ')} |`)
    x.baris.forEach((r) => keluar.push(`| ${r.map(sel).join(' | ')} |`))
    keluar.push('')
  }
  return keluar.join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/** Mengubah teks ketikan menjadi blok dokumen lengkap dengan kop. */
export function teksKeBlok(teks: string): Blok[] {
  const b: Blok[] = kop()
  const baris = teks.replace(/\r/g, '').split('\n')
  let tabel: string[][] | null = null
  const tutupTabel = () => {
    if (!tabel?.length) { tabel = null; return }
    const n = Math.max(...tabel.map((r) => r.length))
    const rapi = tabel.map((r) => [...r, ...Array(n - r.length).fill('')])
    b.push({ t: 'tabel', kepala: rapi[0], baris: rapi.slice(1), lebar: Array(n).fill(100 / n) })
    tabel = null
  }
  for (const l of baris) {
    const s = l.trim()
    if (s.startsWith('|')) {
      const sel = s.replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim())
      if (sel.every((c) => /^:?-{2,}:?$/.test(c))) continue
      ;(tabel ??= []).push(sel)
      continue
    }
    tutupTabel()
    if (s === '---') b.push({ t: 'halaman' })
    else if (s.startsWith('# ')) b.push(P(s.slice(2), { rata: 'tengah', tebal: true, ukuran: 12 }))
    else if (s.startsWith('## ')) b.push(H(s.slice(3)))
    else if (s.startsWith('- ')) b.push(P('•  ' + s.slice(2), { lekuk: 4 }))
    else b.push(P(s, { jarak: s ? 3 : 6 }))
  }
  tutupTabel()
  return b
}

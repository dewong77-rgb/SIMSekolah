// Pembaca berkas unduhan Rapor Pendidikan (PBD .xlsx) untuk SPMI.
// Mendukung dua bentuk laporan: 2021 (kolom pembanding, skala 1-3) dan 2022 ke atas
// (skor, perubahan, peringkat). Lembar rekomendasi prioritas ikut dibaca.
import type { Workbook, Worksheet, CellValue } from 'exceljs'

export type IndikatorImpor = {
  kode: string; nama: string; nilai: number | null; kategori: 'baik' | 'sedang' | 'kurang' | null
  perubahan: number | null; induk: string; level: number; urutan: number; label: string | null
  definisi: string | null; definisi_capaian: string | null; satuan: '%' | null; rentang: string | null
  nilai_lalu: number | null; peringkat_provinsi: string | null; peringkat_nasional: string | null; sumber: string | null
  rincian: { label: string; nilai: number | null; lalu: number | null }[] | null
  pembanding: { serupa: number | null; kabkota: number | null; provinsi: number | null; nasional: number | null } | null
}
export type RekomendasiImpor = {
  nomor: number; indikator_kode: string | null; indikator_nama: string; capaian: string | null; skor: number | null
  akar_utama: string | null; akar_kode: string | null; akar_nama: string | null
  kegiatan: string | null; inspirasi: string | null; tautan: string | null; arkas: string | null
}
export type HasilBaca = {
  tahun: number | null; diperbarui: string | null; indikator: IndikatorImpor[]; rekomendasi: RekomendasiImpor[]; peringatan: string[]
}

export function teks(v: CellValue | undefined): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return v.trim()
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'object') {
    const o = v as unknown as Record<string, unknown>
    if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((x) => x.text).join('').trim()
    if ('result' in o) return teks(o.result as CellValue)
    if (typeof o.text === 'string') return o.text.trim()
    if ('error' in o) return ''
  }
  return String(v).trim()
}

/** "97,78%" -> 97.78, "1.92" -> 1.92, "Tidak Tersedia" -> null. */
export function bilangan(s: string): number | null {
  let t = s.replace(/%/g, '').replace(/\s/g, '')
  if (!t || !/^[+-]?[\d.,]+$/.test(t)) return null
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.')
  const n = Number(t)
  return Number.isFinite(n) ? Math.round(n * 10000) / 10000 : null
}

/** "Naik 6,66%" -> 6.66, "Turun 22,84" -> -22.84, "Tidak berubah" -> 0. */
export function perubahanDari(s: string): number | null {
  const t = s.trim().toLowerCase()
  if (t.startsWith('tidak berubah')) return 0
  const m = /^(naik|turun)\s+([\d.,]+)/.exec(t)
  if (!m) return null
  const n = bilangan(m[2])
  return n === null ? null : m[1] === 'turun' ? -n : n
}

export function kategoriDari(label: string): IndikatorImpor['kategori'] {
  const k = label.trim().split(/[\s(]/)[0].toLowerCase()
  return k === 'baik' || k === 'sedang' || k === 'kurang' ? k : null
}

const KODE = /^[A-F]\.\d+(\.(\d+|skor))?$/i
const indukDari = (kode: string) => kode.split('.').slice(0, 2).join('.')
const levelDari = (kode: string) => (kode.split('.').length > 2 ? 2 : 1)
const kosong = (s: string) => (s ? s : null)

function baris(ws: Worksheet): string[][] {
  const out: string[][] = []
  ws.eachRow({ includeEmpty: true }, (row, i) => {
    const r: string[] = []
    for (let c = 1; c <= Math.max(ws.columnCount, 13); c++) r.push(teks(row.getCell(c).value))
    out[i - 1] = r
  })
  for (let i = 0; i < out.length; i++) if (!out[i]) out[i] = []
  return out
}

function cariDiperbarui(rs: string[][]): string | null {
  for (const r of rs.slice(0, 8)) for (const c of r) {
    const m = /Laporan diperbarui\s+(.+)/i.exec(c)
    if (m) return m[1].trim()
  }
  return null
}

function bacaLaporan2021(rs: string[][], kepala: number, hasil: HasilBaca) {
  let urutan = 0
  for (const r of rs.slice(kepala + 1)) {
    const kode = r[0]?.trim(); if (!kode || !KODE.test(kode)) continue
    const nama = r[1]; const label = r[3]
    const nilaiT = r[2]; const nilai = bilangan(nilaiT)
    const induk = indukDari(kode)
    const lalu = hasil.indikator[hasil.indikator.length - 1]
    if (/^Proporsi peserta didik/i.test(nama) && lalu && lalu.kode === kode) {
      (lalu.rincian ??= []).push({ label, nilai, lalu: null }); continue
    }
    const lv = Number(r[12]); const tidakAda = /belum tersedia/i.test(nilaiT)
    hasil.indikator.push({
      kode, nama, nilai: tidakAda ? null : nilai, kategori: kategoriDari(label), perubahan: null, induk,
      level: lv === 1 || lv === 2 ? lv : levelDari(kode), urutan: ++urutan, label: kosong(label),
      definisi: kosong(r[9]), definisi_capaian: kosong(r[10]), satuan: nilaiT.includes('%') ? '%' : null,
      rentang: kosong(r[8]), nilai_lalu: null, peringkat_provinsi: null, peringkat_nasional: null,
      sumber: r[11] ? `Pengkinian ${r[11]}` : null, rincian: null,
      pembanding: { serupa: bilangan(r[4]), kabkota: bilangan(r[5]), provinsi: bilangan(r[6]), nasional: bilangan(r[7]) },
    })
  }
}

function bacaLaporanBaru(rs: string[][], kepala: number, hasil: HasilBaca) {
  let urutan = 0
  let induk: IndikatorImpor | null = null
  for (const r of rs.slice(kepala + 1)) {
    const kode = r[0]?.trim()
    const [nama, ...def] = (r[1] ?? '').split('\n')
    if (!nama?.trim()) continue
    const nilaiT = r[3] ?? ''
    if (!kode) {
      if (induk && /^Proporsi/i.test(nama)) (induk.rincian ??= []).push({ label: r[2], nilai: bilangan(nilaiT), lalu: bilangan(r[6] ?? '') })
      continue
    }
    if (!KODE.test(kode)) continue
    const label = r[2] ?? ''
    const x: IndikatorImpor = {
      kode, nama: kode.toLowerCase().endsWith('.skor') ? `Skor ${nama.trim().toLowerCase()}` : nama.trim(),
      nilai: bilangan(nilaiT), kategori: kategoriDari(label), perubahan: perubahanDari(r[5] ?? ''),
      induk: indukDari(kode), level: levelDari(kode), urutan: ++urutan, label: kosong(label),
      definisi: kosong(def.join(' ').trim()), definisi_capaian: kosong(r[4] ?? ''),
      satuan: nilaiT.includes('%') ? '%' : null, rentang: null, nilai_lalu: bilangan(r[6] ?? ''),
      peringkat_provinsi: kosong(/^peringkat/i.test(r[7] ?? '') ? r[7] : ''),
      peringkat_nasional: kosong(/^peringkat/i.test(r[8] ?? '') ? r[8] : ''),
      sumber: kosong(r[9] ?? ''), rincian: null, pembanding: null,
    }
    // 2022 menulis perubahan sebagai persen relatif ("Naik 8727,47%"); pakai selisih poin agar seragam.
    if ((r[5] ?? '').includes('%') && x.nilai !== null && x.nilai_lalu !== null) x.perubahan = Math.round((x.nilai - x.nilai_lalu) * 100) / 100
    hasil.indikator.push(x)
    if (x.level === 1) induk = x
  }
}

const pecahKode = (s: string): [string | null, string] => {
  const m = /^([A-F]\.\d+(?:\.\d+)?)\s+(.*)$/s.exec(s.trim())
  return m ? [m[1], m[2].trim()] : [null, s.trim()]
}
const gabung = (a: string | null, b: string) => (b ? (a ? `${a}\n${b}` : b) : a)

function bacaRekomendasi(rs: string[][], hasil: HasilBaca) {
  const kepala = rs.findIndex((r) => r[0]?.trim() === 'No')
  if (kepala < 0) return
  const h = rs[kepala].map((c) => c.toLowerCase())
  const bentuk = rs[kepala + 1]?.some((c) => /^Level 1/i.test(c)) ? 'baru' : h[5]?.startsWith('kategori') ? '2021' : '2022'
  let kini: RekomendasiImpor | null = null
  for (const r of rs.slice(kepala + 1)) {
    const no = Number(r[0])
    if (Number.isInteger(no) && no > 0 && r[1]) {
      const [ik, inama] = pecahKode(r[1])
      kini = { nomor: no, indikator_kode: ik, indikator_nama: inama, capaian: kosong(r[2]), skor: bilangan(r[3]),
        akar_utama: null, akar_kode: null, akar_nama: null, kegiatan: null, inspirasi: null, tautan: null, arkas: null }
      if (bentuk === 'baru') {
        kini.akar_utama = kosong(r[4]); const [ak, an] = pecahKode(r[5] ?? ''); kini.akar_kode = ak; kini.akar_nama = kosong(an)
        kini.kegiatan = kosong(r[6]); kini.inspirasi = kosong(r[7]); kini.tautan = kosong(r[8]); kini.arkas = kosong(r[9])
      } else if (bentuk === '2022') {
        kini.akar_nama = kosong(r[4]); kini.kegiatan = kosong(r[5]); kini.inspirasi = kosong(r[6]); kini.tautan = kosong(r[7]); kini.arkas = kosong(r[8])
      } else {
        kini.akar_nama = kosong([r[4], r[5] && `(${r[5]}${r[6] ? `, ${r[6]}` : ''})`].filter(Boolean).join(' '))
        kini.kegiatan = kosong(r[7])
      }
      hasil.rekomendasi.push(kini)
    } else if (kini && !r[0]) {
      if (bentuk === '2022') { kini.inspirasi = gabung(kini.inspirasi, r[6] ?? ''); kini.kegiatan = gabung(kini.kegiatan, r[5] ?? '') }
      else if (bentuk === '2021') kini.kegiatan = gabung(kini.kegiatan, r[7] ?? '')
      else { kini.inspirasi = gabung(kini.inspirasi, r[7] ?? ''); kini.kegiatan = gabung(kini.kegiatan, r[6] ?? '') }
    }
  }
}

export function bacaBukuRapor(wb: Workbook, namaBerkas = ''): HasilBaca {
  const hasil: HasilBaca = { tahun: null, diperbarui: null, indikator: [], rekomendasi: [], peringatan: [] }
  const lap = wb.worksheets.find((w) => /LAPORAN RAPOR/i.test(w.name))
  if (!lap) { hasil.peringatan.push('Lembar "LAPORAN RAPOR" tidak ditemukan. Pastikan berkas unduhan PBD dari laman Rapor Pendidikan.'); return hasil }
  const rs = baris(lap)
  hasil.diperbarui = cariDiperbarui(rs)
  const k2021 = rs.findIndex((r) => /^Nomor Indikator/i.test(r[0] ?? ''))
  const kBaru = rs.findIndex((r) => r[0]?.trim() === 'No' && /Indikator/i.test(r[1] ?? ''))
  if (k2021 >= 0) bacaLaporan2021(rs, k2021, hasil)
  else if (kBaru >= 0) {
    bacaLaporanBaru(rs, kBaru, hasil)
    const m = /(20\d\d)/.exec(rs[kBaru][3] ?? '') ?? /(20\d\d)/.exec(rs[kBaru][2] ?? '')
    if (m) hasil.tahun = Number(m[1])
  } else hasil.peringatan.push('Baris judul tabel laporan tidak dikenali.')

  if (!hasil.tahun) {
    const judul = wb.worksheets.flatMap((w) => [teks(w.getCell('A1').value)]).join(' ')
    const m = /TAHUN\s+(20\d\d)/i.exec(judul) ?? /DATA[-_ ](20\d\d)/i.exec(namaBerkas) ?? /(20\d\d)/.exec(namaBerkas)
    if (m) hasil.tahun = Number(m[1])
  }
  const rek = wb.worksheets.find((w) => /PRIORITAS/i.test(w.name))
  if (rek) { const rr = baris(rek); bacaRekomendasi(rr, hasil); hasil.diperbarui ??= cariDiperbarui(rr) }

  const ganda = hasil.indikator.map((x) => x.kode).filter((k, i, a) => a.indexOf(k) !== i)
  if (ganda.length) {
    hasil.peringatan.push(`Kode ganda dilewati: ${[...new Set(ganda)].join(', ')}.`)
    hasil.indikator = hasil.indikator.filter((x, i, a) => a.findIndex((y) => y.kode === x.kode) === i)
  }
  if (!hasil.tahun) hasil.peringatan.push('Tahun rapor tidak terbaca. Pilih tahunnya sendiri.')
  if (!hasil.indikator.length) hasil.peringatan.push('Tidak ada indikator yang terbaca.')
  return hasil
}

export async function bacaBerkasRapor(file: File): Promise<HasilBaca> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  return bacaBukuRapor(wb, file.name)
}

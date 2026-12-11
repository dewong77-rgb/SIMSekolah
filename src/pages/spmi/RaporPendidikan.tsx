// Paket C + H: Rapor Pendidikan sebagai bahan tahap memetakan.
// Isi datang dari unggahan berkas PBD (.xlsx) atau isian manual. Halaman ini menampilkan kondisi
// sekolah (tren, indikator yang perlu perhatian, rekomendasi prioritas) dan menautkannya ke masalah SPMI.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import {
  DIMENSI_RAPOR, KOLOM_RAPOR, SARAN_RAPOR, angka, hakSpmi, kosong, nilaiSeragam, standarRapor,
  type ImporRapor, type Rapor, type RekomendasiRapor, type Siklus,
} from '../../lib/spmi'
import Pager, { efektif } from '../../components/Pager'
import UnggahRapor from './UnggahRapor'

const KATEGORI = [['baik', 'Baik'], ['sedang', 'Sedang'], ['kurang', 'Kurang']] as const
const WARNA_KAT: Record<string, [string, string]> = { baik: ['#e3f1e6', '#1d5e2c'], sedang: ['#fdf1d8', '#7a5200'], kurang: ['#fbe3e1', '#9b1c12'] }
const GARIS = '#4f74a8'

export function Kat({ k }: { k: string | null }) {
  if (!k) return <span className="catatan">-</span>
  const [bg, fg] = WARNA_KAT[k] ?? ['#eef1f5', '#333']
  return <span style={{ background: bg, color: fg, borderRadius: 99, padding: '1px 9px', fontSize: '.78rem', fontWeight: 600, whiteSpace: 'nowrap' }}>{KATEGORI.find((x) => x[0] === k)?.[1] ?? k}</span>
}
const fmt = (n: number | null, satuan?: string | null) => (n === null ? '-' : `${n.toLocaleString('id-ID', { maximumFractionDigits: 2 })}${satuan === '%' ? '%' : ''}`)
const fmtUbah = (n: number | null) => (n === null ? '' : n === 0 ? 'tetap' : `${n > 0 ? '▲' : '▼'} ${Math.abs(n).toLocaleString('id-ID', { maximumFractionDigits: 2 })}`)
const peringkatPendek = (s: string | null) => (s ? s.replace(/^Peringkat\s+/i, '') : '-')

function Garis({ titik, tahun }: { titik: (number | null)[]; tahun: number[] }) {
  const w = 132, h = 38, p = 5
  const ada = titik.map((v, i) => [i, v] as const).filter((x): x is readonly [number, number] => x[1] !== null)
  if (ada.length === 0) return <svg width={w} height={h} aria-hidden="true" />
  const x = (i: number) => p + (i * (w - 2 * p)) / Math.max(titik.length - 1, 1)
  const y = (v: number) => h - p - (Math.min(Math.max(v, 0), 100) / 100) * (h - 2 * p)
  const label = ada.map(([i, v]) => `${tahun[i]}: ${fmt(v)}`).join(', ')
  return (
    <svg width={w} height={h} role="img" aria-label={`Tren ${label}`}>
      <line x1={p} x2={w - p} y1={y(50)} y2={y(50)} stroke="#e2e8f0" strokeDasharray="2 3" />
      <polyline fill="none" stroke={GARIS} strokeWidth={2} strokeLinejoin="round" points={ada.map(([i, v]) => `${x(i)},${y(v)}`).join(' ')} />
      {ada.map(([i, v]) => <circle key={i} cx={x(i)} cy={y(v)} r={i === ada[ada.length - 1][0] ? 3.5 : 2.2} fill={GARIS} stroke="#fff" strokeWidth={1}><title>{`${tahun[i]}: ${fmt(v)}`}</title></circle>)}
    </svg>
  )
}

export default function RaporPendidikan({ izin, siklus }: { izin: string[]; siklus: Siklus | null }) {
  const bolehTulis = hakSpmi(izin).penuh
  const bolehKelola = izin.includes('kelola')
  const [data, setData] = useState<Rapor[]>([])
  const [rekom, setRekom] = useState<RekomendasiRapor[]>([])
  const [impor, setImpor] = useState<ImporRapor[]>([])
  const [masalahRapor, setMasalahRapor] = useState<Set<string>>(new Set())
  const [tahun, setTahun] = useState<number>(new Date().getFullYear())
  const [form, setForm] = useState<Partial<Rapor> & { nilaiTeks?: string; perubahanTeks?: string } | null>(null)
  const [bukaUnggah, setBukaUnggah] = useState(false)
  const [galat, setGalat] = useState('')
  const [info, setInfo] = useState('')
  const [sibuk, setSibuk] = useState(false)
  const [cari, setCari] = useState('')
  const [lingkup, setLingkup] = useState<'utama' | 'semua'>('utama')
  const [kat, setKat] = useState('')
  const [buka, setBuka] = useState<string | null>(null)
  const [hal, setHal] = useState(1)
  const [ukuran, setUkuran] = useState(10)
  const [halP, setHalP] = useState(1)
  const [ukuranP, setUkuranP] = useState(10)
  const [halR, setHalR] = useState(1)
  const [ukuranR, setUkuranR] = useState(10)

  const baca = useCallback(async () => {
    const [r, k, i, m] = await Promise.all([
      supabase.from('spmi_rapor').select(KOLOM_RAPOR).order('tahun', { ascending: false }).order('urutan', { nullsFirst: false }).order('kode'),
      supabase.from('spmi_rapor_rekomendasi').select('*').order('tahun', { ascending: false }).order('nomor'),
      supabase.from('spmi_rapor_impor').select('tahun,berkas_nama,diperbarui,jumlah_indikator,jumlah_rekomendasi,pada'),
      siklus ? supabase.from('spmi_masalah').select('rapor_id').eq('siklus_id', siklus.id).not('rapor_id', 'is', null) : Promise.resolve({ data: [], error: null }),
    ])
    if (r.error) return setGalat(r.error.message)
    const d = (r.data ?? []) as unknown as Rapor[]
    setData(d); setRekom((k.data ?? []) as RekomendasiRapor[]); setImpor((i.data ?? []) as ImporRapor[])
    setMasalahRapor(new Set(((m.data ?? []) as { rapor_id: string }[]).map((x) => x.rapor_id)))
    if (d.length) setTahun((t) => (d.some((x) => x.tahun === t) ? t : Math.max(...d.map((x) => x.tahun))))
  }, [siklus])
  useEffect(() => { void baca() }, [baca])
  useEffect(() => { setHal(1) }, [tahun, cari, lingkup, kat])
  useEffect(() => { setHalP(1); setHalR(1) }, [tahun])

  const daftarTahun = useMemo(() => {
    const s = new Set(data.map((x) => x.tahun)); s.add(tahun)
    return [...s].sort((a, b) => b - a)
  }, [data, tahun])
  const semuaTahun = useMemo(() => [...new Set(data.map((x) => x.tahun))].sort((a, b) => a - b), [data])
  const baris = data.filter((x) => x.tahun === tahun)
  const utama = baris.filter((x) => (x.level ?? 1) === 1)
  const sumber = impor.find((x) => x.tahun === tahun)
  const rekomTahun = rekom.filter((x) => x.tahun === tahun)
  const hitung = (k: string | null) => utama.filter((x) => x.kategori === k).length
  const turun = utama.filter((x) => (x.perubahan ?? 0) < 0).length
  const perhatian = baris.filter((x) => x.kategori === 'kurang' || x.kategori === 'sedang')
    .sort((a, b) => (a.kategori === b.kategori ? (a.urutan ?? 0) - (b.urutan ?? 0) : a.kategori === 'kurang' ? -1 : 1))

  const tersaring = baris.filter((x) => (lingkup === 'semua' || (x.level ?? 1) === 1) && (!kat || (kat === 'kosong' ? !x.kategori : x.kategori === kat)) &&
    (!cari.trim() || `${x.kode} ${x.nama}`.toLowerCase().includes(cari.trim().toLowerCase())))
  const tampil = tersaring.slice((hal - 1) * efektif(ukuran), hal * efektif(ukuran))
  const perhatianTampil = perhatian.slice((halP - 1) * efektif(ukuranP), halP * efektif(ukuranP))
  const rekomTampil = rekomTahun.slice((halR - 1) * efektif(ukuranR), halR * efektif(ukuranR))

  async function simpan(e: FormEvent) {
    e.preventDefault(); if (!form) return; setGalat(''); setInfo('')
    if (!form.kode?.trim() || !form.nama?.trim()) return setGalat('Kode dan nama indikator wajib diisi.')
    const nilai = angka(form.nilaiTeks ?? null), perubahan = angka(form.perubahanTeks ?? null)
    if ((form.nilaiTeks?.trim() && nilai === null) || (form.perubahanTeks?.trim() && perubahan === null)) return setGalat('Nilai dan perubahan harus berupa bilangan.')
    const kode = form.kode.trim()
    const isi = { tahun, kode, nama: form.nama.trim(), nilai, perubahan, kategori: form.kategori || null, catatan: kosong(form.catatan),
      induk: kode.split('.').slice(0, 2).join('.'), level: kode.split('.').length > 2 ? 2 : 1 }
    setSibuk(true)
    const r = form.id ? await supabase.from('spmi_rapor').update(isi).eq('id', form.id) : await supabase.from('spmi_rapor').insert(isi)
    setSibuk(false)
    if (r.error) return setGalat(r.error.code === '23505' ? 'Kode itu sudah ada untuk tahun ini.' : r.error.message)
    setForm(null); setInfo('Indikator Rapor Pendidikan tersimpan.'); void baca()
  }

  async function hapus(x: Rapor) {
    if (!window.confirm(`Hapus ${x.kode} ${x.nama} tahun ${x.tahun}?`)) return
    const r = await supabase.from('spmi_rapor').delete().eq('id', x.id)
    if (r.error) return setGalat(r.error.message)
    setForm(null); void baca()
  }

  async function jadikanMasalah(x: Rapor) {
    if (!siklus) return setGalat('Buka siklus SPMI dulu agar masalah bisa dicatat.')
    setGalat(''); setInfo(''); setSibuk(true)
    const r = await supabase.from('spmi_masalah').insert({
      siklus_id: siklus.id, rapor_id: x.id, judul: `${x.kode} ${x.nama}`, prioritas: x.kategori === 'kurang' ? 1 : 2,
      kesenjangan: `Rapor Pendidikan ${x.tahun}: ${fmt(x.nilai, x.satuan)}, kategori ${x.kategori}${x.perubahan !== null ? `, ${fmtUbah(x.perubahan)} dari tahun lalu` : ''}.`,
    })
    setSibuk(false)
    if (r.error) return setGalat(r.error.message)
    setInfo(`${x.kode} dicatat sebagai masalah siklus ${siklus.tahun_ajaran}. Lengkapi akar masalah dan programnya di tab Masalah dan program.`); void baca()
  }

  // Tren indikator utama per dimensi, dari tahun rapor terpilih.
  const perDimensi = useMemo(() => {
    const g = new Map<string, Rapor[]>()
    for (const x of utama) { const d = x.kode[0]; g.set(d, [...(g.get(d) ?? []), x]) }
    return [...g.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [utama])

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      {galat && <p className="kartu galat" role="alert">{galat}</p>}
      {info && <p className="kartu" role="status">{info}</p>}

      <div className="aksi" style={{ alignItems: 'center', marginTop: 0 }}>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>Tahun rapor
          <select value={tahun} onChange={(e) => setTahun(Number(e.target.value))}>
            {daftarTahun.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        {bolehTulis && <button className="tombol tombol-isi" onClick={() => setBukaUnggah((b) => !b)}>{bukaUnggah ? 'Tutup unggah' : 'Unggah berkas Rapor (.xlsx)'}</button>}
        {bolehTulis && <button className="tombol" onClick={() => setForm({})}>Tambah indikator manual</button>}
      </div>
      <p className="catatan" style={{ margin: '6px 0 0', overflowWrap: 'anywhere' }}>
        {sumber ? <>Sumber: {sumber.berkas_nama ?? 'isian manual'}{sumber.diperbarui ? `, laporan diperbarui ${sumber.diperbarui}` : ''}. </> : baris.length ? 'Sumber: isian manual. ' : ''}
        Unduh berkas PBD dari laman Rapor Pendidikan satuan pendidikan, lalu unggah di sini. Isi tahun yang sama akan diganti; indikator yang sudah dijadikan masalah tetap disimpan.
      </p>

      {bukaUnggah && bolehTulis && <UnggahRapor adaTahun={semuaTahun} selesai={(t, pesan) => { setBukaUnggah(false); setInfo(pesan); setTahun(t); void baca() }} />}

      {form && (
        <form className="form kartu jarak" onSubmit={simpan} style={{ display: 'grid', gap: 10, maxWidth: 720 }}>
          <h3 style={{ margin: 0 }}>{form.id ? 'Ubah' : 'Tambah'} indikator Rapor Pendidikan {tahun}</h3>
          <div className="grid grid-2">
            <label>Kode<input value={form.kode ?? ''} onChange={(e) => setForm((x) => x && { ...x, kode: e.target.value })} placeholder="Contoh: A.1" list="saran-rapor" /></label>
            <label>Nama<input value={form.nama ?? ''} onChange={(e) => setForm((x) => x && { ...x, nama: e.target.value })} /></label>
          </div>
          <datalist id="saran-rapor">{SARAN_RAPOR.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</datalist>
          <div className="grid grid-3">
            <label>Nilai<input inputMode="decimal" value={form.nilaiTeks ?? ''} onChange={(e) => setForm((x) => x && { ...x, nilaiTeks: e.target.value })} /></label>
            <label>Kategori
              <select value={form.kategori ?? ''} onChange={(e) => setForm((x) => x && { ...x, kategori: (e.target.value || null) as Rapor['kategori'] })}>
                <option value="">-</option>
                {KATEGORI.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label>Perubahan dari tahun lalu<input inputMode="decimal" value={form.perubahanTeks ?? ''} onChange={(e) => setForm((x) => x && { ...x, perubahanTeks: e.target.value })} /></label>
          </div>
          <label>Catatan<textarea rows={2} value={form.catatan ?? ''} onChange={(e) => setForm((x) => x && { ...x, catatan: e.target.value })} /></label>
          <div className="aksi" style={{ marginTop: 0 }}>
            <button className="tombol tombol-isi" disabled={sibuk}>Simpan</button>
            <button type="button" className="tombol" onClick={() => setForm(null)}>Batal</button>
          </div>
        </form>
      )}

      {baris.length === 0 ? (
        <div className="kartu jarak"><p className="catatan" style={{ margin: 0 }}>Belum ada data Rapor Pendidikan tahun {tahun}.{bolehTulis ? ' Unggah berkas PBD untuk mengisinya.' : ''}</p></div>
      ) : (
        <>
          <h3 className="jarak" style={{ marginBottom: 6 }}>Kondisi sekolah menurut Rapor Pendidikan {tahun}</h3>
          <div className="spmi-petak-rapor">
            {([['baik', 'Baik'], ['sedang', 'Sedang'], ['kurang', 'Kurang']] as const).map(([k, v]) => (
              <div key={k} className="kartu" style={{ margin: 0, borderTop: `4px solid ${WARNA_KAT[k][1]}` }}>
                <div className="catatan">Indikator utama {v.toLowerCase()}</div>
                <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{hitung(k)}<span className="catatan" style={{ fontSize: '.9rem', fontWeight: 400 }}> dari {utama.length}</span></div>
              </div>
            ))}
            <div className="kartu" style={{ margin: 0, borderTop: '4px solid #64748b' }}>
              <div className="catatan">Indikator utama turun dari tahun lalu</div>
              <div style={{ fontSize: '1.8rem', fontWeight: 700 }}>{turun}<span className="catatan" style={{ fontSize: '.9rem', fontWeight: 400 }}> dari {utama.filter((x) => x.perubahan !== null).length}</span></div>
            </div>
          </div>

          <div className="kartu jarak">
            <h3 style={{ margin: '0 0 4px' }}>Tren indikator utama {semuaTahun[0]}–{semuaTahun[semuaTahun.length - 1]}</h3>
            <p className="catatan" style={{ margin: '0 0 10px' }}>Skala 0–100. Rapor 2021 memakai skala 1–3, jadi titik 2021 diambil dari kolom "tahun lalu" pada rapor 2022. Garis putus-putus menandai nilai 50.</p>
            {perDimensi.map(([d, xs]) => (
              <div key={d} style={{ marginBottom: 12 }}>
                <div style={{ fontWeight: 600, margin: '6px 0' }}>{d}. {DIMENSI_RAPOR[d] ?? 'Lainnya'}</div>
                <div className="spmi-tren">
                  {xs.map((x) => (
                    <div key={x.id} className="spmi-tren-butir">
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'baseline' }}>
                        <span style={{ fontSize: '.82rem' }}><b>{x.kode}</b> {x.nama}</span>
                        <Kat k={x.kategori} />
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <Garis titik={semuaTahun.map((t) => nilaiSeragam(data, x.kode, t))} tahun={semuaTahun} />
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontWeight: 700 }}>{fmt(x.nilai, x.satuan)}</div>
                          <div className="catatan" style={{ fontSize: '.75rem' }}>{fmtUbah(x.perubahan)}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="kartu jarak">
            <h3 style={{ margin: '0 0 4px' }}>Perlu perhatian ({perhatian.length})</h3>
            <p className="catatan" style={{ margin: '0 0 10px' }}>Indikator berkategori kurang dan sedang, termasuk subindikator. Kolom standar memakai padanan bawaan Rapor ke standar SPMI. Indikator kurang menjadi kandidat masalah prioritas.</p>
            {perhatian.length === 0 ? <p className="catatan">Tidak ada indikator kurang atau sedang.</p> : (
              <div style={{ overflowX: 'auto' }}>
                <table className="tabel">
                  <thead><tr><th>Indikator</th><th>Nilai</th><th>Kategori</th><th>Perubahan</th><th>Peringkat provinsi</th><th>Standar</th><th /></tr></thead>
                  <tbody>
                    {perhatianTampil.map((x) => (
                      <tr key={x.id}>
                        <td><b>{x.kode}</b> {x.nama}</td>
                        <td>{fmt(x.nilai, x.satuan)}</td>
                        <td><Kat k={x.kategori} /></td>
                        <td>{fmtUbah(x.perubahan) || '-'}</td>
                        <td>{peringkatPendek(x.peringkat_provinsi)}</td>
                        <td>{standarRapor(x.kode) ?? '-'}</td>
                        <td>{masalahRapor.has(x.id) ? <span className="catatan">Sudah jadi masalah</span>
                          : bolehTulis && siklus ? <button className="tombol" disabled={sibuk} onClick={() => jadikanMasalah(x)}>Jadikan masalah</button> : null}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {perhatian.length > 10 && <Pager halaman={halP} total={perhatian.length} ukuran={ukuranP} ke={setHalP} ubahUkuran={setUkuranP} />}
          </div>

          {rekomTahun.length > 0 && (
            <div className="kartu jarak">
              <h3 style={{ margin: '0 0 4px' }}>Rekomendasi prioritas {tahun} ({rekomTahun.length})</h3>
              <p className="catatan" style={{ margin: '0 0 10px' }}>Dari lembar rekomendasi PBD. Pasangan indikator prioritas dan akar masalah ini bahan utama menyusun program SPMI.</p>
              <div style={{ overflowX: 'auto' }}>
                <table className="tabel">
                  <thead><tr><th>No</th><th>Indikator prioritas</th><th>Akar masalah</th><th>Kegiatan benahi</th></tr></thead>
                  <tbody>
                    {rekomTampil.map((x) => (
                      <tr key={x.id}>
                        <td>{x.nomor}</td>
                        <td><b>{x.indikator_kode}</b> {x.indikator_nama}<div className="catatan">{x.capaian}{x.skor !== null ? ` · ${fmt(x.skor)}` : ''}</div></td>
                        <td>{x.akar_kode ? <b>{x.akar_kode} </b> : null}{x.akar_nama ?? '-'}</td>
                        <td style={{ minWidth: 260 }}><span style={{ whiteSpace: 'pre-line' }}>{x.kegiatan ?? '-'}</span>
                          {x.tautan && /^https?:\/\//.test(x.tautan) && <div><a href={x.tautan} target="_blank" rel="noreferrer">Materi referensi</a></div>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {rekomTahun.length > 10 && <Pager halaman={halR} total={rekomTahun.length} ukuran={ukuranR} ke={setHalR} ubahUkuran={setUkuranR} />}
            </div>
          )}

          <div className="kartu jarak">
            <h3 style={{ margin: '0 0 8px' }}>Semua indikator {tahun}</h3>
            <div className="aksi" style={{ alignItems: 'center', marginTop: 0 }}>
              <input type="search" placeholder="Cari kode atau nama indikator" value={cari} onChange={(e) => setCari(e.target.value)} aria-label="Cari indikator" style={{ minWidth: 220 }} />
              <select value={lingkup} onChange={(e) => setLingkup(e.target.value as 'utama' | 'semua')} aria-label="Tingkat indikator">
                <option value="utama">Indikator utama</option><option value="semua">Termasuk subindikator</option>
              </select>
              <select value={kat} onChange={(e) => setKat(e.target.value)} aria-label="Kategori">
                <option value="">Semua kategori</option>
                {KATEGORI.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                <option value="kosong">Tanpa kategori</option>
              </select>
            </div>
            <div style={{ overflowX: 'auto', marginTop: 8 }}>
              <table className="tabel">
                <thead><tr><th>Kode</th><th>Indikator</th><th>Nilai</th><th>Kategori</th><th>Perubahan</th><th>Tahun lalu</th><th>Peringkat provinsi</th><th /></tr></thead>
                <tbody>
                  {tampil.length === 0 && <tr><td colSpan={8} className="catatan">Tidak ada indikator yang cocok.</td></tr>}
                  {tampil.map((x) => (
                    <tr key={x.id}>
                      <td style={{ paddingLeft: (x.level ?? 1) > 1 ? 18 : undefined }}>{x.kode}</td>
                      <td>
                        <button type="button" className="tautan-polos" onClick={() => setBuka((b) => (b === x.id ? null : x.id))} aria-expanded={buka === x.id} style={{ textAlign: 'left' }}>{x.nama}</button>
                        {buka === x.id && (
                          <div className="catatan" style={{ marginTop: 4, display: 'grid', gap: 4 }}>
                            {x.definisi && <span>{x.definisi}</span>}
                            {x.label && <span>Capaian: {x.label}</span>}
                            {x.definisi_capaian && <span>{x.definisi_capaian}</span>}
                            {x.rincian && <span>Proporsi: {x.rincian.map((r) => `${r.label} ${fmt(r.nilai)}%`).join(' · ')}</span>}
                            {x.peringkat_nasional && <span>Peringkat nasional: {peringkatPendek(x.peringkat_nasional)}</span>}
                            {x.sumber && <span>Sumber: {x.sumber}</span>}
                            {x.catatan && <span>Catatan: {x.catatan}</span>}
                            {!x.definisi && !x.label && !x.rincian && !x.sumber && !x.catatan && <span>Belum ada keterangan. Unggah berkas lengkap untuk definisi indikator.</span>}
                          </div>
                        )}
                      </td>
                      <td>{fmt(x.nilai, x.satuan)}</td>
                      <td><Kat k={x.kategori} /></td>
                      <td>{fmtUbah(x.perubahan) || '-'}</td>
                      <td>{fmt(x.nilai_lalu, x.satuan)}</td>
                      <td>{peringkatPendek(x.peringkat_provinsi)}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {bolehTulis && <button className="tombol" onClick={() => setForm({ ...x, nilaiTeks: x.nilai?.toString() ?? '', perubahanTeks: x.perubahan?.toString() ?? '' })}>Ubah</button>}
                        {bolehKelola && <> <button className="tombol" onClick={() => hapus(x)}>Hapus</button></>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager halaman={hal} total={tersaring.length} ukuran={ukuran} ke={setHal} ubahUkuran={setUkuran} />
          </div>
        </>
      )}
    </div>
  )
}

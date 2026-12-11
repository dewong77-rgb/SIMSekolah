// Paket C: isian Rapor Pendidikan per tahun, bahan utama tahap memetakan.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { SARAN_RAPOR, angka, kosong, type Rapor } from '../../lib/spmi'

const KATEGORI = [['baik', 'Baik'], ['sedang', 'Sedang'], ['kurang', 'Kurang']] as const
const warna = (k: string | null) => (k === 'kurang' ? 'catatan galat' : k === 'baik' ? 'catatan sukses' : 'catatan')

export default function RaporPendidikan({ izin }: { izin: string[] }) {
  const bolehTulis = izin.includes('catat') || izin.includes('kelola')
  const bolehKelola = izin.includes('kelola')
  const [data, setData] = useState<Rapor[]>([])
  const [tahun, setTahun] = useState<number>(new Date().getFullYear())
  const [form, setForm] = useState<Partial<Rapor> & { nilaiTeks?: string; perubahanTeks?: string } | null>(null)
  const [galat, setGalat] = useState('')
  const [info, setInfo] = useState('')
  const [sibuk, setSibuk] = useState(false)

  const baca = useCallback(async () => {
    const r = await supabase.from('spmi_rapor').select('id,tahun,kode,nama,nilai,kategori,perubahan,catatan').order('tahun', { ascending: false }).order('kode')
    if (r.error) return setGalat(r.error.message)
    const d = (r.data ?? []) as Rapor[]
    setData(d)
    if (d.length) setTahun((t) => (d.some((x) => x.tahun === t) ? t : d[0].tahun))
  }, [])
  useEffect(() => { void baca() }, [baca])

  const daftarTahun = useMemo(() => {
    const s = new Set(data.map((x) => x.tahun)); s.add(new Date().getFullYear()); s.add(tahun)
    return [...s].sort((a, b) => b - a)
  }, [data, tahun])
  const baris = data.filter((x) => x.tahun === tahun)
  const lalu = (kode: string) => data.find((x) => x.tahun === tahun - 1 && x.kode === kode)

  async function simpan(e: FormEvent) {
    e.preventDefault(); if (!form) return; setGalat(''); setInfo('')
    if (!form.kode?.trim() || !form.nama?.trim()) return setGalat('Kode dan nama indikator wajib diisi.')
    const nilai = angka(form.nilaiTeks ?? null), perubahan = angka(form.perubahanTeks ?? null)
    if ((form.nilaiTeks?.trim() && nilai === null) || (form.perubahanTeks?.trim() && perubahan === null)) return setGalat('Nilai dan perubahan harus berupa bilangan.')
    const isi = { tahun, kode: form.kode.trim().toUpperCase(), nama: form.nama.trim(), nilai, perubahan, kategori: form.kategori || null, catatan: kosong(form.catatan) }
    setSibuk(true)
    const r = form.id ? await supabase.from('spmi_rapor').update(isi).eq('id', form.id) : await supabase.from('spmi_rapor').insert(isi)
    setSibuk(false)
    if (r.error) return setGalat(r.error.code === '23505' ? 'Kode itu sudah ada untuk tahun ini.' : r.error.message)
    setForm(null); setInfo('Indikator Rapor Pendidikan tersimpan.'); void baca()
  }

  async function isiSaran() {
    setGalat(''); setInfo(''); setSibuk(true)
    const ada = new Set(baris.map((x) => x.kode))
    const isi = SARAN_RAPOR.filter(([k]) => !ada.has(k)).map(([kode, nama]) => ({ tahun, kode, nama }))
    const r = isi.length ? await supabase.from('spmi_rapor').insert(isi) : { error: null }
    setSibuk(false)
    if (r.error) return setGalat(r.error.message)
    setInfo(isi.length ? `${isi.length} indikator ditambahkan. Isi nilai dan kategorinya dari laman Rapor Pendidikan.` : 'Semua saran sudah ada.'); void baca()
  }

  async function hapus(x: Rapor) {
    if (!window.confirm(`Hapus ${x.kode} ${x.nama} tahun ${x.tahun}?`)) return
    const r = await supabase.from('spmi_rapor').delete().eq('id', x.id)
    if (r.error) return setGalat(r.error.message)
    setForm(null); void baca()
  }

  return (
    <>
      {galat && <p className="kartu galat" role="alert">{galat}</p>}
      {info && <p className="kartu" role="status">{info}</p>}
      <p className="catatan">Salin skor dari laman Rapor Pendidikan satuan pendidikan. Indikator berkategori <b>kurang</b> menjadi kandidat masalah prioritas pada tahap memetakan.</p>
      <div className="aksi" style={{ alignItems: 'center' }}>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>Tahun rapor
          <select value={tahun} onChange={(e) => setTahun(Number(e.target.value))}>
            {daftarTahun.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        {bolehTulis && <button className="tombol" onClick={() => { const t = window.prompt('Tahun rapor baru', String(Math.max(...daftarTahun) + 1)); const n = Number(t); if (n >= 2020 && n <= 2100) setTahun(n) }}>Tahun lain</button>}
        {bolehTulis && <button className="tombol" onClick={() => setForm({})}>Tambah indikator</button>}
        {bolehTulis && <button className="tombol" disabled={sibuk} onClick={isiSaran}>Isi daftar indikator umum</button>}
      </div>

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

      <div style={{ overflowX: 'auto', marginTop: 12 }}>
        <table className="tabel">
          <thead><tr><th>Kode</th><th>Indikator</th><th>Nilai</th><th>Kategori</th><th>Perubahan</th><th>Tahun lalu</th><th>Catatan</th><th /></tr></thead>
          <tbody>
            {baris.length === 0 && <tr><td colSpan={8} className="catatan">Belum ada isian untuk tahun {tahun}.</td></tr>}
            {baris.map((x) => {
              const l = lalu(x.kode)
              return (
                <tr key={x.id}>
                  <td>{x.kode}</td><td>{x.nama}</td><td>{x.nilai ?? '-'}</td>
                  <td><span className={warna(x.kategori)}>{x.kategori ? KATEGORI.find((k) => k[0] === x.kategori)?.[1] : '-'}</span></td>
                  <td>{x.perubahan === null ? '-' : `${x.perubahan > 0 ? '+' : ''}${x.perubahan}`}</td>
                  <td>{l?.nilai ?? '-'}</td>
                  <td className="catatan">{x.catatan ?? ''}</td>
                  <td>
                    {bolehTulis && <button className="tombol" onClick={() => setForm({ ...x, nilaiTeks: x.nilai?.toString() ?? '', perubahanTeks: x.perubahan?.toString() ?? '' })}>Ubah</button>}
                    {bolehKelola && <> <button className="tombol" onClick={() => hapus(x)}>Hapus</button></>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </>
  )
}

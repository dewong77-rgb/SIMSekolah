// Unggah berkas Rapor Pendidikan (PBD .xlsx): baca di peramban, tampilkan pratinjau, lalu simpan lewat RPC.
import { useState } from 'react'
import { panggil } from '../../lib/rpc'
import { bacaBerkasRapor, type HasilBaca } from '../../lib/raporImpor'

export default function UnggahRapor({ adaTahun, selesai }: { adaTahun: number[]; selesai: (tahun: number, pesan: string) => void }) {
  const [berkas, setBerkas] = useState<File | null>(null)
  const [hasil, setHasil] = useState<HasilBaca | null>(null)
  const [tahun, setTahun] = useState('')
  const [sibuk, setSibuk] = useState(false)
  const [galat, setGalat] = useState('')

  async function pilih(f: File | null) {
    setBerkas(f); setHasil(null); setGalat('')
    if (!f) return
    if (!/\.xlsx$/i.test(f.name)) return setGalat('Pilih berkas .xlsx unduhan PBD dari laman Rapor Pendidikan.')
    if (f.size > 15 * 1024 * 1024) return setGalat('Berkas lebih dari 15 MB. Pastikan ini berkas PBD yang benar.')
    setSibuk(true)
    try {
      const h = await bacaBerkasRapor(f)
      setHasil(h); setTahun(h.tahun ? String(h.tahun) : '')
    } catch (e) {
      setGalat(`Berkas tidak bisa dibaca: ${e instanceof Error ? e.message : String(e)}`)
    } finally { setSibuk(false) }
  }

  async function simpan() {
    if (!hasil || !berkas) return
    const t = Number(tahun)
    if (!Number.isInteger(t) || t < 2020 || t > 2100) return setGalat('Isi tahun rapor yang sah.')
    if (adaTahun.includes(t) && !window.confirm(`Data Rapor ${t} sudah ada dan akan diganti dengan isi berkas ini. Lanjutkan?`)) return
    setSibuk(true); setGalat('')
    try {
      const r = await panggil<{ indikator: number; rekomendasi: number; dihapus: number; ditahan: number }>('spmi_impor_rapor', {
        p_tahun: t, p_indikator: hasil.indikator, p_rekomendasi: hasil.rekomendasi, p_berkas_nama: berkas.name, p_diperbarui: hasil.diperbarui,
      })
      selesai(t, `Rapor Pendidikan ${t} tersimpan: ${r.indikator} indikator, ${r.rekomendasi} rekomendasi prioritas.` +
        (r.dihapus ? ` ${r.dihapus} indikator lama yang tidak ada di berkas dihapus.` : '') +
        (r.ditahan ? ` ${r.ditahan} indikator lama tetap disimpan karena sudah dijadikan masalah.` : ''))
    } catch (e) {
      setGalat(e instanceof Error ? e.message : String(e))
    } finally { setSibuk(false) }
  }

  const utama = hasil?.indikator.filter((x) => x.level === 1) ?? []
  const n = (k: string) => utama.filter((x) => x.kategori === k).length

  return (
    <div className="kartu jarak" style={{ display: 'grid', gap: 10 }}>
      <h3 style={{ margin: 0 }}>Unggah berkas Rapor Pendidikan</h3>
      <p className="catatan" style={{ margin: 0 }}>
        Gunakan berkas unduhan "PBD" dari laman Rapor Pendidikan (nama berkas biasanya RAPOR-PBD-...-DATA-tahun.xlsx). Format 2021 sampai 2025 dikenali.
        Berkas dibaca di perangkat ini; yang disimpan hanya isi indikator dan rekomendasinya.
      </p>
      <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => pilih(e.target.files?.[0] ?? null)} disabled={sibuk} aria-label="Berkas Rapor Pendidikan" />
      {sibuk && !hasil && <p className="catatan" style={{ margin: 0 }}>Membaca berkas...</p>}
      {galat && <p className="galat" role="alert" style={{ margin: 0 }}>{galat}</p>}
      {hasil && (
        <>
          {hasil.peringatan.map((p) => <p key={p} className="catatan galat" style={{ margin: 0 }}>{p}</p>)}
          <div className="aksi" style={{ alignItems: 'center', marginTop: 0 }}>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>Tahun rapor
              <input inputMode="numeric" value={tahun} onChange={(e) => setTahun(e.target.value)} style={{ width: 90 }} />
            </label>
            {hasil.diperbarui && <span className="catatan">Laporan diperbarui {hasil.diperbarui}</span>}
          </div>
          <p style={{ margin: 0 }}>
            Terbaca <b>{utama.length}</b> indikator utama dan <b>{hasil.indikator.length - utama.length}</b> subindikator,
            serta <b>{hasil.rekomendasi.length}</b> rekomendasi prioritas. Indikator utama: {n('baik')} baik, {n('sedang')} sedang, {n('kurang')} kurang.
            {adaTahun.includes(Number(tahun)) && <span className="catatan galat"> Data tahun {tahun} yang sudah ada akan diganti.</span>}
          </p>
          {utama.length > 0 && (
            <div style={{ overflowX: 'auto', maxHeight: 280 }}>
              <table className="tabel">
                <thead><tr><th>Kode</th><th>Indikator utama</th><th>Nilai</th><th>Kategori</th><th>Perubahan</th></tr></thead>
                <tbody>
                  {utama.map((x) => (
                    <tr key={x.kode}><td>{x.kode}</td><td>{x.nama}</td><td>{x.nilai ?? '-'}{x.satuan ?? ''}</td><td>{x.kategori ?? x.label ?? '-'}</td><td>{x.perubahan ?? '-'}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="aksi" style={{ marginTop: 0 }}>
            <button className="tombol tombol-isi" disabled={sibuk || hasil.indikator.length === 0} onClick={simpan}>{sibuk ? 'Menyimpan...' : 'Simpan ke SPMI'}</button>
            <button className="tombol" disabled={sibuk} onClick={() => pilih(null)}>Batal</button>
          </div>
        </>
      )}
    </div>
  )
}

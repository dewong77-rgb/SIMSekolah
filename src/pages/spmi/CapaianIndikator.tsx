// Paket B: capaian indikator per siklus (awal untuk tahap memetakan, akhir untuk tahap mengevaluasi),
// tautan bukti, dan pengisian dari hitungan otomatis SIMSekolah.
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { angka, hakSpmi, kategoriCapaian, kosong, persenCapaian, statusCapaian, tautanSah, type Capaian, type Indikator, type Otomatis, type Siklus, type Standar } from '../../lib/spmi'

type Form = { indikator: Indikator; nilai_awal: string; nilai_akhir: string; keterangan_awal: string; keterangan_akhir: string; bukti_tautan: string; catatan: string }

export default function CapaianIndikator({ izin, siklus, otomatis }: { izin: string[]; siklus: Siklus; otomatis: Otomatis[] }) {
  const hak = hakSpmi(izin)
  const [standar, setStandar] = useState<Standar[]>([])
  const [indikator, setIndikator] = useState<Indikator[]>([])
  const [capaian, setCapaian] = useState<Capaian[]>([])
  const [form, setForm] = useState<Form | null>(null)
  const [saring, setSaring] = useState<'semua' | 'belum' | 'kosong' | 'saya'>('semua')
  const [galat, setGalat] = useState('')
  const [info, setInfo] = useState('')
  const [sibuk, setSibuk] = useState(false)

  const baca = useCallback(async () => {
    const [s, i, c] = await Promise.all([
      supabase.from('spmi_standar').select('id,kode,nama,uraian,urutan,penanggung_jawab,aktif,pj_ptk_id').eq('aktif', true).order('urutan'),
      supabase.from('spmi_indikator').select('id,standar_id,uraian,target,satuan,sumber_data,aktif,target_angka,arah,kode_otomatis').eq('aktif', true).order('dibuat_pada'),
      supabase.from('spmi_capaian').select('id,siklus_id,indikator_id,nilai_awal,nilai_akhir,keterangan_awal,keterangan_akhir,bukti_tautan,catatan').eq('siklus_id', siklus.id),
    ])
    if (s.error || i.error || c.error) return setGalat((s.error ?? i.error ?? c.error)!.message)
    setStandar((s.data ?? []) as Standar[]); setIndikator((i.data ?? []) as Indikator[]); setCapaian((c.data ?? []) as Capaian[])
  }, [siklus.id])
  useEffect(() => { void baca() }, [baca])

  const cap = (id: string) => capaian.find((c) => c.indikator_id === id)
  const oto = (k: string | null) => (k ? otomatis.find((o) => o.kode === k) : undefined)

  function buka(x: Indikator) {
    const c = cap(x.id)
    setForm({
      indikator: x, nilai_awal: c?.nilai_awal?.toString() ?? '', nilai_akhir: c?.nilai_akhir?.toString() ?? '',
      keterangan_awal: c?.keterangan_awal ?? '', keterangan_akhir: c?.keterangan_akhir ?? '', bukti_tautan: c?.bukti_tautan ?? '', catatan: c?.catatan ?? '',
    })
  }

  async function simpan(e: FormEvent) {
    e.preventDefault(); if (!form) return; setGalat(''); setInfo('')
    const na = angka(form.nilai_awal), nk = angka(form.nilai_akhir)
    if ((form.nilai_awal.trim() && na === null) || (form.nilai_akhir.trim() && nk === null)) return setGalat('Nilai harus berupa bilangan. Keterangan kualitatif tulis di kolom keterangan.')
    if (!tautanSah(form.bukti_tautan)) return setGalat('Tautan bukti harus diawali https://')
    setSibuk(true)
    const r = await supabase.from('spmi_capaian').upsert({
      siklus_id: siklus.id, indikator_id: form.indikator.id, nilai_awal: na, nilai_akhir: nk,
      keterangan_awal: kosong(form.keterangan_awal), keterangan_akhir: kosong(form.keterangan_akhir), bukti_tautan: kosong(form.bukti_tautan), catatan: kosong(form.catatan),
    }, { onConflict: 'siklus_id,indikator_id' })
    setSibuk(false)
    if (r.error) return setGalat(r.error.message)
    setForm(null); setInfo('Capaian tersimpan.'); void baca()
  }

  async function isiOtomatis(kolom: 'nilai_awal' | 'nilai_akhir') {
    setGalat(''); setInfo('')
    const baris = indikator.filter((x) => oto(x.kode_otomatis)?.nilai !== null && oto(x.kode_otomatis) !== undefined)
    if (baris.length === 0) return setInfo('Belum ada indikator yang ditautkan ke hitungan otomatis. Tautkan di bagian Standar dan indikator.')
    const ket = kolom === 'nilai_awal' ? 'keterangan_awal' : 'keterangan_akhir'
    setSibuk(true)
    const isi = baris.map((x) => {
      const c = cap(x.id); const o = oto(x.kode_otomatis)!
      return {
        siklus_id: siklus.id, indikator_id: x.id,
        nilai_awal: kolom === 'nilai_awal' ? o.nilai : c?.nilai_awal ?? null,
        nilai_akhir: kolom === 'nilai_akhir' ? o.nilai : c?.nilai_akhir ?? null,
        keterangan_awal: kolom === 'nilai_awal' ? `Otomatis ${new Date().toLocaleDateString('id-ID')}: ${o.dasar}` : c?.keterangan_awal ?? null,
        keterangan_akhir: kolom === 'nilai_akhir' ? `Otomatis ${new Date().toLocaleDateString('id-ID')}: ${o.dasar}` : c?.keterangan_akhir ?? null,
        bukti_tautan: c?.bukti_tautan ?? null, catatan: c?.catatan ?? null,
      }
    })
    const r = await supabase.from('spmi_capaian').upsert(isi, { onConflict: 'siklus_id,indikator_id' })
    setSibuk(false)
    if (r.error) return setGalat(r.error.message)
    setInfo(`${isi.length} indikator diisi dari data SIMSekolah (${ket.replace('keterangan_', 'nilai ')}).`); void baca()
  }

  const jumlah = indikator.reduce((a, x) => {
    const c = cap(x.id); const st = statusCapaian(c?.nilai_akhir ?? c?.nilai_awal ?? null, x.target_angka, x.arah)
    if (st === 'tercapai') a.ok++; else if (st === 'belum') a.belum++; else a.kosong++
    return a
  }, { ok: 0, belum: 0, kosong: 0 })

  return (
    <>
      {galat && <p className="kartu galat" role="alert">{galat}</p>}
      {info && <p className="kartu" role="status">{info}</p>}
      <div className="grid grid-3">
        <div className="kartu"><small>Tercapai</small><h3 style={{ margin: 0 }}>{jumlah.ok}</h3></div>
        <div className="kartu"><small>Belum tercapai</small><h3 style={{ margin: 0 }}>{jumlah.belum}</h3></div>
        <div className="kartu"><small>Belum dinilai (capaian atau target angka kosong)</small><h3 style={{ margin: 0 }}>{jumlah.kosong}</h3></div>
      </div>
      <div className="aksi" style={{ alignItems: 'center' }}>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>Tampilkan
          <select value={saring} onChange={(e) => setSaring(e.target.value as typeof saring)}>
            <option value="semua">Semua indikator</option>
            <option value="belum">Belum tercapai</option>
            <option value="kosong">Belum dinilai</option>
            {hak.ptk && <option value="saya">Tanggungan saya</option>}
          </select>
        </label>
        {hak.penuh && <button className="tombol" disabled={sibuk} onClick={() => isiOtomatis('nilai_awal')}>Isi capaian awal dari data</button>}
        {hak.penuh && <button className="tombol" disabled={sibuk} onClick={() => isiOtomatis('nilai_akhir')}>Isi capaian akhir dari data</button>}
      </div>
      <p className="catatan jarak">Capaian awal dipakai pada tahap memetakan. Capaian akhir dipakai pada tahap mengevaluasi. Status dinilai dari capaian akhir, atau capaian awal bila akhir belum ada. Capaian = realisasi dibagi target x 100%: 90–100% sangat baik, 80–89% baik, 70–79% cukup, di bawah 70% perlu tindakan korektif prioritas.</p>

      {form && (
        <form className="form kartu jarak" onSubmit={simpan} style={{ display: 'grid', gap: 10, maxWidth: 720 }}>
          <h3 style={{ margin: 0 }}>{form.indikator.uraian}</h3>
          <p className="catatan">Target: {form.indikator.target ?? '-'} {form.indikator.satuan ?? ''}{form.indikator.target_angka !== null && ` (angka ${form.indikator.target_angka})`}. Sumber data: {form.indikator.sumber_data ?? '-'}</p>
          {oto(form.indikator.kode_otomatis) && <p className="catatan sukses">Data SIMSekolah saat ini: {oto(form.indikator.kode_otomatis)!.nilai ?? 'belum ada'} {oto(form.indikator.kode_otomatis)!.satuan} ({oto(form.indikator.kode_otomatis)!.dasar})</p>}
          <div className="grid grid-2">
            <label>Capaian awal<input inputMode="decimal" value={form.nilai_awal} onChange={(e) => setForm((x) => x && { ...x, nilai_awal: e.target.value })} /></label>
            <label>Capaian akhir<input inputMode="decimal" value={form.nilai_akhir} onChange={(e) => setForm((x) => x && { ...x, nilai_akhir: e.target.value })} /></label>
          </div>
          <div className="grid grid-2">
            <label>Keterangan awal<textarea rows={2} value={form.keterangan_awal} onChange={(e) => setForm((x) => x && { ...x, keterangan_awal: e.target.value })} /></label>
            <label>Keterangan akhir<textarea rows={2} value={form.keterangan_akhir} onChange={(e) => setForm((x) => x && { ...x, keterangan_akhir: e.target.value })} /></label>
          </div>
          <label>Tautan bukti<input type="url" value={form.bukti_tautan} onChange={(e) => setForm((x) => x && { ...x, bukti_tautan: e.target.value })} placeholder="https://drive.google.com/..." /></label>
          <label>Catatan<textarea rows={2} value={form.catatan} onChange={(e) => setForm((x) => x && { ...x, catatan: e.target.value })} /></label>
          <div className="aksi" style={{ marginTop: 0 }}>
            <button className="tombol tombol-isi" disabled={sibuk}>Simpan</button>
            <button type="button" className="tombol" onClick={() => setForm(null)}>Batal</button>
          </div>
        </form>
      )}

      {standar.filter((s) => saring !== 'saya' || s.pj_ptk_id === hak.ptk).map((s) => {
        const ind = indikator.filter((x) => x.standar_id === s.id).filter((x) => {
          if (saring === 'semua' || saring === 'saya') return true
          const c = cap(x.id); const st = statusCapaian(c?.nilai_akhir ?? c?.nilai_awal ?? null, x.target_angka, x.arah)
          return saring === 'belum' ? st === 'belum' : st === null
        })
        if (ind.length === 0) return null
        return (
          <section key={s.id} className="kartu jarak">
            <h3 style={{ marginTop: 0 }}><span className="lencana">{s.kode}</span> {s.nama}</h3>
            <div style={{ overflowX: 'auto' }}>
              <table className="tabel">
                <thead><tr><th>Indikator</th><th>Target</th><th>Awal</th><th>Akhir</th><th>Capaian</th><th>Status</th><th>Bukti</th><th /></tr></thead>
                <tbody>
                  {ind.map((x) => {
                    const c = cap(x.id); const st = statusCapaian(c?.nilai_akhir ?? c?.nilai_awal ?? null, x.target_angka, x.arah)
                    return (
                      <tr key={x.id}>
                        <td>{x.uraian}{x.kode_otomatis && <><br /><span className="catatan">Otomatis: {oto(x.kode_otomatis)?.nilai ?? '-'} {oto(x.kode_otomatis)?.satuan}</span></>}</td>
                        <td>{x.target_angka ?? x.target ?? '-'} {x.satuan ?? ''}</td>
                        <td>{c?.nilai_awal ?? (c?.keterangan_awal ? '✎' : '-')}</td>
                        <td>{c?.nilai_akhir ?? (c?.keterangan_akhir ? '✎' : '-')}</td>
                        <td>{(() => { const p = persenCapaian(c?.nilai_akhir ?? c?.nilai_awal ?? null, x.target_angka, x.arah); const k = kategoriCapaian(p); return k ? <span className={k.kelas} title={k.saran}>{p}% · {k.nama}</span> : '-' })()}</td>
                        <td>{st === 'tercapai' ? <span className="catatan sukses">Tercapai</span> : st === 'belum' ? <span className="catatan galat">Belum</span> : <span className="catatan">-</span>}</td>
                        <td>{c?.bukti_tautan ? <a href={c.bukti_tautan} target="_blank" rel="noreferrer noopener">Buka</a> : '-'}</td>
                        <td>{hak.milik(s.pj_ptk_id) && <button className="tombol" onClick={() => buka(x)}>Isi</button>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )
      })}

      <section className="kartu jarak">
        <h3 style={{ marginTop: 0 }}>Ukuran otomatis dari SIMSekolah</h3>
        <p className="catatan">Dihitung langsung dari data modul lain. Tautkan ke indikator lewat bagian Standar dan indikator.</p>
        <div style={{ overflowX: 'auto', marginTop: 8 }}>
          <table className="tabel">
            <thead><tr><th>Standar</th><th>Ukuran</th><th>Nilai</th><th>Dasar</th></tr></thead>
            <tbody>
              {otomatis.map((o) => <tr key={o.kode}><td>{o.standar}</td><td>{o.nama}</td><td>{o.nilai ?? '-'} {o.nilai !== null ? o.satuan : ''}</td><td className="catatan">{o.dasar}</td></tr>)}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}

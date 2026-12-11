// Paket A: tahap aktif siklus, SK tim, dan susunan tim penjaminan mutu (minimal pimpinan, pendidik, komite).
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { panggil } from '../../lib/rpc'
import { KELOMPOK_TIM, PERAN_TIM, TAHAP, UNSUR_TIM, kosong, namaTahap, tautanSah, type AnggotaTim, type KodeTahap, type Siklus } from '../../lib/spmi'

const namaUnsur = (k: string) => UNSUR_TIM.find((u) => u[0] === k)?.[1] ?? k
const namaPeran = (k: string) => PERAN_TIM.find((u) => u[0] === k)?.[1] ?? k
const taBerikut = (ta: string) => { const a = Number(ta.slice(0, 4)) + 1; return `${a}/${a + 1}` }

export default function SiklusTim({ izin, siklus, semua, segarkan, bukaSiklus }: {
  izin: string[]; siklus: Siklus; semua: Siklus[]; segarkan: () => void; bukaSiklus: (ta?: string) => Promise<void>
}) {
  const bolehKelola = izin.includes('kelola')
  const [tim, setTim] = useState<AnggotaTim[]>([])
  const [ptk, setPtk] = useState<{ id: string; nama: string }[]>([])
  const [formS, setFormS] = useState<Partial<Siklus> | null>(null)
  const [formT, setFormT] = useState<Partial<AnggotaTim> | null>(null)
  const [galat, setGalat] = useState('')
  const [info, setInfo] = useState('')
  const [sibuk, setSibuk] = useState(false)

  const baca = useCallback(async () => {
    const r = await supabase.from('spmi_tim').select('id,siklus_id,ptk_id,nama,unsur,peran,kelompok,jabatan_sekolah,urutan').eq('siklus_id', siklus.id).order('urutan').order('dibuat_pada')
    if (r.error) return setGalat(r.error.message)
    setTim((r.data ?? []) as AnggotaTim[])
  }, [siklus.id])
  useEffect(() => { void baca() }, [baca])
  useEffect(() => { if (bolehKelola) panggil<{ id: string; nama: string }[]>('ptk_pilihan').then((p) => setPtk(p ?? [])).catch(() => setPtk([])) }, [bolehKelola])

  async function gantiTahap(t: KodeTahap) {
    setGalat(''); setInfo(''); setSibuk(true)
    const r = await supabase.from('spmi_siklus').update({ tahap: t }).eq('id', siklus.id)
    setSibuk(false)
    if (r.error) return setGalat(r.error.message)
    setInfo(`Tahap aktif: ${namaTahap(t)}.`); segarkan()
  }

  async function simpanS(e: FormEvent) {
    e.preventDefault(); if (!formS) return; setGalat(''); setInfo('')
    if (!tautanSah(formS.sk_tautan)) return setGalat('Tautan SK harus diawali https://')
    setSibuk(true)
    const r = await supabase.from('spmi_siklus').update({
      mulai: formS.mulai || null, selesai: formS.selesai || null, sk_nomor: kosong(formS.sk_nomor), sk_tautan: kosong(formS.sk_tautan), catatan: kosong(formS.catatan),
      fokus: kosong(formS.fokus), tujuan: kosong(formS.tujuan), swot_kekuatan: kosong(formS.swot_kekuatan), swot_kelemahan: kosong(formS.swot_kelemahan), swot_peluang: kosong(formS.swot_peluang), swot_ancaman: kosong(formS.swot_ancaman),
    }).eq('id', siklus.id)
    setSibuk(false)
    if (r.error) return setGalat(r.error.message.includes('check') ? 'Tanggal selesai tidak boleh sebelum tanggal mulai.' : r.error.message)
    setFormS(null); setInfo('Siklus tersimpan.'); segarkan()
  }

  async function simpanT(e: FormEvent) {
    e.preventDefault(); if (!formT) return; setGalat(''); setInfo('')
    const nama = formT.ptk_id ? ptk.find((p) => p.id === formT.ptk_id)?.nama ?? formT.nama : formT.nama
    if (!nama?.trim()) return setGalat('Nama anggota wajib diisi.')
    const isi = { siklus_id: siklus.id, ptk_id: formT.ptk_id || null, nama: nama.trim(), unsur: formT.unsur ?? 'pendidik', peran: formT.peran ?? 'anggota', kelompok: formT.kelompok || null, jabatan_sekolah: kosong(formT.jabatan_sekolah), urutan: Number(formT.urutan ?? 100) || 100 }
    setSibuk(true)
    const r = formT.id ? await supabase.from('spmi_tim').update(isi).eq('id', formT.id) : await supabase.from('spmi_tim').insert(isi)
    setSibuk(false)
    if (r.error) return setGalat(r.error.message)
    setFormT(null); setInfo('Anggota tim tersimpan.'); void baca()
  }

  async function hapusT(x: AnggotaTim) {
    if (!window.confirm(`Keluarkan ${x.nama} dari tim?`)) return
    const r = await supabase.from('spmi_tim').delete().eq('id', x.id)
    if (r.error) return setGalat(r.error.message)
    setFormT(null); void baca()
  }

  const urut = TAHAP.findIndex((t) => t[0] === siklus.tahap)
  const kurang = (['pimpinan', 'pendidik', 'komite'] as const).filter((u) => !tim.some((t) => t.unsur === u))
  const berikut = taBerikut(siklus.tahun_ajaran)
  const adaBerikut = semua.some((s) => s.tahun_ajaran === berikut)

  return (
    <>
      {galat && <p className="kartu galat" role="alert">{galat}</p>}
      {info && <p className="kartu" role="status">{info}</p>}

      <section className="kartu">
        <h3 style={{ marginTop: 0 }}>Tahap siklus {siklus.tahun_ajaran}</h3>
        <ol style={{ display: 'grid', gap: 8, paddingLeft: 0, listStyle: 'none', margin: 0 }}>
          {TAHAP.map(([k, v, ket], i) => {
            const lewat = siklus.tahap === 'selesai' || i < urut
            const kini = k === siklus.tahap
            return (
              <li key={k} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: 8, borderRadius: 8, background: kini ? 'var(--latar-lembut)' : undefined, border: kini ? '1px solid var(--warna-aksen)' : '1px solid transparent' }}>
                <span className="lencana" style={{ marginBottom: 0, minWidth: 28, textAlign: 'center' }}>{lewat ? '✓' : i + 1}</span>
                <div style={{ flex: 1 }}>
                  <b>{v}</b>{kini && ' (tahap aktif)'}
                  <div className="catatan">{ket}</div>
                </div>
                {bolehKelola && !kini && <button className="tombol" disabled={sibuk} onClick={() => gantiTahap(k)}>Jadikan aktif</button>}
              </li>
            )
          })}
        </ol>
        {bolehKelola && (
          <div className="aksi">
            {siklus.tahap === 'mengendalikan' && <button className="tombol tombol-isi" disabled={sibuk} onClick={() => gantiTahap('selesai')}>Tutup siklus</button>}
            {(siklus.tahap === 'mengendalikan' || siklus.tahap === 'selesai') && !adaBerikut && <button className="tombol" onClick={() => bukaSiklus(berikut)}>Buka siklus {berikut}</button>}
          </div>
        )}
      </section>

      <section className="kartu jarak">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0, flex: 1 }}>Keterangan siklus</h3>
          {bolehKelola && !formS && <button className="tombol" onClick={() => setFormS(siklus)}>Ubah</button>}
        </div>
        {!formS && (
          <dl className="catatan" style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '4px 12px', margin: '10px 0 0' }}>
            <dt>Fokus</dt><dd style={{ margin: 0 }}><b>{siklus.fokus ?? '-'}</b></dd>
            <dt>Periode</dt><dd style={{ margin: 0 }}>{siklus.mulai ?? '-'} sampai {siklus.selesai ?? '-'}</dd>
            <dt>SK tim</dt><dd style={{ margin: 0 }}>{siklus.sk_nomor ?? '-'} {siklus.sk_tautan && <a href={siklus.sk_tautan} target="_blank" rel="noreferrer noopener">Buka</a>}</dd>
            <dt>Catatan</dt><dd style={{ margin: 0 }}>{siklus.catatan ?? '-'}</dd>
          </dl>
        )}
        {!formS && siklus.tujuan && <><h4>Tujuan</h4><p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{siklus.tujuan}</p></>}
        {!formS && (siklus.swot_kekuatan || siklus.swot_kelemahan || siklus.swot_peluang || siklus.swot_ancaman) && (
          <>
            <h4>Analisis SWOT</h4>
            <div className="grid grid-2">
              {([['Kekuatan', siklus.swot_kekuatan], ['Kelemahan', siklus.swot_kelemahan], ['Peluang', siklus.swot_peluang], ['Ancaman', siklus.swot_ancaman]] as const).map(([j, v]) => (
                <div key={j} style={{ border: '1px solid var(--garis)', borderRadius: 8, padding: 10 }}><b>{j}</b><p className="catatan" style={{ marginTop: 4 }}>{v ?? '-'}</p></div>
              ))}
            </div>
          </>
        )}
        {formS && (
          <form className="form" onSubmit={simpanS} style={{ display: 'grid', gap: 10, maxWidth: 720, marginTop: 10 }}>
            <div className="grid grid-2">
              <label>Mulai<input type="date" value={formS.mulai ?? ''} onChange={(e) => setFormS((x) => ({ ...x, mulai: e.target.value }))} /></label>
              <label>Selesai<input type="date" value={formS.selesai ?? ''} onChange={(e) => setFormS((x) => ({ ...x, selesai: e.target.value }))} /></label>
            </div>
            <div className="grid grid-2">
              <label>Nomor SK tim<input value={formS.sk_nomor ?? ''} onChange={(e) => setFormS((x) => ({ ...x, sk_nomor: e.target.value }))} /></label>
              <label>Tautan SK<input type="url" value={formS.sk_tautan ?? ''} onChange={(e) => setFormS((x) => ({ ...x, sk_tautan: e.target.value }))} placeholder="https://drive.google.com/..." /></label>
            </div>
            <label>Fokus siklus<input value={formS.fokus ?? ''} onChange={(e) => setFormS((x) => ({ ...x, fokus: e.target.value }))} placeholder="Contoh: Pengembangan Teaching Factory (TeFa)" /></label>
            <label>Tujuan<textarea rows={4} value={formS.tujuan ?? ''} onChange={(e) => setFormS((x) => ({ ...x, tujuan: e.target.value }))} /></label>
            <div className="grid grid-2">
              <label>Kekuatan<textarea rows={2} value={formS.swot_kekuatan ?? ''} onChange={(e) => setFormS((x) => ({ ...x, swot_kekuatan: e.target.value }))} /></label>
              <label>Kelemahan<textarea rows={2} value={formS.swot_kelemahan ?? ''} onChange={(e) => setFormS((x) => ({ ...x, swot_kelemahan: e.target.value }))} /></label>
              <label>Peluang<textarea rows={2} value={formS.swot_peluang ?? ''} onChange={(e) => setFormS((x) => ({ ...x, swot_peluang: e.target.value }))} /></label>
              <label>Ancaman<textarea rows={2} value={formS.swot_ancaman ?? ''} onChange={(e) => setFormS((x) => ({ ...x, swot_ancaman: e.target.value }))} /></label>
            </div>
            <label>Catatan<textarea rows={2} value={formS.catatan ?? ''} onChange={(e) => setFormS((x) => ({ ...x, catatan: e.target.value }))} /></label>
            <div className="aksi" style={{ marginTop: 0 }}>
              <button className="tombol tombol-isi" disabled={sibuk}>Simpan</button>
              <button type="button" className="tombol" onClick={() => setFormS(null)}>Batal</button>
            </div>
          </form>
        )}
      </section>

      <section className="kartu jarak">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0, flex: 1 }}>Tim penjaminan mutu ({tim.length})</h3>
          {bolehKelola && !formT && <button className="tombol" onClick={() => setFormT({ unsur: 'pendidik', peran: 'anggota' })}>Tambah anggota</button>}
        </div>
        {kurang.length > 0 && (
          <p className="catatan galat" style={{ marginTop: 8 }}>
            Belum memenuhi susunan minimal Permendikdasmen 21/2026. Belum ada unsur: {kurang.map(namaUnsur).join(', ')}.
          </p>
        )}
        <p className="catatan" style={{ marginTop: 6 }}>Daftar ini mencatat susunan tim sesuai SK, termasuk anggota di luar PTK seperti pengawas dan komite. Hak akses aplikasi diatur lewat menu Penugasan: Ketua SPMI mengelola semua, Koordinator SPMI mengisi semua tanpa menghapus, Anggota SPMI mengisi standar dan program yang menjadi tanggungannya.</p>
        {formT && (
          <form className="form" onSubmit={simpanT} style={{ display: 'grid', gap: 10, maxWidth: 720, marginTop: 10 }}>
            <div className="grid grid-2">
              <label>Unsur
                <select value={formT.unsur ?? 'pendidik'} onChange={(e) => setFormT((x) => ({ ...x, unsur: e.target.value }))}>
                  {UNSUR_TIM.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              <label>Peran dalam tim
                <select value={formT.peran ?? 'anggota'} onChange={(e) => setFormT((x) => ({ ...x, peran: e.target.value }))}>
                  {PERAN_TIM.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
            </div>
            <label>PTK (kosongkan untuk anggota dari luar sekolah)
              <select value={formT.ptk_id ?? ''} onChange={(e) => setFormT((x) => ({ ...x, ptk_id: e.target.value || null }))}>
                <option value="">Bukan PTK</option>
                {ptk.map((p) => <option key={p.id} value={p.id}>{p.nama}</option>)}
              </select>
            </label>
            <div className="grid grid-3">
              <label>Jabatan di sekolah<input value={formT.jabatan_sekolah ?? ''} onChange={(e) => setFormT((x) => ({ ...x, jabatan_sekolah: e.target.value }))} placeholder="Contoh: Kepala Program" /></label>
              <label>Kelompok kerja
                <select value={formT.kelompok ?? ''} onChange={(e) => setFormT((x) => ({ ...x, kelompok: e.target.value || null }))}>
                  <option value="">Belum ditentukan</option>
                  {KELOMPOK_TIM.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              <label>Urutan<input type="number" value={formT.urutan ?? 100} onChange={(e) => setFormT((x) => ({ ...x, urutan: Number(e.target.value) }))} /></label>
            </div>
            {!formT.ptk_id && <label>Nama<input value={formT.nama ?? ''} onChange={(e) => setFormT((x) => ({ ...x, nama: e.target.value }))} placeholder="Contoh: Ketua Komite Sekolah" /></label>}
            <div className="aksi" style={{ marginTop: 0 }}>
              <button className="tombol tombol-isi" disabled={sibuk}>Simpan</button>
              <button type="button" className="tombol" onClick={() => setFormT(null)}>Batal</button>
            </div>
          </form>
        )}
        <div style={{ overflowX: 'auto', marginTop: 10 }}>
          <table className="tabel">
            <thead><tr><th>Nama</th><th>Jabatan di sekolah</th><th>Unsur</th><th>Peran dalam tim</th><th>Kelompok</th><th /></tr></thead>
            <tbody>
              {tim.length === 0 && <tr><td colSpan={6} className="catatan">Belum ada anggota.</td></tr>}
              {tim.map((x) => (
                <tr key={x.id}>
                  <td>{x.nama}{!x.ptk_id && <><br /><span className="catatan">di luar PTK</span></>}</td><td>{x.jabatan_sekolah ?? '-'}</td><td>{namaUnsur(x.unsur)}</td><td>{namaPeran(x.peran)}</td><td>{KELOMPOK_TIM.find((k) => k[0] === x.kelompok)?.[1] ?? '-'}</td>
                  <td>{bolehKelola && <><button className="tombol" onClick={() => setFormT(x)}>Ubah</button> <button className="tombol" onClick={() => hapusT(x)}>Keluarkan</button></>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  )
}

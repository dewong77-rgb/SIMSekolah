// Paket D: tahap memetakan (masalah, kesenjangan, akar masalah), merencanakan (program perbaikan),
// dan melaksanakan (progres dan bukti pelaksanaan).
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { panggil, tgl } from '../../lib/rpc'
import { KOLOM_MASALAH, KOLOM_PROGRAM, STATUS_PROGRAM, TAHAP, TRIWULAN, angka, hakSpmi, kosong, namaTahap, teksTw, statusCapaian, tautanSah, type Bukti, type Capaian, type Indikator, type Masalah, type Program, type Rapor, type Siklus } from '../../lib/spmi'

const namaStatus = (k: string) => STATUS_PROGRAM.find((s) => s[0] === k)?.[1] ?? k
const rupiah = (n: number | null) => (n === null ? '-' : n.toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }))

type FormProgram = Partial<Program> & { anggaranTeks?: string }

export default function MasalahProgram({ izin, siklus }: { izin: string[]; siklus: Siklus }) {
  const hak = hakSpmi(izin)
  const bolehTulis = hak.penuh
  const bolehKelola = hak.kelola
  const [masalah, setMasalah] = useState<Masalah[]>([])
  const [program, setProgram] = useState<Program[]>([])
  const [bukti, setBukti] = useState<Bukti[]>([])
  const [indikator, setIndikator] = useState<Indikator[]>([])
  const [capaian, setCapaian] = useState<Capaian[]>([])
  const [rapor, setRapor] = useState<Rapor[]>([])
  const [ptk, setPtk] = useState<{ id: string; nama: string }[]>([])
  const [formM, setFormM] = useState<Partial<Masalah> | null>(null)
  const [formP, setFormP] = useState<FormProgram | null>(null)
  const [formB, setFormB] = useState<Partial<Bukti> | null>(null)
  const [terbuka, setTerbuka] = useState<string | null>(null)
  const [tampil, setTampil] = useState<'tahap' | 'masalah' | 'jadwal'>('tahap')
  const [hanyaSaya, setHanyaSaya] = useState(false)
  const [galat, setGalat] = useState('')
  const [info, setInfo] = useState('')
  const [sibuk, setSibuk] = useState(false)

  const baca = useCallback(async () => {
    const [m, p, i, c, r] = await Promise.all([
      supabase.from('spmi_masalah').select(KOLOM_MASALAH).eq('siklus_id', siklus.id).order('prioritas').order('dibuat_pada'),
      supabase.from('spmi_program').select(KOLOM_PROGRAM).eq('siklus_id', siklus.id).order('urutan').order('dibuat_pada'),
      supabase.from('spmi_indikator').select('id,standar_id,uraian,target,satuan,sumber_data,aktif,target_angka,arah,kode_otomatis').eq('aktif', true),
      supabase.from('spmi_capaian').select('id,siklus_id,indikator_id,nilai_awal,nilai_akhir,keterangan_awal,keterangan_akhir,bukti_tautan,catatan').eq('siklus_id', siklus.id),
      supabase.from('spmi_rapor').select('id,tahun,kode,nama,nilai,kategori,perubahan,catatan').order('tahun', { ascending: false }),
    ])
    const e = m.error ?? p.error ?? i.error ?? c.error ?? r.error
    if (e) return setGalat(e.message)
    const prog = (p.data ?? []) as Program[]
    setMasalah((m.data ?? []) as Masalah[]); setProgram(prog); setIndikator((i.data ?? []) as Indikator[])
    setCapaian((c.data ?? []) as Capaian[]); setRapor((r.data ?? []) as Rapor[])
    if (prog.length) {
      const b = await supabase.from('spmi_bukti').select('id,program_id,tanggal,uraian,tautan').in('program_id', prog.map((x) => x.id)).order('tanggal', { ascending: false })
      if (b.error) return setGalat(b.error.message)
      setBukti((b.data ?? []) as Bukti[])
    } else setBukti([])
  }, [siklus.id])
  useEffect(() => { void baca() }, [baca])
  useEffect(() => { if (hak.catat) panggil<{ id: string; nama: string }[]>('ptk_pilihan').then((p) => setPtk(p ?? [])).catch(() => setPtk([])) }, [hak.catat])

  // Kandidat masalah: indikator belum tercapai dan Rapor Pendidikan berkategori kurang (tahun terbaru).
  const tahunRapor = rapor[0]?.tahun
  const sudahInd = new Set(masalah.map((m) => m.indikator_id)); const sudahRap = new Set(masalah.map((m) => m.rapor_id))
  const kandInd = indikator.filter((x) => {
    const c = capaian.find((k) => k.indikator_id === x.id)
    return !sudahInd.has(x.id) && statusCapaian(c?.nilai_akhir ?? c?.nilai_awal ?? null, x.target_angka, x.arah) === 'belum'
  })
  const kandRap = rapor.filter((r) => r.tahun === tahunRapor && r.kategori === 'kurang' && !sudahRap.has(r.id))

  function dariIndikator(x: Indikator) {
    const c = capaian.find((k) => k.indikator_id === x.id); const n = c?.nilai_akhir ?? c?.nilai_awal
    setFormM({ indikator_id: x.id, judul: x.uraian, kesenjangan: `Capaian ${n} ${x.satuan ?? ''}, target ${x.target_angka} ${x.satuan ?? ''}.`, prioritas: 3 })
  }
  function dariRapor(r: Rapor) {
    setFormM({ rapor_id: r.id, judul: `${r.kode} ${r.nama}`, kesenjangan: `Rapor Pendidikan ${r.tahun}: nilai ${r.nilai ?? '-'}, kategori kurang.`, prioritas: 2 })
  }

  async function simpanM(e: FormEvent) {
    e.preventDefault(); if (!formM) return; setGalat(''); setInfo('')
    if (!formM.judul?.trim()) return setGalat('Judul masalah wajib diisi.')
    const isi = { siklus_id: siklus.id, indikator_id: formM.indikator_id ?? null, rapor_id: formM.rapor_id ?? null, judul: formM.judul.trim(), kesenjangan: kosong(formM.kesenjangan), akar_masalah: kosong(formM.akar_masalah), prioritas: Number(formM.prioritas ?? 3), dampak: kosong(formM.dampak), strategi: kosong(formM.strategi), terverifikasi: formM.terverifikasi ?? false }
    setSibuk(true)
    const r = formM.id ? await supabase.from('spmi_masalah').update(isi).eq('id', formM.id) : await supabase.from('spmi_masalah').insert(isi)
    setSibuk(false)
    if (r.error) return setGalat(r.error.message)
    setFormM(null); setInfo('Masalah tersimpan.'); void baca()
  }

  async function simpanP(e: FormEvent) {
    e.preventDefault(); if (!formP) return; setGalat(''); setInfo('')
    if (!formP.nama?.trim()) return setGalat('Nama program wajib diisi.')
    const ang = angka(formP.anggaranTeks ?? null)
    if (formP.anggaranTeks?.trim() && (ang === null || ang < 0)) return setGalat('Anggaran harus berupa angka rupiah tanpa titik.')
    if (formP.mulai && formP.selesai && formP.selesai < formP.mulai) return setGalat('Tanggal selesai tidak boleh sebelum tanggal mulai.')
    if (formP.tw_mulai && formP.tw_selesai && formP.tw_selesai < formP.tw_mulai) return setGalat('Triwulan selesai tidak boleh sebelum triwulan mulai.')
    const pjNama = formP.pj_ptk_id ? ptk.find((p) => p.id === formP.pj_ptk_id)?.nama ?? formP.pj_nama : formP.pj_nama
    const isi = {
      siklus_id: siklus.id, masalah_id: formP.masalah_id || null, nama: formP.nama.trim(), tujuan: kosong(formP.tujuan), kegiatan: kosong(formP.kegiatan),
      pj_ptk_id: formP.pj_ptk_id || null, pj_nama: kosong(pjNama), mulai: formP.mulai || null, selesai: formP.selesai || null, anggaran: ang,
      sumber_dana: kosong(formP.sumber_dana), indikator_keberhasilan: kosong(formP.indikator_keberhasilan),
      progres: Math.max(0, Math.min(100, Number(formP.progres ?? 0) || 0)), status: formP.status ?? 'rencana',
      tahap: formP.tahap ?? 'melaksanakan', tw_mulai: formP.tw_mulai ?? null, tw_selesai: formP.tw_selesai ?? formP.tw_mulai ?? null, target_output: kosong(formP.target_output), urutan: Number(formP.urutan ?? 100) || 100,
    }
    setSibuk(true)
    const r = formP.id ? await supabase.from('spmi_program').update(isi).eq('id', formP.id) : await supabase.from('spmi_program').insert(isi)
    setSibuk(false)
    if (r.error) return setGalat(r.error.message)
    setFormP(null); setInfo('Program tersimpan.'); void baca()
  }

  async function simpanB(e: FormEvent) {
    e.preventDefault(); if (!formB) return; setGalat(''); setInfo('')
    if (!formB.uraian?.trim()) return setGalat('Uraian bukti wajib diisi.')
    if (!tautanSah(formB.tautan)) return setGalat('Tautan bukti harus diawali https://')
    setSibuk(true)
    const r = await supabase.from('spmi_bukti').insert({ program_id: formB.program_id, tanggal: formB.tanggal || new Date().toISOString().slice(0, 10), uraian: formB.uraian.trim(), tautan: kosong(formB.tautan) })
    setSibuk(false)
    if (r.error) return setGalat(r.error.message)
    setFormB(null); setInfo('Bukti tersimpan.'); void baca()
  }

  async function hapus(tabel: 'spmi_masalah' | 'spmi_program' | 'spmi_bukti', id: string, nm: string) {
    if (!window.confirm(`Hapus ${nm}?`)) return
    const r = await supabase.from(tabel).delete().eq('id', id)
    if (r.error) return setGalat(r.error.message)
    setFormM(null); setFormP(null); setInfo('Data dihapus.'); void baca()
  }

  const kartuProgram = (p: Program) => {
    const bk = bukti.filter((b) => b.program_id === p.id)
    const telat = ['rencana', 'berjalan', 'tertunda'].includes(p.status) && p.selesai && p.selesai < new Date().toISOString().slice(0, 10)
    const buka = terbuka === p.id
    return (
      <div key={p.id} style={{ borderTop: '1px solid var(--garis)', paddingTop: 10, marginTop: 10 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <b style={{ flex: 1 }}>{p.nama}{hak.ptk && p.pj_ptk_id === hak.ptk && <span className="catatan"> · tanggungan Anda</span>}</b>
          <span className="lencana" style={{ marginBottom: 0 }}>{namaStatus(p.status)}</span>
          {telat && <span className="catatan galat">Lewat jadwal</span>}
          <span className="catatan">{p.progres}%</span>
          <button className="tombol" onClick={() => setTerbuka(buka ? null : p.id)} aria-expanded={buka}>{buka ? 'Tutup' : 'Rincian'}</button>
          {hak.milik(p.pj_ptk_id) && <button className="tombol" onClick={() => setFormP({ ...p, anggaranTeks: p.anggaran?.toString() ?? '' })}>Ubah</button>}
        </div>
        <progress value={p.progres} max={100} style={{ width: '100%', marginTop: 6 }} aria-label={`Progres ${p.nama}`} />
        <p className="catatan" style={{ marginTop: 4 }}>PJ: {p.pj_nama ?? '-'} · {teksTw(p.tw_mulai, p.tw_selesai)}{p.mulai || p.selesai ? ` · ${tgl(p.mulai)} sampai ${tgl(p.selesai)}` : ''} · Anggaran {rupiah(p.anggaran)}{p.sumber_dana ? ` (${p.sumber_dana})` : ''} · {bk.length} bukti</p>
        {buka && (
          <div style={{ marginTop: 8 }}>
            {p.tujuan && <p><b>Tujuan:</b> {p.tujuan}</p>}
            {p.kegiatan && <p style={{ whiteSpace: 'pre-wrap' }}><b>Kegiatan:</b> {p.kegiatan}</p>}
            {p.target_output && <p><b>Target/output:</b> {p.target_output}</p>}
            {p.indikator_keberhasilan && <p><b>Indikator keberhasilan:</b> {p.indikator_keberhasilan}</p>}
            {p.masalah_id && <p className="catatan">Menjawab masalah: {masalah.find((m) => m.id === p.masalah_id)?.judul}</p>}
            <h4>Bukti pelaksanaan</h4>
            {bk.length === 0 && <p className="catatan">Belum ada bukti.</p>}
            <ul>{bk.map((b) => <li key={b.id}>{tgl(b.tanggal)}: {b.uraian} {b.tautan && <a href={b.tautan} target="_blank" rel="noreferrer noopener">Buka</a>} {bolehKelola && <button className="tombol" style={{ padding: '2px 8px' }} onClick={() => hapus('spmi_bukti', b.id, 'bukti ini')}>Hapus</button>}</li>)}</ul>
            {hak.milik(p.pj_ptk_id) && formB?.program_id !== p.id && <button className="tombol" onClick={() => setFormB({ program_id: p.id })}>Tambah bukti</button>}
            {formB?.program_id === p.id && (
              <form className="form" onSubmit={simpanB} style={{ display: 'grid', gap: 8, maxWidth: 640 }}>
                <div className="grid grid-2">
                  <label>Tanggal<input type="date" value={formB.tanggal ?? ''} onChange={(e) => setFormB((x) => x && { ...x, tanggal: e.target.value })} /></label>
                  <label>Tautan<input type="url" value={formB.tautan ?? ''} onChange={(e) => setFormB((x) => x && { ...x, tautan: e.target.value })} placeholder="https://..." /></label>
                </div>
                <label>Uraian<input value={formB.uraian ?? ''} onChange={(e) => setFormB((x) => x && { ...x, uraian: e.target.value })} placeholder="Contoh: Notulen rapat sosialisasi, foto kegiatan" /></label>
                <div className="aksi" style={{ marginTop: 0 }}>
                  <button className="tombol tombol-isi" disabled={sibuk}>Simpan bukti</button>
                  <button type="button" className="tombol" onClick={() => setFormB(null)}>Batal</button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    )
  }

  const progTampil = program.filter((p) => !hanyaSaya || p.pj_ptk_id === hak.ptk)
  const tanpaMasalah = progTampil.filter((p) => !p.masalah_id || !masalah.some((m) => m.id === p.masalah_id))

  return (
    <>
      {galat && <p className="kartu galat" role="alert">{galat}</p>}
      {info && <p className="kartu" role="status">{info}</p>}

      {bolehTulis && (kandInd.length > 0 || kandRap.length > 0) && (
        <section className="kartu">
          <h3 style={{ marginTop: 0 }}>Kandidat masalah</h3>
          <p className="catatan">Dari indikator yang belum tercapai dan Rapor Pendidikan {tahunRapor ?? ''} berkategori kurang. Pilih 3 sampai 5 yang paling berdampak.</p>
          <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
            {kandRap.map((r) => <li key={r.id}>Rapor: {r.kode} {r.nama} <button className="tombol" style={{ padding: '2px 8px' }} onClick={() => dariRapor(r)}>Jadikan masalah</button></li>)}
            {kandInd.map((x) => <li key={x.id}>Indikator: {x.uraian} <button className="tombol" style={{ padding: '2px 8px' }} onClick={() => dariIndikator(x)}>Jadikan masalah</button></li>)}
          </ul>
        </section>
      )}

      <div className="aksi">
        {bolehTulis && <button className="tombol" onClick={() => setFormM({ prioritas: 3 })}>Tambah masalah</button>}
        {bolehTulis && <button className="tombol" onClick={() => setFormP({ status: 'rencana', progres: 0, tahap: siklus.tahap === 'selesai' ? 'melaksanakan' : siklus.tahap })}>Tambah program</button>}
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>Tampilkan
          <select value={tampil} onChange={(e) => setTampil(e.target.value as typeof tampil)}>
            <option value="tahap">Program per tahap</option>
            <option value="jadwal">Jadwal triwulan</option>
            <option value="masalah">Masalah dan programnya</option>
          </select>
        </label>
        {hak.ptk && <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={hanyaSaya} onChange={(e) => setHanyaSaya(e.target.checked)} /> Hanya tanggungan saya</label>}
      </div>

      {formM && (
        <form className="form kartu jarak" onSubmit={simpanM} style={{ display: 'grid', gap: 10, maxWidth: 720 }}>
          <h3 style={{ margin: 0 }}>{formM.id ? 'Ubah masalah' : 'Masalah baru'}</h3>
          <label>Masalah<input value={formM.judul ?? ''} onChange={(e) => setFormM((x) => x && { ...x, judul: e.target.value })} /></label>
          <label>Kesenjangan (kondisi nyata dibanding standar)<textarea rows={2} value={formM.kesenjangan ?? ''} onChange={(e) => setFormM((x) => x && { ...x, kesenjangan: e.target.value })} /></label>
          <label>Akar masalah<textarea rows={3} value={formM.akar_masalah ?? ''} onChange={(e) => setFormM((x) => x && { ...x, akar_masalah: e.target.value })} placeholder="Mengapa kesenjangan ini terjadi? Tulis penyebab yang bisa ditangani sekolah." /></label>
          <label>Dampak terhadap mutu<textarea rows={2} value={formM.dampak ?? ''} onChange={(e) => setFormM((x) => x && { ...x, dampak: e.target.value })} /></label>
          <label>Solusi atau strategi pemecahan<textarea rows={2} value={formM.strategi ?? ''} onChange={(e) => setFormM((x) => x && { ...x, strategi: e.target.value })} /></label>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={formM.terverifikasi ?? false} onChange={(e) => setFormM((x) => x && { ...x, terverifikasi: e.target.checked })} /> Sudah diverifikasi dengan data kondisi aktual sekolah</label>
          <label>Prioritas (1 paling tinggi)
            <select value={formM.prioritas ?? 3} onChange={(e) => setFormM((x) => x && { ...x, prioritas: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <div className="aksi" style={{ marginTop: 0 }}>
            <button className="tombol tombol-isi" disabled={sibuk}>Simpan</button>
            <button type="button" className="tombol" onClick={() => setFormM(null)}>Batal</button>
            {formM.id && bolehKelola && <button type="button" className="tombol" onClick={() => hapus('spmi_masalah', formM.id!, 'masalah ini (program tetap ada)')}>Hapus</button>}
          </div>
        </form>
      )}

      {formP && (
        <form className="form kartu jarak" onSubmit={simpanP} style={{ display: 'grid', gap: 10, maxWidth: 720 }}>
          <h3 style={{ margin: 0 }}>{formP.id ? 'Ubah program' : 'Program peningkatan mutu baru'}</h3>
          <label>Untuk masalah
            <select disabled={!hak.penuh} value={formP.masalah_id ?? ''} onChange={(e) => setFormP((x) => x && { ...x, masalah_id: e.target.value || null })}>
              <option value="">Tanpa masalah terkait</option>
              {masalah.map((m) => <option key={m.id} value={m.id}>P{m.prioritas}: {m.judul}</option>)}
            </select>
          </label>
          <label>Nama program<input value={formP.nama ?? ''} onChange={(e) => setFormP((x) => x && { ...x, nama: e.target.value })} /></label>
          <div className="grid grid-3">
            <label>Tahap siklus
              <select disabled={!hak.penuh} value={formP.tahap ?? 'melaksanakan'} onChange={(e) => setFormP((x) => x && { ...x, tahap: e.target.value })}>
                {TAHAP.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label>Triwulan mulai
              <select value={formP.tw_mulai ?? ''} onChange={(e) => setFormP((x) => x && { ...x, tw_mulai: e.target.value ? Number(e.target.value) : null })}>
                <option value="">-</option>{TRIWULAN.map((t, i) => <option key={t} value={i + 1}>TW {t}</option>)}
              </select>
            </label>
            <label>Triwulan selesai
              <select value={formP.tw_selesai ?? ''} onChange={(e) => setFormP((x) => x && { ...x, tw_selesai: e.target.value ? Number(e.target.value) : null })}>
                <option value="">-</option>{TRIWULAN.map((t, i) => <option key={t} value={i + 1}>TW {t}</option>)}
              </select>
            </label>
          </div>
          <label>Target/output<input value={formP.target_output ?? ''} onChange={(e) => setFormP((x) => x && { ...x, target_output: e.target.value })} /></label>
          <label>Tujuan<textarea rows={2} value={formP.tujuan ?? ''} onChange={(e) => setFormP((x) => x && { ...x, tujuan: e.target.value })} /></label>
          <label>Kegiatan<textarea rows={3} value={formP.kegiatan ?? ''} onChange={(e) => setFormP((x) => x && { ...x, kegiatan: e.target.value })} /></label>
          <label>Indikator keberhasilan<input value={formP.indikator_keberhasilan ?? ''} onChange={(e) => setFormP((x) => x && { ...x, indikator_keberhasilan: e.target.value })} placeholder="Contoh: jurnal mengajar terisi 90% kelas ajar pada Mei 2027" /></label>
          <div className="grid grid-2">
            <label>Penanggung jawab (PTK)
              <select disabled={!hak.penuh} value={formP.pj_ptk_id ?? ''} onChange={(e) => setFormP((x) => x && { ...x, pj_ptk_id: e.target.value || null })}>
                <option value="">Isi nama manual</option>
                {ptk.map((p) => <option key={p.id} value={p.id}>{p.nama}</option>)}
              </select>
            </label>
            {!formP.pj_ptk_id && <label>Nama penanggung jawab<input value={formP.pj_nama ?? ''} onChange={(e) => setFormP((x) => x && { ...x, pj_nama: e.target.value })} /></label>}
          </div>
          <div className="grid grid-2">
            <label>Mulai<input type="date" value={formP.mulai ?? ''} onChange={(e) => setFormP((x) => x && { ...x, mulai: e.target.value })} /></label>
            <label>Selesai<input type="date" value={formP.selesai ?? ''} onChange={(e) => setFormP((x) => x && { ...x, selesai: e.target.value })} /></label>
          </div>
          <div className="grid grid-2">
            <label>Anggaran (Rp)<input inputMode="numeric" value={formP.anggaranTeks ?? ''} onChange={(e) => setFormP((x) => x && { ...x, anggaranTeks: e.target.value })} /></label>
            <label>Sumber dana<input value={formP.sumber_dana ?? ''} onChange={(e) => setFormP((x) => x && { ...x, sumber_dana: e.target.value })} placeholder="Contoh: BOSP (RKAS), komite" /></label>
          </div>
          <div className="grid grid-2">
            <label>Status
              <select value={formP.status ?? 'rencana'} onChange={(e) => setFormP((x) => x && { ...x, status: e.target.value })}>
                {STATUS_PROGRAM.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label>Progres: {formP.progres ?? 0}%<input type="range" min={0} max={100} step={5} value={formP.progres ?? 0} onChange={(e) => setFormP((x) => x && { ...x, progres: Number(e.target.value) })} /></label>
          </div>
          <div className="aksi" style={{ marginTop: 0 }}>
            <button className="tombol tombol-isi" disabled={sibuk}>Simpan</button>
            <button type="button" className="tombol" onClick={() => setFormP(null)}>Batal</button>
            {formP.id && bolehKelola && <button type="button" className="tombol" onClick={() => hapus('spmi_program', formP.id!, `program ${formP.nama} beserta bukti dan evaluasinya`)}>Hapus</button>}
          </div>
        </form>
      )}

      {masalah.length === 0 && program.length === 0 && <p className="kartu jarak catatan">Belum ada masalah atau program pada siklus ini.</p>}

      {tampil === 'tahap' && TAHAP.map(([k, v, ket]) => {
        const daftar = progTampil.filter((p) => p.tahap === k)
        if (daftar.length === 0) return null
        return (
          <section key={k} className="kartu jarak" style={siklus.tahap === k ? { borderColor: 'var(--warna-aksen)' } : undefined}>
            <h3 style={{ margin: 0 }}>{v} <span className="catatan">({daftar.length} program{siklus.tahap === k ? ', tahap aktif' : ''})</span></h3>
            <p className="catatan" style={{ marginTop: 4 }}>{ket}</p>
            {daftar.map(kartuProgram)}
          </section>
        )
      })}

      {tampil === 'jadwal' && (
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table className="tabel">
            <thead><tr><th>Program</th><th>Tahap</th><th>PJ</th>{TRIWULAN.map((t) => <th key={t} style={{ textAlign: 'center' }}>TW {t}</th>)}<th>Status</th></tr></thead>
            <tbody>
              {progTampil.map((p) => (
                <tr key={p.id}>
                  <td>{p.nama}</td><td className="catatan">{namaTahap(p.tahap)}</td><td className="catatan">{p.pj_nama ?? '-'}</td>
                  {TRIWULAN.map((t, i) => {
                    const aktif = p.tw_mulai !== null && i + 1 >= p.tw_mulai && i + 1 <= (p.tw_selesai ?? p.tw_mulai)
                    return <td key={t} style={{ textAlign: 'center', background: aktif ? 'var(--latar-lembut)' : undefined }}>{aktif ? '✓' : ''}</td>
                  })}
                  <td>{namaStatus(p.status)} {p.progres > 0 && `(${p.progres}%)`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="catatan jarak">TW I sampai IV adalah pembagian triwulan dalam satu tahun program. Tanggal pasti dapat diisi per program bila sudah ditetapkan.</p>
        </div>
      )}

      {tampil === 'masalah' && masalah.map((m) => (
        <section key={m.id} className="kartu jarak">
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="lencana" style={{ marginBottom: 0 }}>Prioritas {m.prioritas}</span>
            <h3 style={{ margin: 0, flex: 1 }}>{m.judul}</h3>
            {bolehTulis && <button className="tombol" onClick={() => setFormM(m)}>Ubah</button>}
            {bolehTulis && <button className="tombol" onClick={() => setFormP({ masalah_id: m.id, status: 'rencana', progres: 0 })}>Tambah program</button>}
          </div>
          {!m.terverifikasi && <p className="catatan galat" style={{ marginTop: 6 }}>Belum diverifikasi dengan data kondisi aktual.</p>}
          {m.kesenjangan && <p style={{ marginBottom: 0, whiteSpace: 'pre-wrap' }}><b>Kesenjangan:</b> {m.kesenjangan}</p>}
          {m.dampak && <p style={{ marginBottom: 0 }}><b>Dampak:</b> {m.dampak}</p>}
          {m.strategi && <p style={{ marginBottom: 0 }}><b>Strategi:</b> {m.strategi}</p>}
          <p style={{ marginBottom: 0 }}><b>Akar masalah:</b> {m.akar_masalah ?? <span className="catatan galat">belum ditelusuri</span>}</p>
          {progTampil.filter((p) => p.masalah_id === m.id).map(kartuProgram)}
          {!program.some((p) => p.masalah_id === m.id) && <p className="catatan" style={{ marginTop: 8 }}>Belum ada program untuk masalah ini.</p>}
        </section>
      ))}

      {tampil === 'masalah' && tanpaMasalah.length > 0 && (
        <section className="kartu jarak">
          <h3 style={{ margin: 0 }}>Program tanpa masalah terkait</h3>
          {tanpaMasalah.map(kartuProgram)}
        </section>
      )}
    </>
  )
}

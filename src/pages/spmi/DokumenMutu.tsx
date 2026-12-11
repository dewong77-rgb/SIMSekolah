// Dokumen mutu SPMI: daftar dokumen wajib per tahap siklus. Setiap dokumen bisa diisi dengan tiga cara:
// unduh templat .docx lalu unggah hasilnya, ketik langsung di SIMS, atau unggah berkas yang sudah ada.
// Berkas disimpan di Google Drive sekolah lewat Edge Function "drive"; izin diperiksa basis data.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { panggil } from '../../lib/rpc'
import Pager, { efektif } from '../../components/Pager'
import { AKSEPTASI, unduhBerkas, unggahBerkas } from '../../lib/berkas'
import { cetakDokumen, unduhDocx } from '../../lib/dokumenDraf'
import {
  JENIS_DOKUMEN, KOLOM_DOKUMEN, STATUS_DOKUMEN, TAHAP, TRIWULAN, hakSpmi, kosong, namaTahap, type DokumenSpmi, type Siklus,
} from '../../lib/spmi'
import { TEMPLAT, blokKeTeks, muatDataSpmi, namaTemplat, susunTemplat, teksKeBlok, type DataSpmi } from '../../lib/spmiTemplat'

type ProgramRingkas = { id: string; nama: string; pj_ptk_id: string | null; pj_nama: string | null; tahap: string }
const namaJenis = (k: string) => JENIS_DOKUMEN.find((j) => j[0] === k)?.[1] ?? k
const LENCANA: Record<string, string> = { belum: 'catatan galat', draf: 'catatan', final: 'catatan sukses' }

export default function DokumenMutu({ izin, siklus }: { izin: string[]; siklus: Siklus | null }) {
  const hak = hakSpmi(izin)
  const [dokumen, setDokumen] = useState<DokumenSpmi[]>([])
  const [program, setProgram] = useState<ProgramRingkas[]>([])
  const [ptk, setPtk] = useState<{ id: string; nama: string }[]>([])
  const [galat, setGalat] = useState('')
  const [info, setInfo] = useState('')
  const [sibuk, setSibuk] = useState<string | null>(null)
  const [persen, setPersen] = useState<number | null>(null)
  const [memuat, setMemuat] = useState(true)
  // filter
  const [lingkup, setLingkup] = useState<'siklus' | 'induk'>(siklus ? 'siklus' : 'induk')
  const [tahap, setTahap] = useState('')
  const [status, setStatus] = useState('')
  const [milikSaya, setMilikSaya] = useState(false)
  const [cari, setCari] = useState('')
  const [arsip, setArsip] = useState(false)
  const [hal, setHal] = useState(1)
  const [ukuran, setUkuran] = useState(10)
  // penyunting
  const [form, setForm] = useState<Partial<DokumenSpmi> | null>(null)
  const [ketik, setKetik] = useState<{ dok: DokumenSpmi; isi: string; asal: string } | null>(null)
  const berkasRef = useRef<HTMLInputElement>(null)
  const targetUnggah = useRef<DokumenSpmi | null>(null)
  const cache = useRef(new Map<string, DataSpmi>())

  useEffect(() => { panggil<{ id: string; nama: string }[]>('ptk_pilihan').then((p) => setPtk(p ?? [])).catch(() => setPtk([])) }, [])
  const namaPtk = (id: string | null) => (id ? ptk.find((p) => p.id === id)?.nama ?? null : null)

  const baca = useCallback(async () => {
    const [d, p] = await Promise.all([
      supabase.from('spmi_dokumen').select(KOLOM_DOKUMEN).order('urutan').order('judul'),
      siklus ? supabase.from('spmi_program').select('id,nama,pj_ptk_id,pj_nama,tahap').eq('siklus_id', siklus.id).order('urutan') : Promise.resolve({ data: [], error: null }),
    ])
    setMemuat(false)
    if (d.error || p.error) return setGalat((d.error ?? p.error)!.message)
    setDokumen((d.data ?? []) as unknown as DokumenSpmi[]); setProgram((p.data ?? []) as ProgramRingkas[])
  }, [siklus])
  useEffect(() => { void baca() }, [baca])
  useEffect(() => { setHal(1) }, [lingkup, tahap, status, milikSaya, cari, arsip])

  const progById = useMemo(() => new Map(program.map((p) => [p.id, p])), [program])
  const pjDok = (x: DokumenSpmi) => x.pj_ptk_id ?? (x.program_id ? progById.get(x.program_id)?.pj_ptk_id ?? null : null)
  const pjTeks = (x: DokumenSpmi) => {
    const id = pjDok(x)
    const p = x.program_id ? progById.get(x.program_id) : null
    return namaPtk(id) ?? p?.pj_nama ?? null
  }
  const bolehIsi = (x: DokumenSpmi) => hak.penuh || (hak.catat && !!hak.ptk && pjDok(x) === hak.ptk && x.status !== 'final')

  const daftarLingkup = dokumen.filter((x) => (lingkup === 'induk' ? x.siklus_id === null : x.siklus_id === siklus?.id) && x.diarsipkan === arsip)
  const tampil = daftarLingkup.filter((x) =>
    (!tahap || x.tahap === tahap) && (!status || x.status === status) && (!milikSaya || pjDok(x) === hak.ptk) &&
    (!cari.trim() || `${x.judul} ${x.nomor ?? ''} ${pjTeks(x) ?? ''}`.toLowerCase().includes(cari.trim().toLowerCase())))
  const per = efektif(ukuran)
  const halaman = tampil.slice((hal - 1) * per, hal * per)
  const hitung = (s: string) => daftarLingkup.filter((x) => x.status === s).length

  async function siapkanSiklus() {
    if (!siklus) return
    setGalat(''); setInfo(''); setSibuk('siapkan')
    try { const n = await panggil<number>('spmi_siapkan_dokumen_siklus', { p_siklus: siklus.id }); setInfo(n ? `${n} dokumen wajib ditambahkan dari program siklus.` : 'Daftar dokumen siklus sudah lengkap.'); await baca() }
    catch (e) { setGalat((e as Error).message) } finally { setSibuk(null) }
  }

  async function dataUntuk(x: DokumenSpmi) {
    const k = x.siklus_id ?? siklus?.id ?? ''
    if (!cache.current.has(k)) cache.current.set(k, await muatDataSpmi(k || null))
    return cache.current.get(k)!
  }
  const namaBerkas = (x: DokumenSpmi) => `${x.judul}${siklus ? ' ' + siklus.tahun_ajaran.replace('/', '-') : ''}`

  async function unduhTemplat(x: DokumenSpmi) {
    setGalat(''); setSibuk(x.id + 't')
    try { unduhDocx(susunTemplat(x, await dataUntuk(x)), namaBerkas(x)) }
    catch (e) { setGalat((e as Error).message) } finally { setSibuk(null) }
  }

  async function bukaKetik(x: DokumenSpmi) {
    setGalat(''); setInfo(''); setSibuk(x.id + 'k')
    const r = await supabase.from('spmi_dokumen').select('isi').eq('id', x.id).single()
    setSibuk(null)
    if (r.error) return setGalat(r.error.message)
    const isi = (r.data?.isi as string | null) ?? ''
    setForm(null); setKetik({ dok: x, isi, asal: isi })
    setTimeout(() => document.getElementById('ketik-spmi')?.scrollIntoView({ behavior: 'smooth' }), 50)
  }

  async function isiDariTemplat() {
    if (!ketik) return
    if (ketik.isi.trim() && !window.confirm('Ganti isian sekarang dengan templat? Ketikan yang belum disimpan akan hilang.')) return
    setSibuk('templat')
    try { const t = blokKeTeks(susunTemplat(ketik.dok, await dataUntuk(ketik.dok))); setKetik((k) => (k ? { ...k, isi: t } : k)) }
    catch (e) { setGalat((e as Error).message) } finally { setSibuk(null) }
  }

  async function simpanKetik() {
    if (!ketik) return
    setGalat(''); setInfo(''); setSibuk('simpan')
    const r = await supabase.from('spmi_dokumen').update({ isi: ketik.isi.trim() ? ketik.isi : null }).eq('id', ketik.dok.id)
    setSibuk(null)
    if (r.error) return setGalat(r.error.message)
    setKetik((k) => (k ? { ...k, asal: k.isi } : k)); setInfo('Isian tersimpan.'); void baca()
  }

  function pilihUnggah(x: DokumenSpmi) {
    targetUnggah.current = x
    berkasRef.current?.click()
  }
  async function unggah(f: File | undefined) {
    const x = targetUnggah.current
    if (berkasRef.current) berkasRef.current.value = ''
    if (!f || !x) return
    setGalat(''); setInfo(''); setSibuk(x.id + 'u'); setPersen(0)
    try {
      const b = await unggahBerkas(f, 'spmi', x.id, setPersen)
      const r = await supabase.from('spmi_dokumen').update({ berkas_id: b.id, berkas_nama: b.nama }).eq('id', x.id)
      if (r.error) throw new Error(r.error.message)
      setInfo(`${b.nama} terunggah ke Drive sekolah untuk "${x.judul}".`); await baca()
    } catch (e) { setGalat((e as Error).message) } finally { setSibuk(null); setPersen(null) }
  }

  async function unduh(x: DokumenSpmi) {
    if (!x.berkas_id) return
    setGalat(''); setSibuk(x.id + 'd')
    try { await unduhBerkas(x.berkas_id, x.berkas_nama ?? x.judul) } catch (e) { setGalat((e as Error).message) } finally { setSibuk(null) }
  }

  async function ubahStatus(x: DokumenSpmi, s: DokumenSpmi['status']) {
    setGalat(''); setInfo('')
    const r = await supabase.from('spmi_dokumen').update({ status: s }).eq('id', x.id)
    if (r.error) return setGalat(r.error.message)
    setInfo(s === 'final' ? `"${x.judul}" ditetapkan final.` : `"${x.judul}" dikembalikan ke draf.`); void baca()
  }

  async function aturPublik(x: DokumenSpmi, publik: boolean) {
    setGalat(''); setInfo('')
    const r = await supabase.from('spmi_dokumen').update({ tampil_publik: publik }).eq('id', x.id)
    if (r.error) return setGalat(r.error.message)
    setInfo(publik
      ? `"${x.judul}" tampil di halaman Mutu Sekolah (situs publik).${x.tautan ? '' : ' Isi kolom Tautan dengan tautan berbagi agar pengunjung dapat membukanya.'}`
      : `"${x.judul}" ditarik dari situs publik.`)
    void baca()
  }

  async function simpanForm(e: FormEvent) {
    e.preventDefault(); if (!form) return; setGalat(''); setInfo('')
    if (!form.judul?.trim()) return setGalat('Judul dokumen wajib diisi.')
    if (form.tautan?.trim() && !/^https:\/\/\S+$/i.test(form.tautan.trim())) return setGalat('Tautan harus diawali https://')
    const isi = {
      jenis: form.jenis ?? 'lainnya', judul: form.judul.trim(), nomor: kosong(form.nomor), tahun: form.tahun ? Number(form.tahun) : null,
      tautan: kosong(form.tautan), catatan: kosong(form.catatan), diarsipkan: form.diarsipkan ?? false,
      siklus_id: form.siklus_id ?? null, tahap: form.tahap || null, program_id: form.program_id || null, pj_ptk_id: form.pj_ptk_id || null,
      templat: form.templat || 'umum', tw: form.tw ? Number(form.tw) : null, urutan: Number(form.urutan ?? 100) || 100,
    }
    setSibuk('form')
    const r = form.id ? await supabase.from('spmi_dokumen').update(isi).eq('id', form.id) : await supabase.from('spmi_dokumen').insert(isi)
    setSibuk(null)
    if (r.error) return setGalat(r.error.message)
    setForm(null); setInfo('Dokumen tersimpan.'); void baca()
  }

  async function hapus(x: Partial<DokumenSpmi>) {
    if (!x.id || !window.confirm(`Hapus "${x.judul}" dari daftar? Berkas di Drive tetap tersimpan.`)) return
    const r = await supabase.from('spmi_dokumen').delete().eq('id', x.id)
    if (r.error) return setGalat(r.error.message)
    setForm(null); setInfo('Dokumen dihapus dari daftar.'); void baca()
  }

  const berubah = ketik ? ketik.isi !== ketik.asal : false

  return (
    <>
      {galat && <p className="kartu galat" role="alert">{galat}</p>}
      {info && <p className="kartu" role="status">{info}</p>}
      <input ref={berkasRef} type="file" accept={AKSEPTASI} hidden onChange={(e) => void unggah(e.target.files?.[0])} />

      <p className="catatan" style={{ marginTop: 0 }}>
        Tiga cara mengisi dokumen: <b>Templat .docx</b> (unduh, sunting di Word, lalu unggah), <b>Ketik</b> langsung di SIMS (bisa diunduh .docx atau dicetak PDF), atau <b>Unggah</b> berkas yang sudah ada (PDF, Word, Excel, gambar, maks 25 MB). Berkas tersimpan di Google Drive sekolah, folder SPMI per tahap.
      </p>

      <div className="aksi" style={{ alignItems: 'center' }}>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}>Daftar
          <select value={lingkup} onChange={(e) => setLingkup(e.target.value as 'siklus' | 'induk')}>
            {siklus && <option value="siklus">Dokumen siklus {siklus.tahun_ajaran}</option>}
            <option value="induk">Dokumen induk (lintas siklus)</option>
          </select>
        </label>
        {hak.penuh && lingkup === 'siklus' && siklus && <button className="tombol" disabled={!!sibuk} onClick={siapkanSiklus}>Siapkan dokumen wajib dari program</button>}
        {hak.penuh && <button className="tombol" onClick={() => { setKetik(null); setForm({ jenis: 'lainnya', templat: 'umum', siklus_id: lingkup === 'siklus' ? siklus?.id ?? null : null, tahap: lingkup === 'siklus' ? 'menetapkan' : null, urutan: 100 }) }}>Tambah dokumen</button>}
      </div>

      <div className="grid grid-3 jarak">
        <div className="kartu"><b>{hitung('final')}</b> final</div>
        <div className="kartu"><b>{hitung('draf')}</b> draf</div>
        <div className="kartu"><b>{hitung('belum')}</b> belum ada isi</div>
      </div>

      {form && (
        <form className="form kartu jarak" onSubmit={simpanForm} style={{ display: 'grid', gap: 10, maxWidth: 760 }}>
          <h3>{form.id ? 'Ubah dokumen' : 'Dokumen baru'}</h3>
          <label>Judul<input value={form.judul ?? ''} onChange={(e) => setForm((x) => ({ ...x, judul: e.target.value }))} /></label>
          <div className="grid grid-2">
            <label>Jenis
              <select value={form.jenis ?? 'lainnya'} onChange={(e) => setForm((x) => ({ ...x, jenis: e.target.value }))}>
                {JENIS_DOKUMEN.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label>Templat
              <select value={form.templat ?? 'umum'} onChange={(e) => setForm((x) => ({ ...x, templat: e.target.value }))}>
                {TEMPLAT.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
          </div>
          {form.siklus_id && (
            <>
              <div className="grid grid-2">
                <label>Tahap
                  <select value={form.tahap ?? ''} onChange={(e) => setForm((x) => ({ ...x, tahap: e.target.value || null }))}>
                    <option value="">Tanpa tahap</option>
                    {TAHAP.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                </label>
                <label>Tenggat triwulan
                  <select value={form.tw ?? ''} onChange={(e) => setForm((x) => ({ ...x, tw: e.target.value ? Number(e.target.value) : null }))}>
                    <option value="">-</option>
                    {TRIWULAN.map((t, i) => <option key={t} value={i + 1}>TW {t}</option>)}
                  </select>
                </label>
              </div>
              <label>Program terkait (PJ program boleh mengisi dokumen ini)
                <select value={form.program_id ?? ''} onChange={(e) => setForm((x) => ({ ...x, program_id: e.target.value || null }))}>
                  <option value="">Tidak terkait program</option>
                  {program.map((p) => <option key={p.id} value={p.id}>{namaTahap(p.tahap)}: {p.nama}</option>)}
                </select>
              </label>
            </>
          )}
          <label>PTK penanggung jawab dokumen (kosongkan untuk mengikuti PJ program)
            <select value={form.pj_ptk_id ?? ''} onChange={(e) => setForm((x) => ({ ...x, pj_ptk_id: e.target.value || null }))}>
              <option value="">Ikuti PJ program / belum ditentukan</option>
              {ptk.map((p) => <option key={p.id} value={p.id}>{p.nama}</option>)}
            </select>
          </label>
          <div className="grid grid-2">
            <label>Nomor<input value={form.nomor ?? ''} onChange={(e) => setForm((x) => ({ ...x, nomor: e.target.value }))} /></label>
            <label>Tahun<input type="number" value={form.tahun ?? ''} onChange={(e) => setForm((x) => ({ ...x, tahun: e.target.value ? Number(e.target.value) : null }))} /></label>
          </div>
          <label>Tautan luar (opsional)<input type="url" value={form.tautan ?? ''} onChange={(e) => setForm((x) => ({ ...x, tautan: e.target.value }))} placeholder="https://..." /></label>
          <label>Catatan<textarea rows={2} value={form.catatan ?? ''} onChange={(e) => setForm((x) => ({ ...x, catatan: e.target.value }))} /></label>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={form.diarsipkan ?? false} onChange={(e) => setForm((x) => ({ ...x, diarsipkan: e.target.checked }))} /> Arsipkan</label>
          <div className="aksi">
            <button className="tombol tombol-isi" disabled={!!sibuk}>Simpan</button>
            <button type="button" className="tombol" onClick={() => setForm(null)}>Batal</button>
            {form.id && hak.kelola && <button type="button" className="tombol" onClick={() => hapus(form)}>Hapus</button>}
          </div>
        </form>
      )}

      {ketik && (
        <section id="ketik-spmi" className="kartu jarak" style={{ display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, flex: 1 }}>Ketik: {ketik.dok.judul}</h3>
            {berubah && <span className="catatan galat">belum disimpan</span>}
          </div>
          <p className="catatan" style={{ margin: 0 }}>
            Format: <code># Judul</code> rata tengah, <code>## Subjudul</code>, <code>- butir</code>, tabel <code>| kolom | kolom |</code> (baris pertama jadi kepala), <code>---</code> halaman baru. Kop sekolah ditambahkan otomatis saat diunduh atau dicetak.
          </p>
          <textarea aria-label="Isi dokumen" rows={24} value={ketik.isi} readOnly={!bolehIsi(ketik.dok)}
            onChange={(e) => setKetik((k) => (k ? { ...k, isi: e.target.value } : k))}
            style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 13, width: '100%' }} />
          <div className="aksi">
            {bolehIsi(ketik.dok) && <button className="tombol tombol-isi" disabled={!!sibuk || !berubah} onClick={simpanKetik}>{sibuk === 'simpan' ? 'Menyimpan...' : 'Simpan'}</button>}
            {bolehIsi(ketik.dok) && <button className="tombol" disabled={!!sibuk} onClick={isiDariTemplat}>{sibuk === 'templat' ? 'Menyusun...' : 'Isi dari templat'}</button>}
            <button className="tombol" disabled={!ketik.isi.trim()} onClick={() => unduhDocx(teksKeBlok(ketik.isi), namaBerkas(ketik.dok))}>Unduh .docx</button>
            <button className="tombol" disabled={!ketik.isi.trim()} onClick={() => cetakDokumen(teksKeBlok(ketik.isi))}>Cetak / simpan PDF</button>
            <button className="tombol" onClick={() => { if (!berubah || window.confirm('Tutup tanpa menyimpan?')) setKetik(null) }}>Tutup</button>
          </div>
        </section>
      )}

      <div className="aksi jarak" style={{ alignItems: 'center' }}>
        <input type="search" placeholder="Cari judul, nomor, atau PJ" value={cari} onChange={(e) => setCari(e.target.value)} aria-label="Cari dokumen" style={{ minWidth: 220 }} />
        {lingkup === 'siklus' && (
          <select value={tahap} onChange={(e) => setTahap(e.target.value)} aria-label="Filter tahap">
            <option value="">Semua tahap</option>
            {TAHAP.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        )}
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter status">
          <option value="">Semua status</option>
          {STATUS_DOKUMEN.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {hak.ptk && <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={milikSaya} onChange={(e) => setMilikSaya(e.target.checked)} /> Tanggungan saya</label>}
        <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={arsip} onChange={(e) => setArsip(e.target.checked)} /> Arsip</label>
      </div>

      {persen !== null && <p className="catatan" role="status">Mengunggah ke Drive... {persen}%</p>}

      {!memuat && lingkup === 'siklus' && daftarLingkup.length === 0 && (
        <div className="kartu jarak">
          <h3>Belum ada dokumen untuk siklus ini</h3>
          <p>{hak.penuh ? 'Tekan "Siapkan dokumen wajib dari program" untuk menurunkan daftar dokumen dari keluaran setiap program dan tahap.' : 'Ketua atau koordinator SPMI belum menyiapkan daftar dokumen siklus.'}</p>
        </div>
      )}

      <div style={{ overflowX: 'auto', marginTop: 8 }}>
        <table className="tabel">
          <thead><tr>{lingkup === 'siklus' && <th>Tahap</th>}<th>Dokumen</th><th>PJ</th><th>Status</th><th>Isi</th><th>Aksi</th></tr></thead>
          <tbody>
            {tampil.length === 0 && <tr><td colSpan={6} className="catatan">Tidak ada dokumen yang cocok.</td></tr>}
            {halaman.map((x) => {
              const p = x.program_id ? progById.get(x.program_id) : null
              const boleh = bolehIsi(x)
              return (
                <tr key={x.id}>
                  {lingkup === 'siklus' && <td>{x.tahap ? namaTahap(x.tahap) : '-'}{x.tw ? <><br /><span className="catatan">TW {TRIWULAN[x.tw - 1]}</span></> : null}</td>}
                  <td>
                    <b>{x.judul}</b>{x.nomor ? <span className="catatan"> · {x.nomor}</span> : null}
                    <br /><span className="catatan">{namaJenis(x.jenis)} · templat {namaTemplat(x.templat).toLowerCase()}{p ? ` · program: ${p.nama}` : ''}</span>
                  </td>
                  <td>{pjTeks(x) ?? <span className="catatan galat">belum</span>}{hak.ptk && pjDok(x) === hak.ptk && <><br /><span className="lencana" style={{ marginBottom: 0 }}>Anda</span></>}</td>
                  <td><span className={LENCANA[x.status]}>{STATUS_DOKUMEN.find((s) => s[0] === x.status)?.[1]}</span>{x.tampil_publik && <><br /><span className="lencana" style={{ marginBottom: 0 }}>Publik</span></>}</td>
                  <td>
                    {x.berkas_id && <button className="tombol" disabled={sibuk === x.id + 'd'} onClick={() => unduh(x)} title={x.berkas_nama ?? ''}>Unduh berkas</button>}
                    {x.tautan && <> <a href={x.tautan} target="_blank" rel="noreferrer noopener">Tautan</a></>}
                    {!x.berkas_id && !x.tautan && <span className="catatan">{x.status === 'belum' ? '-' : 'ketikan'}</span>}
                  </td>
                  <td>
                    <div className="aksi" style={{ margin: 0, gap: 6 }}>
                      <button className="tombol" disabled={sibuk === x.id + 't'} onClick={() => unduhTemplat(x)}>{sibuk === x.id + 't' ? 'Menyusun...' : 'Templat .docx'}</button>
                      <button className="tombol" disabled={sibuk === x.id + 'k'} onClick={() => bukaKetik(x)}>{boleh ? 'Ketik' : 'Baca ketikan'}</button>
                      {boleh && <button className="tombol" disabled={!!sibuk} onClick={() => pilihUnggah(x)}>{sibuk === x.id + 'u' ? `${persen ?? 0}%` : x.berkas_id ? 'Ganti berkas' : 'Unggah'}</button>}
                      {hak.penuh && x.status === 'draf' && <button className="tombol" onClick={() => ubahStatus(x, 'final')}>Tetapkan final</button>}
                      {hak.penuh && x.status === 'final' && <button className="tombol" onClick={() => ubahStatus(x, 'draf')}>Kembalikan ke draf</button>}
                      {hak.penuh && x.status === 'final' && <button className="tombol" onClick={() => aturPublik(x, !x.tampil_publik)} title="Dokumen final yang diterbitkan tampil di halaman Mutu Sekolah pada situs publik">{x.tampil_publik ? 'Tarik dari publik' : 'Terbitkan ke publik'}</button>}
                      {hak.penuh && <button className="tombol" onClick={() => { setKetik(null); setForm(x) }}>Ubah</button>}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <Pager halaman={hal} total={tampil.length} ukuran={ukuran} ke={setHal} ubahUkuran={setUkuran} />
    </>
  )
}

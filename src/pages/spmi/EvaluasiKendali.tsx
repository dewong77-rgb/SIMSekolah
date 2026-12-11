// Paket E: tahap mengevaluasi (sebelum dan sesudah program) dan mengendalikan
// (keputusan korektif, preventif, atau pemeliharaan yang dibawa ke siklus berikut).
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'
import { KEPUTUSAN, KETERCAPAIAN, STATUS_PROGRAM, kosong, type Evaluasi, type Masalah, type Program, type Siklus } from '../../lib/spmi'

const label = (daftar: readonly (readonly string[])[], k: string | null) => (k ? daftar.find((d) => d[0] === k)?.[1] ?? k : '-')

export default function EvaluasiKendali({ izin, siklus }: { izin: string[]; siklus: Siklus }) {
  const bolehTulis = izin.includes('catat') || izin.includes('kelola')
  const [program, setProgram] = useState<Program[]>([])
  const [masalah, setMasalah] = useState<Masalah[]>([])
  const [evaluasi, setEvaluasi] = useState<Evaluasi[]>([])
  const [form, setForm] = useState<(Partial<Evaluasi> & { program: Program }) | null>(null)
  const [galat, setGalat] = useState('')
  const [info, setInfo] = useState('')
  const [sibuk, setSibuk] = useState(false)

  const baca = useCallback(async () => {
    const [p, m] = await Promise.all([
      supabase.from('spmi_program').select('id,siklus_id,masalah_id,nama,tujuan,kegiatan,pj_ptk_id,pj_nama,mulai,selesai,anggaran,sumber_dana,indikator_keberhasilan,progres,status').eq('siklus_id', siklus.id).neq('status', 'batal').order('dibuat_pada'),
      supabase.from('spmi_masalah').select('id,siklus_id,indikator_id,rapor_id,judul,kesenjangan,akar_masalah,prioritas').eq('siklus_id', siklus.id),
    ])
    if (p.error || m.error) return setGalat((p.error ?? m.error)!.message)
    const prog = (p.data ?? []) as Program[]
    setProgram(prog); setMasalah((m.data ?? []) as Masalah[])
    if (prog.length) {
      const e = await supabase.from('spmi_evaluasi').select('id,program_id,kondisi_awal,kondisi_akhir,ketercapaian,hambatan,pembelajaran,keputusan,tindak_lanjut,bawa_ke_siklus_berikut').in('program_id', prog.map((x) => x.id))
      if (e.error) return setGalat(e.error.message)
      setEvaluasi((e.data ?? []) as Evaluasi[])
    } else setEvaluasi([])
  }, [siklus.id])
  useEffect(() => { void baca() }, [baca])

  function buka(p: Program) {
    const ev = evaluasi.find((e) => e.program_id === p.id)
    const m = masalah.find((x) => x.id === p.masalah_id)
    setForm({ ...(ev ?? { kondisi_awal: m?.kesenjangan ?? null, bawa_ke_siklus_berikut: false }), program: p })
  }

  async function simpan(e: FormEvent) {
    e.preventDefault(); if (!form) return; setGalat(''); setInfo('')
    setSibuk(true)
    const r = await supabase.from('spmi_evaluasi').upsert({
      program_id: form.program.id, kondisi_awal: kosong(form.kondisi_awal), kondisi_akhir: kosong(form.kondisi_akhir),
      ketercapaian: form.ketercapaian || null, hambatan: kosong(form.hambatan), pembelajaran: kosong(form.pembelajaran),
      keputusan: form.keputusan || null, tindak_lanjut: kosong(form.tindak_lanjut), bawa_ke_siklus_berikut: form.bawa_ke_siklus_berikut ?? false,
    }, { onConflict: 'program_id' })
    setSibuk(false)
    if (r.error) return setGalat(r.error.message)
    setForm(null); setInfo('Evaluasi tersimpan.'); void baca()
  }

  const dibawa = evaluasi.filter((e) => e.bawa_ke_siklus_berikut)

  return (
    <>
      {galat && <p className="kartu galat" role="alert">{galat}</p>}
      {info && <p className="kartu" role="status">{info}</p>}
      <p className="catatan">Evaluasi untuk belajar, bukan mencari yang salah. Bandingkan kondisi sebelum dan sesudah program, lalu putuskan tindak lanjutnya.</p>

      {form && (
        <form className="form kartu jarak" onSubmit={simpan} style={{ display: 'grid', gap: 10, maxWidth: 760 }}>
          <h3 style={{ margin: 0 }}>{form.program.nama}</h3>
          {form.program.indikator_keberhasilan && <p className="catatan">Indikator keberhasilan: {form.program.indikator_keberhasilan}</p>}
          <fieldset style={{ display: 'grid', gap: 10, border: '1px solid var(--garis)', borderRadius: 8, padding: 12 }}>
            <legend>Mengevaluasi</legend>
            <div className="grid grid-2">
              <label>Kondisi sebelum<textarea rows={3} value={form.kondisi_awal ?? ''} onChange={(e) => setForm((x) => x && { ...x, kondisi_awal: e.target.value })} /></label>
              <label>Kondisi sesudah<textarea rows={3} value={form.kondisi_akhir ?? ''} onChange={(e) => setForm((x) => x && { ...x, kondisi_akhir: e.target.value })} /></label>
            </div>
            <label>Ketercapaian
              <select value={form.ketercapaian ?? ''} onChange={(e) => setForm((x) => x && { ...x, ketercapaian: e.target.value || null })}>
                <option value="">Belum dinilai</option>
                {KETERCAPAIAN.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label>Hambatan<textarea rows={2} value={form.hambatan ?? ''} onChange={(e) => setForm((x) => x && { ...x, hambatan: e.target.value })} /></label>
            <label>Pembelajaran<textarea rows={2} value={form.pembelajaran ?? ''} onChange={(e) => setForm((x) => x && { ...x, pembelajaran: e.target.value })} placeholder="Apa yang berhasil dan perlu dipertahankan, apa yang tidak?" /></label>
          </fieldset>
          <fieldset style={{ display: 'grid', gap: 10, border: '1px solid var(--garis)', borderRadius: 8, padding: 12 }}>
            <legend>Mengendalikan</legend>
            <div style={{ display: 'grid', gap: 6 }}>
              {KEPUTUSAN.map(([k, v, ket]) => (
                <label key={k} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                  <input type="radio" name="keputusan" checked={form.keputusan === k} onChange={() => setForm((x) => x && { ...x, keputusan: k })} />
                  <span><b>{v}</b>. <span className="catatan">{ket}</span></span>
                </label>
              ))}
            </div>
            <label>Tindak lanjut<textarea rows={3} value={form.tindak_lanjut ?? ''} onChange={(e) => setForm((x) => x && { ...x, tindak_lanjut: e.target.value })} placeholder="Langkah konkret, penanggung jawab, dan kapan." /></label>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={form.bawa_ke_siklus_berikut ?? false} onChange={(e) => setForm((x) => x && { ...x, bawa_ke_siklus_berikut: e.target.checked })} /> Bawa ke penetapan standar dan target siklus berikut</label>
          </fieldset>
          <div className="aksi" style={{ marginTop: 0 }}>
            <button className="tombol tombol-isi" disabled={sibuk}>Simpan</button>
            <button type="button" className="tombol" onClick={() => setForm(null)}>Batal</button>
          </div>
        </form>
      )}

      <div style={{ overflowX: 'auto', marginTop: 12 }}>
        <table className="tabel">
          <thead><tr><th>Program</th><th>Status</th><th>Progres</th><th>Ketercapaian</th><th>Keputusan</th><th /></tr></thead>
          <tbody>
            {program.length === 0 && <tr><td colSpan={6} className="catatan">Belum ada program pada siklus ini.</td></tr>}
            {program.map((p) => {
              const ev = evaluasi.find((e) => e.program_id === p.id)
              return (
                <tr key={p.id}>
                  <td>{p.nama}<br /><span className="catatan">{masalah.find((m) => m.id === p.masalah_id)?.judul ?? ''}</span></td>
                  <td>{label(STATUS_PROGRAM, p.status)}</td>
                  <td>{p.progres}%</td>
                  <td>{label(KETERCAPAIAN, ev?.ketercapaian ?? null)}</td>
                  <td>{label(KEPUTUSAN, ev?.keputusan ?? null)}</td>
                  <td>{bolehTulis && <button className="tombol" onClick={() => buka(p)}>{ev ? 'Ubah' : 'Evaluasi'}</button>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {dibawa.length > 0 && (
        <section className="kartu jarak">
          <h3 style={{ marginTop: 0 }}>Masukan untuk siklus berikut ({dibawa.length})</h3>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {dibawa.map((e) => <li key={e.id}><b>{program.find((p) => p.id === e.program_id)?.nama}</b> ({label(KEPUTUSAN, e.keputusan)}): {e.tindak_lanjut ?? '-'}</li>)}
          </ul>
        </section>
      )}
    </>
  )
}

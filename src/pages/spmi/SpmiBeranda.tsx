// SPMI menurut Permendikdasmen 21/2026: siklus enam tahap (menetapkan, memetakan, merencanakan,
// melaksanakan, mengevaluasi, mengendalikan), dijalankan paling sedikit sekali setahun.
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Halaman from '../../components/Halaman'
import { supabase } from '../../lib/supabase'
import { panggil } from '../../lib/rpc'
import { KOLOM_SIKLUS, namaTahap, type Otomatis, type Siklus } from '../../lib/spmi'
import GerbangSpmi from './GerbangSpmi'
import StandarDokumen from './StandarDokumen'
import SiklusTim from './SiklusTim'
import CapaianIndikator from './CapaianIndikator'
import RaporPendidikan from './RaporPendidikan'
import MasalahProgram from './MasalahProgram'
import EvaluasiKendali from './EvaluasiKendali'
import Dasbor from './Dasbor'
import DokumenMutu from './DokumenMutu'

const TAB = [
  ['dasbor', 'Dasbor', 'Ringkasan siklus'],
  ['siklus', 'Siklus dan tim', 'SK, fokus, SWOT'],
  ['standar', 'Standar', 'Menetapkan'],
  ['capaian', 'Capaian', 'Memetakan'],
  ['rapor', 'Rapor Pendidikan', 'Memetakan'],
  ['program', 'Masalah dan program', 'Merencanakan, melaksanakan'],
  ['evaluasi', 'Evaluasi', 'Mengevaluasi, mengendalikan'],
  ['dokumen', 'Dokumen mutu', 'Unggah, ketik, templat'],
] as const
export type KodeTab = (typeof TAB)[number][0]

function Isi({ izin }: { izin: string[] }) {
  const bolehKelola = izin.includes('kelola')
  const [tab, setTab] = useState<KodeTab>(() => {
    const t = new URLSearchParams(window.location.search).get('tab')
    return (TAB.find((x) => x[0] === t)?.[0] ?? 'dasbor') as KodeTab
  })
  const [siklus, setSiklus] = useState<Siklus[]>([])
  const [siklusId, setSiklusId] = useState<string>('')
  const [otomatis, setOtomatis] = useState<Otomatis[]>([])
  const [galat, setGalat] = useState('')

  const bacaSiklus = useCallback(async (pilih?: string) => {
    const r = await supabase.from('spmi_siklus').select(KOLOM_SIKLUS).order('tahun_ajaran', { ascending: false })
    if (r.error) return setGalat(r.error.message)
    const d = (r.data ?? []) as Siklus[]
    setSiklus(d)
    setSiklusId((lama) => pilih ?? (d.some((x) => x.id === lama) ? lama : d[0]?.id ?? ''))
  }, [])
  useEffect(() => { void bacaSiklus() }, [bacaSiklus])
  useEffect(() => { panggil<Otomatis[]>('spmi_hitung_otomatis').then((x) => setOtomatis(x ?? [])).catch(() => setOtomatis([])) }, [])

  function pindah(t: KodeTab) {
    setTab(t)
    const u = new URL(window.location.href); u.searchParams.set('tab', t); window.history.replaceState(null, '', u)
  }

  async function bukaSiklus(ta?: string) {
    setGalat('')
    try { const id = await panggil<string>('spmi_buka_siklus', ta ? { p_tahun_ajaran: ta } : {}); await bacaSiklus(id) }
    catch (e) { setGalat((e as Error).message) }
  }

  const aktif = siklus.find((s) => s.id === siklusId) ?? null
  const butuhSiklus = !['standar', 'dokumen', 'rapor'].includes(tab)

  return (
    <Halaman judul="Penjaminan mutu internal (SPMI)" lead="Siklus enam tahap sesuai Permendikdasmen 21/2026: menetapkan, memetakan, merencanakan, melaksanakan, mengevaluasi, mengendalikan.">
      {galat && <p className="kartu galat" role="alert">{galat}</p>}
      <div className="spmi-kepala">
        <label className="spmi-siklus">
          <span>Siklus</span>
          <select value={siklusId} onChange={(e) => setSiklusId(e.target.value)} disabled={siklus.length === 0}>
            {siklus.length === 0 && <option value="">Belum ada</option>}
            {siklus.map((s) => <option key={s.id} value={s.id}>{s.tahun_ajaran}{s.fokus ? ` · ${s.fokus}` : ''}</option>)}
          </select>
        </label>
        {aktif && <span className="spmi-tahap-aktif">Tahap aktif <b>{namaTahap(aktif.tahap)}</b></span>}
        {bolehKelola && siklus.length === 0 && <button className="tombol tombol-isi" onClick={() => bukaSiklus()}>Buka siklus tahun ajaran ini</button>}
      </div>
      <nav className="spmi-tab" role="tablist" aria-label="Bagian SPMI">
        {TAB.map(([k, v, ket]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => pindah(k)}>
            <b>{v}</b><small>{ket}</small>
          </button>
        ))}
      </nav>

      <div className="jarak">
        {butuhSiklus && !aktif ? (
          <div className="kartu">
            <h3>Belum ada siklus SPMI</h3>
            <p>{bolehKelola ? 'Buka siklus untuk tahun ajaran berjalan. Capaian, masalah, program, dan evaluasi dicatat per siklus.' : 'Ketua SPMI belum membuka siklus untuk tahun ajaran ini.'}</p>
            {bolehKelola && <button className="tombol tombol-isi" onClick={() => bukaSiklus()}>Buka siklus tahun ajaran ini</button>}
          </div>
        ) : (
          <>
            {tab === 'dasbor' && aktif && <Dasbor izin={izin} siklus={aktif} otomatis={otomatis} pindah={pindah} />}
            {tab === 'siklus' && aktif && <SiklusTim izin={izin} siklus={aktif} segarkan={() => bacaSiklus(aktif.id)} bukaSiklus={bukaSiklus} semua={siklus} />}
            {tab === 'standar' && <StandarDokumen izin={izin} bagian="standar" otomatis={otomatis} />}
            {tab === 'capaian' && aktif && <CapaianIndikator izin={izin} siklus={aktif} otomatis={otomatis} />}
            {tab === 'rapor' && <RaporPendidikan izin={izin} siklus={aktif} />}
            {tab === 'program' && aktif && <MasalahProgram izin={izin} siklus={aktif} />}
            {tab === 'evaluasi' && aktif && <EvaluasiKendali izin={izin} siklus={aktif} />}
            {tab === 'dokumen' && <DokumenMutu key={aktif?.id ?? 'induk'} izin={izin} siklus={aktif} />}
          </>
        )}
      </div>
      <p className="catatan jarak"><Link to="/portal">Kembali ke portal</Link></p>
    </Halaman>
  )
}

export default function SpmiBeranda() {
  return <GerbangSpmi judul="Penjaminan mutu internal (SPMI)">{(izin) => <Isi izin={izin} />}</GerbangSpmi>
}

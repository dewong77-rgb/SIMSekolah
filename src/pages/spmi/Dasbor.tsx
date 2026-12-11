// Paket F: dasbor Ketua SPMI. Tahap aktif, kesiapan per tahap, peringatan, dan laporan siklus yang bisa dicetak.
import { useEffect, useState } from 'react'
import { panggil, tgl } from '../../lib/rpc'
import { supabase } from '../../lib/supabase'
import { PERAN_TIM, STATUS_PROGRAM, TAHAP, hakSpmi, namaTahap, type Otomatis, type Ringkasan, type Siklus } from '../../lib/spmi'
import type { KodeTab } from './SpmiBeranda'
import VisualSpmi from './VisualSpmi'

const rupiah = (n: number) => n.toLocaleString('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 })

type TugasSaya = {
  peran: string | null
  standar: { id: string; kode: string; nama: string; indikator: number; kosong: number }[]
  program: { id: string; nama: string; status: string; progres: number; selesai: string | null }[]
}

export default function Dasbor({ izin, siklus, otomatis, pindah }: { izin: string[]; siklus: Siklus; otomatis: Otomatis[]; pindah: (t: KodeTab) => void }) {
  const hak = hakSpmi(izin)
  const [saya, setSaya] = useState<TugasSaya | null>(null)
  useEffect(() => {
    if (!hak.ptk) return
    void (async () => {
      const [t, s, p, i, c] = await Promise.all([
        supabase.from('spmi_tim').select('peran').eq('siklus_id', siklus.id).eq('ptk_id', hak.ptk!).limit(1),
        supabase.from('spmi_standar').select('id,kode,nama').eq('pj_ptk_id', hak.ptk!).eq('aktif', true).order('urutan'),
        supabase.from('spmi_program').select('id,nama,status,progres,selesai').eq('siklus_id', siklus.id).eq('pj_ptk_id', hak.ptk!).neq('status', 'batal'),
        supabase.from('spmi_indikator').select('id,standar_id').eq('aktif', true),
        supabase.from('spmi_capaian').select('indikator_id,nilai_awal,nilai_akhir,keterangan_awal').eq('siklus_id', siklus.id),
      ])
      const terisi = new Set((c.data ?? []).filter((x) => x.nilai_awal !== null || x.nilai_akhir !== null || x.keterangan_awal).map((x) => x.indikator_id))
      setSaya({
        peran: t.data?.[0]?.peran ?? null,
        standar: (s.data ?? []).map((x) => {
          const ind = (i.data ?? []).filter((k) => k.standar_id === x.id)
          return { ...x, indikator: ind.length, kosong: ind.filter((k) => !terisi.has(k.id)).length }
        }),
        program: (p.data ?? []) as TugasSaya['program'],
      })
    })()
  }, [hak.ptk, siklus.id])
  const [r, setR] = useState<Ringkasan | null>(null)
  const [galat, setGalat] = useState('')
  useEffect(() => {
    setR(null); setGalat('')
    panggil<Ringkasan>('spmi_ringkasan', { p_siklus: siklus.id }).then(setR).catch((e) => setGalat((e as Error).message))
  }, [siklus.id])

  if (galat) return <p className="kartu galat" role="alert">{galat}</p>
  if (!r) return <p className="catatan">Memuat ringkasan...</p>
  const n = (k: string) => Number(r[k] ?? 0)

  // Peringatan disusun per tahap supaya tidak tumpang tindih.
  const peringatan: { tahap: string; teks: string; tab: KodeTab }[] = []
  if (n('tim_pimpinan') === 0 || n('tim_pendidik') === 0 || n('tim_komite') === 0)
    peringatan.push({ tahap: 'Tim', teks: 'Susunan tim belum memuat pimpinan, pendidik, dan komite sekaligus.', tab: 'siklus' })
  if (n('target_angka') < n('indikator'))
    peringatan.push({ tahap: 'Menetapkan', teks: `${n('indikator') - n('target_angka')} dari ${n('indikator')} indikator belum punya target angka.`, tab: 'standar' })
  if (n('terisi') < n('indikator'))
    peringatan.push({ tahap: 'Memetakan', teks: `${n('indikator') - n('terisi')} indikator belum diisi capaiannya.`, tab: 'capaian' })
  if (n('masalah') === 0)
    peringatan.push({ tahap: 'Memetakan', teks: 'Belum ada masalah prioritas yang dipetakan.', tab: 'program' })
  if (n('masalah_tanpa_program') > 0)
    peringatan.push({ tahap: 'Merencanakan', teks: `${n('masalah_tanpa_program')} masalah belum punya program perbaikan.`, tab: 'program' })
  if (n('program_terlambat') > 0)
    peringatan.push({ tahap: 'Melaksanakan', teks: `${n('program_terlambat')} program melewati jadwal selesai.`, tab: 'program' })
  if (n('program') > 0 && n('program_dievaluasi') < n('program_selesai'))
    peringatan.push({ tahap: 'Mengevaluasi', teks: `${n('program_selesai') - n('program_dievaluasi')} program selesai belum dievaluasi.`, tab: 'evaluasi' })
  if (n('program_dievaluasi') > n('program_dikendalikan'))
    peringatan.push({ tahap: 'Mengendalikan', teks: `${n('program_dievaluasi') - n('program_dikendalikan')} evaluasi belum punya keputusan tindak lanjut.`, tab: 'evaluasi' })

  const kartu: [string, string, string, KodeTab][] = [
    ['Indikator tercapai', `${n('tercapai')} / ${n('tercapai') + n('belum_tercapai')}`, `${n('terisi')} dari ${n('indikator')} indikator terisi`, 'capaian'],
    ['Masalah prioritas', String(n('masalah')), `${n('masalah_tanpa_program')} belum punya program`, 'program'],
    ['Program', String(n('program')), `${n('program_berjalan')} berjalan, ${n('program_selesai')} selesai`, 'program'],
    ['Anggaran program', rupiah(n('anggaran')), `${n('bukti')} bukti pelaksanaan`, 'program'],
    ['Tim', String(n('tim')), `${n('tim_komite')} dari unsur komite`, 'siklus'],
    ['Rapor Pendidikan', r.rapor_tahun ? String(r.rapor_tahun) : '-', `${n('rapor_kurang')} indikator kategori kurang`, 'rapor'],
  ]
  const urut = TAHAP.findIndex((t) => t[0] === siklus.tahap)
  const merah = otomatis.filter((o) => o.nilai !== null && o.satuan === '%' && o.nilai < 50 && o.kode !== 'SKL.pelanggaran')

  return (
    <>
      <section className="kartu">
        <small>Siklus {siklus.tahun_ajaran}{siklus.fokus ? ` · Fokus: ${siklus.fokus}` : ''}</small>
        <h3 style={{ margin: '2px 0 10px' }}>Tahap aktif: {namaTahap(siklus.tahap)}</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 4 }} aria-label="Kemajuan tahap">
          {TAHAP.map(([k, v], i) => (
            <div key={k} title={v} style={{ height: 8, borderRadius: 4, background: siklus.tahap === 'selesai' || i < urut ? 'var(--warna-utama)' : i === urut ? 'var(--warna-aksen)' : 'var(--garis)' }} />
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 4 }} className="catatan">
          {TAHAP.map(([k, v]) => <span key={k} style={{ fontSize: '.75rem' }}>{v}</span>)}
        </div>
      </section>

      <VisualSpmi izin={izin} siklus={siklus} otomatis={otomatis} pindah={pindah} />

      {saya && (
        <section className="kartu jarak">
          <h3 style={{ marginTop: 0 }}>Tugas saya</h3>
          <p className="catatan">Peran dalam tim: {saya.peran ? PERAN_TIM.find((x) => x[0] === saya.peran)?.[1] : 'tidak tercantum di SK siklus ini'}. {hak.penuh ? 'Anda dapat mengisi seluruh bagian SPMI.' : 'Anda mengisi standar dan program yang menjadi tanggungan Anda.'}</p>
          {saya.standar.length === 0 && saya.program.length === 0 && <p className="catatan" style={{ marginTop: 6 }}>Belum ada standar atau program yang ditugaskan kepada Anda. Ketua SPMI menetapkannya di bagian Standar dan Masalah dan program.</p>}
          {saya.standar.length > 0 && (
            <>
              <h4>Standar yang saya pegang</h4>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {saya.standar.map((x) => <li key={x.id}><b>{x.kode}</b> {x.nama}: {x.kosong === 0 ? <span className="catatan sukses">semua capaian terisi</span> : <span className="catatan galat">{x.kosong} dari {x.indikator} indikator belum diisi</span>} <button className="tombol" style={{ padding: '2px 8px' }} onClick={() => pindah('capaian')}>Isi capaian</button></li>)}
              </ul>
            </>
          )}
          {saya.program.length > 0 && (
            <>
              <h4>Program yang saya pimpin</h4>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                {saya.program.map((x) => <li key={x.id}>{x.nama}: {STATUS_PROGRAM.find((k) => k[0] === x.status)?.[1]}, {x.progres}%, selesai {tgl(x.selesai)} <button className="tombol" style={{ padding: '2px 8px' }} onClick={() => pindah('program')}>Perbarui</button></li>)}
              </ul>
            </>
          )}
        </section>
      )}

      <div className="grid grid-3 jarak">
        {kartu.map(([j, v, ket, t]) => (
          <button key={j} className="kartu" style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit' }} onClick={() => pindah(t)}>
            <small>{j}</small>
            <h3 style={{ margin: '2px 0' }}>{v}</h3>
            <span className="catatan">{ket}</span>
          </button>
        ))}
      </div>

      <section className="kartu jarak">
        <h3 style={{ marginTop: 0 }}>Yang perlu ditangani</h3>
        {peringatan.length === 0 ? <p className="catatan sukses">Tidak ada yang tertunda.</p> : (
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {peringatan.map((p, i) => <li key={i}><b>{p.tahap}:</b> {p.teks} <button className="tombol" style={{ padding: '2px 8px' }} onClick={() => pindah(p.tab)}>Buka</button></li>)}
          </ul>
        )}
      </section>

      {merah.length > 0 && (
        <section className="kartu jarak">
          <h3 style={{ marginTop: 0 }}>Sinyal dari data SIMSekolah</h3>
          <p className="catatan">Ukuran otomatis di bawah 50%. Bisa menandakan masalah mutu, atau data yang belum diisi di modul terkait.</p>
          <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
            {merah.map((o) => <li key={o.kode}>{o.nama}: <b>{o.nilai}%</b> <span className="catatan">({o.dasar})</span></li>)}
          </ul>
        </section>
      )}

      <div className="aksi"><button className="tombol" onClick={() => window.print()}>Cetak ringkasan</button></div>
    </>
  )
}

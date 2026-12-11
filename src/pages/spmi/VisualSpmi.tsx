// Visualisasi dasbor SPMI: kemajuan program dan dokumen per tahap, kondisi mutu per standar,
// sebaran jadwal triwulan, beban per penanggung jawab, dan masalah prioritas.
// Grafik dibuat dengan HTML/CSS tanpa pustaka. Warna kemajuan memakai satu rona (terang = belum, gelap = selesai);
// setiap angka juga tertulis sebagai teks, jadi tidak bergantung pada warna.
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { panggil } from '../../lib/rpc'
import { TAHAP, TRIWULAN, hakSpmi, kategoriCapaian, persenCapaian, type Otomatis, type Siklus } from '../../lib/spmi'
import type { KodeTab } from './SpmiBeranda'
import RaporRingkas from './RaporRingkas'

type Prog = { id: string; nama: string; tahap: string; status: string; progres: number; tw_mulai: number | null; tw_selesai: number | null; pj_ptk_id: string | null; pj_nama: string | null; masalah_id: string | null }
type Dok = { id: string; tahap: string | null; status: string; pj_ptk_id: string | null; program_id: string | null }
type Ind = { id: string; standar_id: string; target_angka: number | null; arah: string; kode_otomatis: string | null }
type Cap = { indikator_id: string; nilai_awal: number | null; nilai_akhir: number | null }
type Std = { id: string; kode: string; nama: string; pj_ptk_id: string | null }
type Mas = { id: string; judul: string; prioritas: number }

// Rona tunggal biru sekolah, terang ke gelap. Tertunda memakai jingga peringatan dan selalu berlabel.
const W = { kosong: '#e2e8f0', muda: '#9fb5d3', sedang: '#4f74a8', tua: '#1a3e6f', tunda: '#c07a00' }
const STATUS_P: [string, string, string][] = [['rencana', 'Rencana', W.kosong], ['berjalan', 'Berjalan', W.sedang], ['selesai', 'Selesai', W.tua], ['tertunda', 'Tertunda', W.tunda]]
const STATUS_D: [string, string, string][] = [['belum', 'Belum ada', W.kosong], ['draf', 'Draf', W.muda], ['final', 'Final', W.tua]]
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)

function Legenda({ isi }: { isi: [string, string, string][] }) {
  return (
    <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: '.8rem', color: 'var(--teks-lembut)', margin: '4px 0 8px' }}>
      {isi.map(([k, v, w]) => <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><i style={{ width: 10, height: 10, borderRadius: 3, background: w, border: w === W.kosong ? '1px solid #cbd5e1' : undefined }} />{v}</span>)}
    </div>
  )
}

/** Batang bertumpuk 100% per baris, dengan ringkasan angka di kanan. */
function Tumpuk({ baris, jenis, kanan }: { baris: { label: string; n: Record<string, number> }[]; jenis: [string, string, string][]; kanan: (n: Record<string, number>, total: number) => string }) {
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {baris.map((b) => {
        const total = jenis.reduce((s, [k]) => s + (b.n[k] ?? 0), 0)
        return (
          <div key={b.label} style={{ display: 'grid', gridTemplateColumns: '110px 1fr 92px', gap: 8, alignItems: 'center', fontSize: '.85rem' }}>
            <span>{b.label}</span>
            <div style={{ display: 'flex', gap: 2, height: 14, background: total ? undefined : '#f1f5f9', borderRadius: 4, overflow: 'hidden' }}
              role="img" aria-label={`${b.label}: ${jenis.map(([k, v]) => `${v} ${b.n[k] ?? 0}`).join(', ')}`}>
              {jenis.map(([k, v, w]) => (b.n[k] ?? 0) > 0 && (
                <div key={k} title={`${b.label} · ${v}: ${b.n[k]} (${pct(b.n[k], total)}%)`}
                  style={{ flex: b.n[k], background: w, border: w === W.kosong ? '1px solid #cbd5e1' : undefined, borderRadius: 3 }} />
              ))}
            </div>
            <span className="catatan" style={{ textAlign: 'right' }}>{total ? kanan(b.n, total) : '-'}</span>
          </div>
        )
      })}
    </div>
  )
}

/** Petak angka utama dengan meteran tipis. */
function Petak({ judul, nilai, ket, persen, onClick }: { judul: string; nilai: string; ket: string; persen: number | null; onClick?: () => void }) {
  return (
    <button className="kartu" onClick={onClick} style={{ textAlign: 'left', cursor: onClick ? 'pointer' : 'default', font: 'inherit' }}>
      <small>{judul}</small>
      <div style={{ fontSize: '1.9rem', fontWeight: 700, lineHeight: 1.15, margin: '2px 0', color: 'var(--teks)' }}>{nilai}</div>
      {persen !== null && (
        <div style={{ height: 6, background: '#eef2f7', borderRadius: 3, overflow: 'hidden', margin: '6px 0' }} aria-hidden>
          <div style={{ width: `${Math.min(100, Math.max(0, persen))}%`, height: '100%', background: W.tua, borderRadius: 3 }} />
        </div>
      )}
      <span className="catatan">{ket}</span>
    </button>
  )
}

export default function VisualSpmi({ izin, siklus, otomatis, pindah }: { izin: string[]; siklus: Siklus; otomatis: Otomatis[]; pindah: (t: KodeTab) => void }) {
  const hak = hakSpmi(izin)
  const [data, setData] = useState<{ prog: Prog[]; dok: Dok[]; ind: Ind[]; cap: Cap[]; std: Std[]; mas: Mas[] } | null>(null)
  const [ptk, setPtk] = useState<Map<string, string>>(new Map())
  const [galat, setGalat] = useState('')
  const [lingkup, setLingkup] = useState<'semua' | 'saya'>('semua')

  useEffect(() => {
    setData(null); setGalat('')
    void (async () => {
      const [p, d, i, c, s, m] = await Promise.all([
        supabase.from('spmi_program').select('id,nama,tahap,status,progres,tw_mulai,tw_selesai,pj_ptk_id,pj_nama,masalah_id').eq('siklus_id', siklus.id).neq('status', 'batal'),
        supabase.from('spmi_dokumen').select('id,tahap,status,pj_ptk_id,program_id').eq('siklus_id', siklus.id).eq('diarsipkan', false),
        supabase.from('spmi_indikator').select('id,standar_id,target_angka,arah,kode_otomatis').eq('aktif', true),
        supabase.from('spmi_capaian').select('indikator_id,nilai_awal,nilai_akhir').eq('siklus_id', siklus.id),
        supabase.from('spmi_standar').select('id,kode,nama,pj_ptk_id').eq('aktif', true).order('urutan'),
        supabase.from('spmi_masalah').select('id,judul,prioritas').eq('siklus_id', siklus.id).order('prioritas'),
      ])
      const e = p.error ?? d.error ?? i.error ?? c.error ?? s.error ?? m.error
      if (e) return setGalat(e.message)
      setData({ prog: (p.data ?? []) as Prog[], dok: (d.data ?? []) as Dok[], ind: (i.data ?? []) as Ind[], cap: (c.data ?? []) as Cap[], std: (s.data ?? []) as Std[], mas: (m.data ?? []) as Mas[] })
    })()
    panggil<{ id: string; nama: string }[]>('ptk_pilihan').then((x) => setPtk(new Map((x ?? []).map((y) => [y.id, y.nama])))).catch(() => undefined)
  }, [siklus.id])

  const v = useMemo(() => {
    if (!data) return null
    const pjProg = new Map(data.prog.map((p) => [p.id, p.pj_ptk_id]))
    const pjDok = (d: Dok) => d.pj_ptk_id ?? (d.program_id ? pjProg.get(d.program_id) ?? null : null)
    const saya = lingkup === 'saya' && hak.ptk
    const prog = saya ? data.prog.filter((p) => p.pj_ptk_id === hak.ptk) : data.prog
    const dok = saya ? data.dok.filter((d) => pjDok(d) === hak.ptk) : data.dok
    const std = saya ? data.std.filter((s) => s.pj_ptk_id === hak.ptk) : data.std

    const hitung = <T,>(xs: T[], f: (x: T) => string) => xs.reduce<Record<string, number>>((a, x) => { const k = f(x); a[k] = (a[k] ?? 0) + 1; return a }, {})
    const perTahap = TAHAP.map(([k, nm]) => ({
      k, nm,
      prog: hitung(prog.filter((p) => p.tahap === k), (p) => p.status),
      dok: hitung(dok.filter((d) => d.tahap === k), (d) => d.status),
      progres: (() => { const xs = prog.filter((p) => p.tahap === k); return xs.length ? Math.round(xs.reduce((s, p) => s + p.progres, 0) / xs.length) : null })(),
    }))

    // Capaian per standar: rata-rata persen capaian indikator yang punya target dan nilai.
    // Bila capaian belum diisi, pakai hitungan otomatis SIMSekolah untuk indikator yang tertaut.
    const cap = new Map(data.cap.map((c) => [c.indikator_id, c.nilai_akhir ?? c.nilai_awal]))
    const oto = new Map(otomatis.map((o) => [o.kode, o.nilai]))
    let dariOtomatis = 0
    const nilaiInd = (i: Ind) => {
      const n = cap.get(i.id) ?? null
      if (n !== null) return n
      const o = i.kode_otomatis ? oto.get(i.kode_otomatis) ?? null : null
      if (o !== null && i.target_angka !== null) dariOtomatis++
      return o
    }
    const perStandar = std.map((s) => {
      const ind = data.ind.filter((i) => i.standar_id === s.id)
      const nilai = ind.map((i) => persenCapaian(nilaiInd(i), i.target_angka, i.arah)).filter((x): x is number => x !== null)
      const rata = nilai.length ? Math.round((nilai.reduce((a, b) => a + Math.min(b, 120), 0) / nilai.length) * 10) / 10 : null
      return { ...s, jumlah: ind.length, dinilai: nilai.length, tercapai: nilai.filter((x) => x >= 100).length, rata, pj: s.pj_ptk_id ? ptk.get(s.pj_ptk_id) ?? null : null }
    })
    const indTotal = perStandar.reduce((a, s) => a + s.jumlah, 0)
    const indDinilai = perStandar.reduce((a, s) => a + s.dinilai, 0)
    const indTercapai = perStandar.reduce((a, s) => a + s.tercapai, 0)

    // Jadwal: jumlah program aktif per tahap per triwulan.
    const jadwal = TAHAP.map(([k, nm]) => ({ nm, tw: [1, 2, 3, 4].map((t) => prog.filter((p) => p.tahap === k && p.tw_mulai && t >= p.tw_mulai && t <= (p.tw_selesai ?? p.tw_mulai)).length) }))
    const maksJadwal = Math.max(1, ...jadwal.flatMap((j) => j.tw))
    const mulai = siklus.mulai ? new Date(siklus.mulai).getTime() : null
    const akhir = siklus.selesai ? new Date(siklus.selesai).getTime() : null
    const twKini = mulai && akhir && akhir > mulai ? Math.min(4, Math.max(1, Math.floor(((Date.now() - mulai) / (akhir - mulai)) * 4) + 1)) : null
    const terlambat = twKini ? prog.filter((p) => p.tw_selesai && p.tw_selesai < twKini && p.status !== 'selesai').length : 0

    // Per penanggung jawab. PJ tanpa PTK dikelompokkan menurut teks PJ di program.
    const kelompok = new Map<string, { key: string; nama: string; dipetakan: boolean; prog: Prog[]; dok: Dok[] }>()
    for (const p of prog) {
      const key = p.pj_ptk_id ?? `teks:${p.pj_nama ?? 'Belum ditentukan'}`
      const g = kelompok.get(key) ?? { key, nama: p.pj_ptk_id ? ptk.get(p.pj_ptk_id) ?? 'PTK' : p.pj_nama ?? 'Belum ditentukan', dipetakan: !!p.pj_ptk_id, prog: [], dok: [] }
      g.prog.push(p); kelompok.set(key, g)
    }
    for (const d of dok) {
      const id = pjDok(d)
      const p = d.program_id ? data.prog.find((x) => x.id === d.program_id) : null
      const key = id ?? `teks:${p?.pj_nama ?? 'Belum ditentukan'}`
      const g = kelompok.get(key) ?? { key, nama: id ? ptk.get(id) ?? 'PTK' : p?.pj_nama ?? 'Belum ditentukan', dipetakan: !!id, prog: [], dok: [] }
      g.dok.push(d); kelompok.set(key, g)
    }
    const perPj = [...kelompok.values()].map((g) => ({
      ...g, progres: g.prog.length ? Math.round(g.prog.reduce((s, p) => s + p.progres, 0) / g.prog.length) : null,
      final: g.dok.filter((d) => d.status === 'final').length,
    })).sort((a, b) => (a.dipetakan === b.dipetakan ? b.prog.length + b.dok.length - (a.prog.length + a.dok.length) : a.dipetakan ? 1 : -1))

    const perMasalah = data.mas.map((m) => {
      const xs = prog.filter((p) => p.masalah_id === m.id)
      return { ...m, program: xs.length, progres: xs.length ? Math.round(xs.reduce((s, p) => s + p.progres, 0) / xs.length) : null }
    }).filter((m) => !saya || m.program > 0)

    const rataProgres = prog.length ? Math.round(prog.reduce((s, p) => s + p.progres, 0) / prog.length) : 0
    return {
      prog, dok, perTahap, perStandar, dariOtomatis, jadwal, maksJadwal, twKini, terlambat, perPj, perMasalah, rataProgres, indTotal, indDinilai, indTercapai,
      selesai: prog.filter((p) => p.status === 'selesai').length, final: dok.filter((d) => d.status === 'final').length, draf: dok.filter((d) => d.status === 'draf').length,
    }
  }, [data, lingkup, hak.ptk, ptk, otomatis, siklus.mulai, siklus.selesai])

  if (galat) return <p className="kartu galat" role="alert">{galat}</p>
  if (!v) return <p className="catatan jarak">Memuat grafik...</p>

  const punyaTanggungan = !!hak.ptk && !!data && (data.prog.some((p) => p.pj_ptk_id === hak.ptk) || data.std.some((s) => s.pj_ptk_id === hak.ptk) || data.dok.some((d) => d.pj_ptk_id === hak.ptk))

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 16 }}>
      <section className="kartu spmi-alur">
        <div className="spmi-alur-kepala">
          <div>
            <small>Siklus {siklus.tahun_ajaran}{siklus.fokus ? ` · ${siklus.fokus}` : ''}</small>
            <h3>Alur siklus {lingkup === 'saya' ? '(tanggungan saya)' : 'sekolah'}</h3>
          </div>
          {punyaTanggungan && (
            <div className="spmi-saklar" role="group" aria-label="Lingkup grafik">
              <button aria-pressed={lingkup === 'semua'} onClick={() => setLingkup('semua')}>Seluruh SPMI</button>
              <button aria-pressed={lingkup === 'saya'} onClick={() => setLingkup('saya')}>Tanggungan saya</button>
            </div>
          )}
        </div>
        <ol className="spmi-langkah">
          {v.perTahap.map((t, i) => {
            const urut = TAHAP.findIndex((x) => x[0] === siklus.tahap)
            const keadaan = siklus.tahap === 'selesai' || i < urut ? 'lewat' : i === urut ? 'aktif' : 'nanti'
            const pTot = Object.values(t.prog).reduce((a, b) => a + b, 0)
            const dTot = Object.values(t.dok).reduce((a, b) => a + b, 0)
            return (
              <li key={t.k} className={`spmi-langkah-${keadaan}`} aria-current={keadaan === 'aktif' ? 'step' : undefined}>
                <span className="spmi-bulat">{keadaan === 'lewat' ? '✓' : i + 1}</span>
                <b>{t.nm}</b>
                {keadaan === 'aktif' && <em>Sedang berjalan</em>}
                <span className="catatan">Program {t.prog.selesai ?? 0}/{pTot} selesai</span>
                <span className="catatan">Dokumen {t.dok.final ?? 0}/{dTot} final</span>
                <span className="spmi-meter" aria-hidden><i style={{ width: `${t.progres ?? 0}%` }} /></span>
              </li>
            )
          })}
        </ol>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        <Petak judul="Rata-rata kemajuan program" nilai={`${v.rataProgres}%`} persen={v.rataProgres} ket={`${v.prog.length} program${v.terlambat ? ` · ${v.terlambat} lewat triwulan` : ''}`} onClick={() => pindah('program')} />
        <Petak judul="Program selesai" nilai={`${v.selesai} / ${v.prog.length}`} persen={pct(v.selesai, v.prog.length)} ket={`${pct(v.selesai, v.prog.length)}% dari seluruh program`} onClick={() => pindah('program')} />
        <Petak judul="Dokumen final" nilai={`${v.final} / ${v.dok.length}`} persen={pct(v.final, v.dok.length)} ket={`${v.draf} draf · ${v.dok.length - v.final - v.draf} belum ada isi`} onClick={() => pindah('dokumen')} />
        <Petak judul="Indikator tercapai" nilai={`${v.indTercapai} / ${v.indDinilai}`} persen={v.indDinilai ? pct(v.indTercapai, v.indDinilai) : null} ket={`${v.indDinilai} dari ${v.indTotal} indikator sudah bernilai`} onClick={() => pindah('capaian')} />
      </div>

      <div className="grid grid-2" style={{ gap: 16 }}>
        <section className="kartu">
          <h4 style={{ margin: 0 }}>Program per tahap</h4>
          <Legenda isi={STATUS_P} />
          <Tumpuk baris={v.perTahap.map((t) => ({ label: t.nm, n: t.prog }))} jenis={STATUS_P} kanan={(n, tot) => `${n.selesai ?? 0}/${tot} selesai`} />
        </section>
        <section className="kartu">
          <h4 style={{ margin: 0 }}>Dokumen per tahap</h4>
          <Legenda isi={STATUS_D} />
          <Tumpuk baris={v.perTahap.map((t) => ({ label: t.nm, n: t.dok }))} jenis={STATUS_D} kanan={(n, tot) => `${n.final ?? 0}/${tot} final`} />
        </section>
      </div>

      <section className="kartu">
        <h4 style={{ margin: 0 }}>Kondisi mutu per standar</h4>
        <p className="catatan" style={{ margin: '4px 0 10px' }}>Rata-rata capaian indikator terhadap target. Garis tegak = target 100%. Kategori: ≥90 sangat baik, 80–89 baik, 70–79 cukup, &lt;70 perlu perbaikan.{v.dariOtomatis > 0 && ` ${v.dariOtomatis} indikator memakai hitungan otomatis SIMSekolah karena capaiannya belum diisi.`}</p>
        {v.perStandar.length === 0 ? <p className="catatan">Belum ada standar{lingkup === 'saya' ? ' yang menjadi tanggungan Anda' : ''}.</p> : (
          <div style={{ display: 'grid', gap: 8 }}>
            {v.perStandar.map((s) => {
              const k = kategoriCapaian(s.rata)
              return (
                <div key={s.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(80px, 220px) minmax(60px, 1fr) minmax(0, 210px)', gap: 8, alignItems: 'center', fontSize: '.85rem' }}>
                  <span title={s.pj ? `PJ: ${s.pj}` : 'PJ belum ditentukan'}><b>{s.kode}</b> {s.nama.replace(/^Standar\s+/i, '')}</span>
                  <div style={{ position: 'relative', height: 14, background: '#f1f5f9', borderRadius: 4 }} role="img" aria-label={`${s.kode}: ${s.rata ?? 'belum dinilai'}`}>
                    {s.rata !== null && <div title={`${s.kode}: ${s.rata}% dari target · ${s.tercapai}/${s.dinilai} indikator tercapai`} style={{ width: `${Math.min(100, (s.rata / 120) * 100)}%`, height: '100%', background: s.rata >= 90 ? W.tua : s.rata >= 70 ? W.sedang : W.tunda, borderRadius: 4 }} />}
                    <div style={{ position: 'absolute', left: `${(100 / 120) * 100}%`, top: -3, bottom: -3, width: 2, background: 'var(--teks)' }} aria-hidden />
                  </div>
                  <span className="catatan">{s.rata === null ? `belum dinilai (${s.jumlah} indikator)` : `${s.rata}% · ${k?.nama} · ${s.dinilai}/${s.jumlah}`}</span>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <RaporRingkas buka={() => pindah('rapor')} />

      <div className="grid grid-2" style={{ gap: 16 }}>
        <section className="kartu">
          <h4 style={{ margin: 0 }}>Jadwal program per triwulan</h4>
          <p className="catatan" style={{ margin: '4px 0 10px' }}>Jumlah program yang berjalan di tiap triwulan. Makin gelap makin padat.{v.twKini ? ` Sekarang: TW ${TRIWULAN[v.twKini - 1]}.` : ''}</p>
          <table className="tabel" style={{ fontSize: '.85rem' }}>
            <thead><tr><th>Tahap</th>{TRIWULAN.map((t, i) => <th key={t} style={{ textAlign: 'center', ...(v.twKini === i + 1 ? { outline: `2px solid ${W.tua}` } : {}) }}>TW {t}</th>)}</tr></thead>
            <tbody>
              {v.jadwal.map((j) => (
                <tr key={j.nm}>
                  <td>{j.nm}</td>
                  {j.tw.map((n, i) => {
                    const r = n / v.maksJadwal
                    const bg = n === 0 ? 'transparent' : r > 0.66 ? W.tua : r > 0.33 ? W.sedang : W.muda
                    return <td key={i} title={`${j.nm}, TW ${TRIWULAN[i]}: ${n} program`} style={{ textAlign: 'center', background: bg, color: r > 0.33 ? '#fff' : 'var(--teks)', fontWeight: 600 }}>{n || ''}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="kartu">
          <h4 style={{ margin: 0 }}>Masalah prioritas dan kemajuan programnya</h4>
          <p className="catatan" style={{ margin: '4px 0 10px' }}>Rata-rata kemajuan program yang menangani tiap masalah.</p>
          {v.perMasalah.length === 0 ? <p className="catatan">Belum ada masalah yang dipetakan.</p> : (
            <div style={{ display: 'grid', gap: 7 }}>
              {v.perMasalah.slice(0, 12).map((m) => (
                <div key={m.id} style={{ display: 'grid', gridTemplateColumns: '1fr 80px 96px', gap: 8, alignItems: 'center', fontSize: '.82rem' }}>
                  <span title={m.judul} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.prioritas}. {m.judul}</span>
                  <div style={{ height: 8, background: '#eef2f7', borderRadius: 3 }} aria-hidden>
                    <div style={{ width: `${m.progres ?? 0}%`, height: '100%', background: W.tua, borderRadius: 3 }} />
                  </div>
                  <span className="catatan" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{m.program ? `${m.progres}% · ${m.program} program` : <span style={{ color: '#b42318' }}>tanpa program</span>}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {lingkup === 'semua' && (
        <section className="kartu">
          <h4 style={{ margin: 0 }}>Per penanggung jawab</h4>
          <p className="catatan" style={{ margin: '4px 0 10px' }}>Kemajuan program dan kelengkapan dokumen tiap PJ. Baris bertanda <b>belum dipetakan</b> masih berupa jabatan (misalnya Kaprog), belum ke nama PTK, sehingga belum ada yang bisa mengisinya selain ketua dan koordinator.</p>
          <div style={{ overflowX: 'auto' }}>
            <table className="tabel" style={{ fontSize: '.85rem' }}>
              <thead><tr><th>Penanggung jawab</th><th>Program</th><th style={{ minWidth: 160 }}>Rata-rata kemajuan</th><th style={{ minWidth: 160 }}>Dokumen final</th></tr></thead>
              <tbody>
                {v.perPj.map((g) => (
                  <tr key={g.key}>
                    <td>{g.nama}{!g.dipetakan && <> <small style={{ color: '#b42318', fontWeight: 600 }}>belum dipetakan</small></>}</td>
                    <td>{g.prog.length}</td>
                    <td>
                      {g.progres === null ? '-' : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <div style={{ flex: 1, height: 8, background: '#eef2f7', borderRadius: 3 }}><div style={{ width: `${g.progres}%`, height: '100%', background: W.tua, borderRadius: 3 }} /></div>
                          <span style={{ width: 36, textAlign: 'right' }}>{g.progres}%</span>
                        </div>
                      )}
                    </td>
                    <td>
                      {g.dok.length === 0 ? '-' : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <div style={{ flex: 1, height: 8, background: '#eef2f7', borderRadius: 3 }}><div style={{ width: `${pct(g.final, g.dok.length)}%`, height: '100%', background: W.tua, borderRadius: 3 }} /></div>
                          <span style={{ width: 36, textAlign: 'right' }}>{g.final}/{g.dok.length}</span>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}

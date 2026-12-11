// Kartu dasbor: kondisi sekolah menurut Rapor Pendidikan tahun terbaru, dikaitkan ke standar SPMI.
import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { standarRapor } from '../../lib/spmi'
import { Kat } from './RaporPendidikan'

type R = { id: string; tahun: number; kode: string; nama: string; nilai: number | null; kategori: string | null; perubahan: number | null; level: number | null; satuan: string | null }

export default function RaporRingkas({ buka }: { buka: () => void }) {
  const [xs, setXs] = useState<R[] | null>(null)
  useEffect(() => {
    void (async () => {
      const t = await supabase.from('spmi_rapor').select('tahun').order('tahun', { ascending: false }).limit(1)
      const th = (t.data?.[0] as { tahun: number } | undefined)?.tahun
      if (!th) return setXs([])
      const r = await supabase.from('spmi_rapor').select('id,tahun,kode,nama,nilai,kategori,perubahan,level,satuan').eq('tahun', th).order('urutan', { nullsFirst: false })
      setXs((r.data ?? []) as R[])
    })()
  }, [])
  if (xs === null) return null
  if (xs.length === 0) {
    return (
      <section className="kartu">
        <h4 style={{ margin: 0 }}>Kondisi sekolah menurut Rapor Pendidikan</h4>
        <p className="catatan">Belum ada data Rapor Pendidikan. <button className="tautan-polos" onClick={buka}>Unggah berkas PBD di tab Rapor Pendidikan</button>.</p>
      </section>
    )
  }
  const tahun = xs[0].tahun
  const utama = xs.filter((x) => (x.level ?? 1) === 1)
  const n = (k: string) => utama.filter((x) => x.kategori === k).length
  const kurang = xs.filter((x) => x.kategori === 'kurang')
  const perStd = new Map<string, number>()
  for (const x of xs.filter((y) => y.kategori === 'kurang' || y.kategori === 'sedang')) {
    const s = standarRapor(x.kode) ?? 'Lain'; perStd.set(s, (perStd.get(s) ?? 0) + 1)
  }
  const total = utama.length || 1
  const tanpa = utama.filter((x) => !x.kategori).length
  const seg: [string, number, string][] = [['Baik', n('baik'), '#1a3e6f'], ['Sedang', n('sedang'), '#9fb5d3'], ['Kurang', n('kurang'), '#c07a00'], ['Tidak tersedia', tanpa, '#e2e8f0']]
  const angka = (v: number | null, s: string | null) => (v === null ? '-' : `${v.toLocaleString('id-ID', { maximumFractionDigits: 2 })}${s === '%' ? '%' : ''}`)
  return (
    <section className="kartu">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
        <h4 style={{ margin: 0 }}>Kondisi sekolah menurut Rapor Pendidikan {tahun}</h4>
        <button className="tombol" onClick={buka}>Lihat tren dan rekomendasi</button>
      </div>
      <p className="catatan" style={{ margin: '4px 0 8px' }}>{utama.length} indikator utama: {n('baik')} baik, {n('sedang')} sedang, {n('kurang')} kurang{tanpa ? `, ${tanpa} tidak tersedia` : ''}.</p>
      <div style={{ display: 'flex', height: 14, gap: 2 }} role="img" aria-label={seg.map(([l, v]) => `${l} ${v}`).join(', ')}>
        {seg.filter(([, v]) => v > 0).map(([l, v, c], i, a) => (
          <div key={l} title={`${l}: ${v}`} style={{ width: `${(v / total) * 100}%`, background: c, borderRadius: i === 0 ? '4px 0 0 4px' : i === a.length - 1 ? '0 4px 4px 0' : 0 }} />
        ))}
      </div>
      <div className="catatan" style={{ display: 'flex', gap: 12, marginTop: 4, fontSize: '.78rem' }}>
        {seg.filter(([, v]) => v > 0).map(([l, , c]) => <span key={l}><span style={{ display: 'inline-block', width: 10, height: 10, background: c, borderRadius: 2, marginRight: 4 }} />{l}</span>)}
      </div>
      <div className="grid grid-2" style={{ gap: 12, marginTop: 10 }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: '.85rem', marginBottom: 4 }}>Indikator kurang ({kurang.length})</div>
          {kurang.length === 0 ? <p className="catatan">Tidak ada.</p> : (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: '.85rem', display: 'grid', gap: 3 }}>
              {kurang.map((x) => <li key={x.id}><b>{x.kode}</b> {x.nama} · {angka(x.nilai, x.satuan)} <Kat k={x.kategori} /></li>)}
            </ul>
          )}
        </div>
        <div>
          <div style={{ fontWeight: 600, fontSize: '.85rem', marginBottom: 4 }}>Indikator kurang dan sedang per standar SPMI</div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: '.85rem', display: 'grid', gap: 3 }}>
            {[...perStd.entries()].sort((a, b) => b[1] - a[1]).map(([s, v]) => <li key={s}><b>{s}</b>: {v} indikator</li>)}
          </ul>
        </div>
      </div>
    </section>
  )
}

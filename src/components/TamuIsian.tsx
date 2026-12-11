import { useEffect, useId, useState } from 'react'
import { kecilkanFotoTamu, type PtkTujuan } from '../lib/tamu'

/** Kolom "bertemu dengan": ketik bebas atau pilih nama guru dan staf dari saran. */
export function KolomBertemu({ nilai, ubah, daftar, label }: { nilai: string; ubah: (v: string) => void; daftar: PtkTujuan[]; label: string }) {
  const id = useId()
  return (
    <label>{label}
      <input list={id} value={nilai} onChange={(e) => ubah(e.target.value)} maxLength={150} autoComplete="off"
        placeholder={daftar.length ? 'Ketik nama guru atau staf, lalu pilih dari saran' : 'Contoh: Kepala Sekolah, Tata Usaha, Bu Sari'} />
      <datalist id={id}>{daftar.map((p) => <option key={p.id} value={p.nama}>{p.ket}</option>)}</datalist>
    </label>
  )
}

/** Foto tamu dari kamera. Di HP membuka kamera depan; di komputer membuka pemilih berkas. Foto dikecilkan sebelum disimpan. */
export function AmbilFoto({ foto, ubah }: { foto: Blob | null; ubah: (b: Blob | null) => void }) {
  const [pratinjau, setPratinjau] = useState('')
  const [galat, setGalat] = useState('')
  const [sibuk, setSibuk] = useState(false)
  useEffect(() => {
    if (!foto) { setPratinjau(''); return }
    const u = URL.createObjectURL(foto)
    setPratinjau(u)
    return () => URL.revokeObjectURL(u)
  }, [foto])

  async function pilih(f: File | undefined) {
    if (!f) return
    setGalat(''); setSibuk(true)
    try { ubah(await kecilkanFotoTamu(f)) } catch (e) { setGalat((e as Error).message) }
    setSibuk(false)
  }

  return (
    <div className="foto-tamu">
      {pratinjau ? (
        <div className="aksi" style={{ alignItems: 'center' }}>
          <img src={pratinjau} alt="Foto tamu" width={96} height={96} style={{ objectFit: 'cover', borderRadius: 8 }} />
          <button type="button" className="tombol" onClick={() => ubah(null)}>Hapus foto</button>
        </div>
      ) : (
        <label className="tombol" style={{ display: 'inline-block', cursor: 'pointer' }}>
          {sibuk ? 'Memproses...' : 'Ambil foto'}
          <input type="file" accept="image/*" capture="user" style={{ display: 'none' }} onChange={(e) => { void pilih(e.target.files?.[0]); e.target.value = '' }} />
        </label>
      )}
      {galat && <p className="catatan galat" role="alert">{galat}</p>}
    </div>
  )
}

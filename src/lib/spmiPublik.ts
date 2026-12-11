// Ringkasan SPMI untuk situs publik (RPC spmi_publik, lewat penyangga CDN). Hanya data yang layak konsumsi publik.
import { useEffect, useState } from 'react'
import { rpcPublik } from './publik'

export type SpmiPublik = {
  siklus: { tahun_ajaran: string; tahap: string; mulai: string | null; selesai: string | null; fokus: string | null; tujuan: string | null; sk_nomor: string | null }
  standar: { kode: string; nama: string; uraian: string | null; target: number }[]
  program: { nama: string; tahap: string; tw_mulai: number | null; tw_selesai: number | null; status: string; target_output: string | null; pj: string | null }[]
  kemajuan: { program: number; program_berjalan: number; program_selesai: number; dokumen: number; dokumen_final: number }
  rapor: { tahun: number; dimensi: string; baik: number; sedang: number; kurang: number }[]
  tim: { pimpinan: { nama: string; peran: string; jabatan: string | null }[]; unsur: Record<string, number>; jumlah: number }
  dokumen: { judul: string; jenis: string; nomor: string | null; tahun: number | null; tautan: string | null }[]
}

export function useSpmiPublik() {
  const [data, setData] = useState<SpmiPublik | null | undefined>(undefined)
  const [galat, setGalat] = useState(false)
  useEffect(() => {
    let batal = false
    rpcPublik<SpmiPublik | null>('spmi_publik').then(({ data: d, error }) => {
      if (batal) return
      if (error) setGalat(true)
      else setData(d ?? null)
    }).catch(() => { if (!batal) setGalat(true) })
    return () => { batal = true }
  }, [])
  return { data, galat }
}

import { useEffect, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import Halaman from '../components/Halaman'
import { panggil } from '../lib/rpc'
import { AmbilFoto, KolomBertemu } from '../components/TamuIsian'
import { kabariTujuan } from '../lib/push'
import {
  bacaKunjunganSaya, cocokPtk, jam, kategoriTamu, simpanKunjunganSaya, tanggalJakarta, tujuanTamu, unggahFotoTamu,
  type HasilSimpan, type KunjunganSaya, type PtkTujuan,
} from '../lib/tamu'

/** Isian mandiri tamu, tanpa login. Hanya berlaku bila tautan memuat kode gerbang (dari QR di pos jaga). */
export default function BukuTamu() {
  const [q] = useSearchParams()
  const kode = q.get('k') ?? ''
  const [valid, setValid] = useState<boolean | null>(null)
  const [galat, setGalat] = useState('')
  const [sibuk, setSibuk] = useState(false)
  const [selesai, setSelesai] = useState<{ nama: string; catatan: string } | null>(null)
  const [ptk, setPtk] = useState<PtkTujuan[]>([])
  const [foto, setFoto] = useState<Blob | null>(null)
  const [saya, setSaya] = useState<KunjunganSaya[]>(bacaKunjunganSaya)
  const [pulang, setPulang] = useState('')
  const [v, setV] = useState({
    nama: '', asal: '', kategori: 'orang_tua', tujuan: 'bertemu_guru', bertemu: '', keperluan: '', jumlah: 1, telepon: '', jebakan: '',
  })

  useEffect(() => {
    if (!kode) { setValid(false); return }
    panggil<boolean>('tamu_kode_valid', { p_kode: kode }).then(setValid).catch(() => setValid(false))
  }, [kode])
  useEffect(() => {
    if (valid) panggil<PtkTujuan[]>('tamu_tujuan_publik', { p_kode: kode }).then(setPtk).catch(() => setPtk([]))
  }, [valid, kode])

  async function catatPulang(k: KunjunganSaya) {
    setGalat('')
    try {
      const r = await panggil<{ jam_pulang: string }>('tamu_pulang_mandiri', { p_id: k.id, p_token: k.token })
      const sisa = saya.filter((x) => x.id !== k.id)
      setSaya(sisa); simpanKunjunganSaya(sisa)
      setPulang(`${k.nama} tercatat pulang pukul ${jam(r.jam_pulang)}. Terima kasih atas kunjungannya.`)
    } catch (er) { setGalat((er as Error).message) }
  }

  async function kirim(e: FormEvent) {
    e.preventDefault()
    if (!foto) { setGalat('Ambil foto wajah dulu sebelum mengirim.'); return }
    setSibuk(true); setGalat('')
    try {
      const dipilih = cocokPtk(v.bertemu, ptk)
      const r = await panggil<HasilSimpan>('tamu_isi_mandiri', {
        p_kode: kode, p_nama: v.nama, p_asal: v.asal, p_kategori: v.kategori, p_tujuan: v.tujuan,
        p_keperluan: v.keperluan || null, p_bertemu: v.bertemu || null, p_jumlah: v.jumlah, p_telepon: v.telepon || null, p_jebakan: v.jebakan,
        p_bertemu_ptk: dipilih?.id ?? null,
      })
      let catatan = ''
      if (foto && r.npsn && r.id) {
        try { await unggahFotoTamu(r.npsn, r.id, foto) } catch {
          try { await unggahFotoTamu(r.npsn, r.id, foto) } catch { catatan = 'Foto gagal tersimpan, tetapi data kunjungan sudah tercatat. Mohon lapor ke petugas. ' }
        }
      }
      if (r.id && r.token) {
        const baru = [...saya, { id: r.id, token: r.token, nama: r.nama, tanggal: tanggalJakarta(), jam: new Date().toISOString() }]
        setSaya(baru); simpanKunjunganSaya(baru)
      }
      if (dipilih && r.id) { kabariTujuan(r.id); catatan += `${dipilih.nama} sudah diberi tahu. ` }
      setFoto(null)
      setSelesai({ nama: r.nama, catatan })
    } catch (er) { setGalat((er as Error).message) }
    setSibuk(false)
  }

  if (valid === null) return <Halaman judul="Buku tamu"><p className="catatan">Memuat...</p></Halaman>

  if (!valid) {
    return (
      <Halaman judul="Buku tamu" lead="Pencatatan pengunjung sekolah.">
        <div className="kartu">
          <p>Setiap tamu sekolah dicatat di buku tamu digital. Pengisiannya dilakukan di lokasi, bukan dari rumah.</p>
          <ol>
            <li>Datang ke pos jaga atau meja piket.</li>
            <li>Pindai kode QR buku tamu dengan kamera HP.</li>
            <li>Isi nama, asal, keperluan, dan orang yang ingin ditemui, lalu ambil foto wajah.</li>
            <li>Saat pulang, pindai QR yang sama dan tekan <strong>Catat pulang</strong>.</li>
          </ol>
          <p>Tidak membawa HP? Satpam atau guru piket akan mengisikan data Anda.</p>
          <p className="catatan jarak"><Link to="/">Kembali ke beranda</Link></p>
        </div>
      </Halaman>
    )
  }

  if (selesai) {
    return (
      <Halaman judul="Terima kasih" lead={`Kunjungan ${selesai.nama} sudah tercatat.`}>
        <div className="kartu">
          {selesai.catatan && <p>{selesai.catatan}</p>}
          <p>Silakan menuju petugas atau ruang yang dituju. Saat pulang, pindai lagi kode QR yang sama lalu tekan <strong>Catat pulang</strong>.</p>
          <div className="aksi">
            <button className="tombol tombol-isi" onClick={() => { setSelesai(null); setV({ ...v, nama: '', asal: '', bertemu: '', keperluan: '', jumlah: 1, telepon: '' }) }}>Isi untuk tamu lain</button>
          </div>
        </div>
      </Halaman>
    )
  }

  return (
    <Halaman judul="Buku tamu" lead="Isi data singkat sebelum masuk. Petugas dapat membantu bila diperlukan.">
      {pulang && <div className="kartu jarak" role="status"><p>{pulang}</p></div>}
      {saya.length > 0 && (
        <div className="kartu jarak">
          <h3>Sudah selesai berkunjung?</h3>
          {saya.map((k) => (
            <div key={k.id} className="aksi" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
              <span><strong>{k.nama}</strong>, datang pukul {jam(k.jam)}</span>
              <button type="button" className="tombol tombol-isi" onClick={() => void catatPulang(k)}>Catat pulang</button>
            </div>
          ))}
          <p className="catatan">Formulir di bawah hanya untuk tamu yang baru datang.</p>
        </div>
      )}
      <form className="kartu form" onSubmit={kirim}>
        <label>Nama lengkap<input required value={v.nama} onChange={(e) => setV({ ...v, nama: e.target.value })} maxLength={120} autoComplete="name" /></label>
        <label>Asal instansi, perusahaan, atau alamat<input required value={v.asal} onChange={(e) => setV({ ...v, asal: e.target.value })} maxLength={200} placeholder="Contoh: Dinas Pendidikan Kab. Bogor, atau Desa Gunung Sindur" /></label>
        <div className="grid grid-2">
          <label>Anda datang sebagai
            <select value={v.kategori} onChange={(e) => setV({ ...v, kategori: e.target.value })}>
              {Object.entries(kategoriTamu).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
          </label>
          <label>Tujuan
            <select value={v.tujuan} onChange={(e) => setV({ ...v, tujuan: e.target.value })}>
              {Object.entries(tujuanTamu).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select>
          </label>
        </div>
        <KolomBertemu label="Ingin bertemu siapa atau bagian apa" nilai={v.bertemu} ubah={(x) => setV({ ...v, bertemu: x })} daftar={ptk} />
        <label>Keperluan singkat (opsional)<textarea value={v.keperluan} onChange={(e) => setV({ ...v, keperluan: e.target.value })} maxLength={500} rows={2} /></label>
        <div className="grid grid-2">
          <label>Jumlah orang<input type="number" min={1} max={200} value={v.jumlah} onChange={(e) => setV({ ...v, jumlah: Math.max(1, Number(e.target.value) || 1) })} /></label>
          <label>Nomor HP (opsional)<input type="tel" inputMode="tel" value={v.telepon} onChange={(e) => setV({ ...v, telepon: e.target.value })} maxLength={20} autoComplete="tel" /></label>
        </div>
        <div>
          <span style={{ display: 'block', marginBottom: 6 }}>Foto wajah (wajib)</span>
          <AmbilFoto foto={foto} ubah={setFoto} />
        </div>
        {/* Kolom jebakan: manusia tidak melihatnya, skrip pengisi otomatis biasanya mengisinya. */}
        <div style={{ position: 'absolute', left: '-9999px' }} aria-hidden="true">
          <label>Jangan diisi<input tabIndex={-1} autoComplete="off" value={v.jebakan} onChange={(e) => setV({ ...v, jebakan: e.target.value })} /></label>
        </div>
        {galat && <p className="catatan galat" role="alert">{galat}</p>}
        <div className="aksi"><button className="tombol tombol-isi" disabled={sibuk}>{sibuk ? 'Menyimpan...' : 'Kirim'}</button></div>
        <p className="catatan">Data hanya untuk keamanan dan pelaporan kunjungan sekolah. Nomor HP dan foto hanya terlihat oleh petugas yang berwenang. Foto dihapus otomatis setelah 90 hari.</p>
      </form>
    </Halaman>
  )
}

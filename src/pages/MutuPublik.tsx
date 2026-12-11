// Halaman publik penjaminan mutu (SPMI). Isinya dikurasi di basis data lewat RPC spmi_publik:
// tanpa skor Rapor per butir, tanpa daftar masalah, tanpa data pribadi PTK, tanpa draf dan bukti.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import Halaman from '../components/Halaman'
import { DIMENSI_RAPOR, JENIS_DOKUMEN, STATUS_PROGRAM, TAHAP, namaTahap, teksTw } from '../lib/spmi'
import { useSpmiPublik, type SpmiPublik } from '../lib/spmiPublik'

const PERAN: Record<string, string> = {
  penanggung_jawab: 'Penanggung jawab', pengarah: 'Pengarah', ketua: 'Ketua', sekretaris: 'Sekretaris',
  koordinator_pengembang: 'Koordinator tim pengembang', koordinator_monev: 'Koordinator tim monitoring dan evaluasi',
}
const UNSUR: Record<string, string> = {
  pimpinan: 'Pimpinan', pendidik: 'Pendidik', tendik: 'Tenaga kependidikan', komite: 'Komite',
  orang_tua: 'Orang tua', dudi: 'Dunia kerja', lainnya: 'Unsur luar sekolah',
}
const angka = (n: number) => n.toLocaleString('id-ID')
const tanggal = (t: string | null) => (t ? new Date(t + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : null)

function Siklus({ d }: { d: SpmiPublik }) {
  const aktif = TAHAP.findIndex((t) => t[0] === d.siklus.tahap)
  const selesai = d.siklus.tahap === 'selesai'
  return (
    <div className="kartu mutu-siklus">
      <div className="mutu-siklus-kepala">
        <div>
          <span className="lencana">Siklus {d.siklus.tahun_ajaran}</span>
          <h2>{d.siklus.fokus ?? 'Penjaminan mutu internal'}</h2>
          <p className="catatan">
            Mengikuti Permendikdasmen Nomor 21 Tahun 2026 tentang Sistem Penjaminan Mutu Pendidikan.
            {d.siklus.mulai && <> Berlangsung {tanggal(d.siklus.mulai)}{d.siklus.selesai && <> sampai {tanggal(d.siklus.selesai)}</>}.</>}
            {d.siklus.sk_nomor && <> Tim ditetapkan dengan SK {d.siklus.sk_nomor}.</>}
          </p>
        </div>
      </div>
      <ol className="mutu-tahap" aria-label="Enam tahap siklus penjaminan mutu">
        {TAHAP.map(([k, nama, ket], i) => {
          const kelas = selesai || i < aktif ? 'lewat' : i === aktif ? 'kini' : ''
          return (
            <li key={k} className={kelas} aria-current={i === aktif ? 'step' : undefined}>
              <b>{i + 1}</b>
              <span>{nama}</span>
              <small>{ket}</small>
              {i === aktif && <em>Tahap berjalan</em>}
            </li>
          )
        })}
      </ol>
      {d.siklus.tujuan && (
        <details className="jarak">
          <summary>Tujuan siklus ini</summary>
          <ol className="mutu-tujuan">{d.siklus.tujuan.split('\n').map((t) => t.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean).map((t) => <li key={t}>{t}</li>)}</ol>
        </details>
      )}
    </div>
  )
}

function Kemajuan({ k }: { k: SpmiPublik['kemajuan'] }) {
  const persen = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : 0)
  return (
    <div className="statistik">
      <div className="stat"><strong>{angka(k.program)}</strong><span>program peningkatan mutu</span></div>
      <div className="stat"><strong>{angka(k.program_berjalan)}</strong><span>program sedang berjalan</span></div>
      <div className="stat"><strong>{persen(k.program_selesai, k.program)}%</strong><span>program selesai ({angka(k.program_selesai)})</span></div>
      <div className="stat"><strong>{angka(k.dokumen_final)}/{angka(k.dokumen)}</strong><span>dokumen mutu ditetapkan</span></div>
    </div>
  )
}

function Program({ daftar }: { daftar: SpmiPublik['program'] }) {
  const [tahap, setTahap] = useState('')
  const [cari, setCari] = useState('')
  const [per, setPer] = useState(10)
  const [hal, setHal] = useState(1)
  const saring = useMemo(() => {
    const q = cari.trim().toLowerCase()
    return daftar.filter((p) => (!tahap || p.tahap === tahap) && (!q || `${p.nama} ${p.target_output ?? ''} ${p.pj ?? ''}`.toLowerCase().includes(q)))
  }, [daftar, tahap, cari])
  const jumlahHal = per ? Math.max(1, Math.ceil(saring.length / per)) : 1
  const tampil = per ? saring.slice((hal - 1) * per, hal * per) : saring
  const status = (s: string) => STATUS_PROGRAM.find((x) => x[0] === s)?.[1] ?? s
  return (
    <>
      <div className="mutu-saring">
        <select value={tahap} onChange={(e) => { setTahap(e.target.value); setHal(1) }} aria-label="Saring tahap">
          <option value="">Semua tahap ({daftar.length})</option>
          {TAHAP.map(([k, n]) => <option key={k} value={k}>{n} ({daftar.filter((p) => p.tahap === k).length})</option>)}
        </select>
        <input type="search" placeholder="Cari program" value={cari} onChange={(e) => { setCari(e.target.value); setHal(1) }} aria-label="Cari program" />
        <select value={per} onChange={(e) => { setPer(Number(e.target.value)); setHal(1) }} aria-label="Baris per halaman">
          <option value={10}>10 per halaman</option><option value={20}>20 per halaman</option><option value={0}>Semua</option>
        </select>
      </div>
      <div className="tabel-bungkus">
        <table>
          <thead><tr><th>Program</th><th>Tahap</th><th>Jadwal</th><th>Penanggung jawab</th><th>Status</th></tr></thead>
          <tbody>
            {tampil.map((p, i) => (
              <tr key={`${p.nama}-${i}`}>
                <td>{p.nama}{p.target_output && <><br /><small>Hasil: {p.target_output}</small></>}</td>
                <td>{namaTahap(p.tahap)}</td>
                <td>{teksTw(p.tw_mulai, p.tw_selesai)}</td>
                <td>{p.pj ?? '-'}</td>
                <td><span className={`mutu-status mutu-status-${p.status}`}>{status(p.status)}</span></td>
              </tr>
            ))}
            {tampil.length === 0 && <tr><td colSpan={5} className="catatan">Tidak ada program yang cocok.</td></tr>}
          </tbody>
        </table>
      </div>
      {per > 0 && jumlahHal > 1 && (
        <div className="mutu-halaman">
          <button className="tombol" disabled={hal <= 1} onClick={() => setHal(hal - 1)}>Sebelumnya</button>
          <span className="catatan">Halaman {hal} dari {jumlahHal}</span>
          <button className="tombol" disabled={hal >= jumlahHal} onClick={() => setHal(hal + 1)}>Berikutnya</button>
        </div>
      )}
      <p className="catatan jarak">TW = triwulan dalam siklus tahun ajaran.</p>
    </>
  )
}

function Rapor({ baris }: { baris: SpmiPublik['rapor'] }) {
  const tahun = [...new Set(baris.map((b) => b.tahun))].sort()
  const dimensi = [...new Set(baris.map((b) => b.dimensi))].sort()
  const porsi = (b?: SpmiPublik['rapor'][number]) => {
    const n = b ? b.baik + b.sedang + b.kurang : 0
    return n ? b!.baik / n : null
  }
  const arah = (d: string) => {
    const ada = tahun.map((t) => porsi(baris.find((b) => b.dimensi === d && b.tahun === t))).filter((x): x is number => x !== null)
    if (ada.length < 2) return { teks: 'Belum cukup data', kelas: '' }
    const selisih = ada[ada.length - 1] - ada[0]
    if (selisih > 0.05) return { teks: 'Membaik', kelas: 'naik' }
    if (selisih < -0.05) return { teks: 'Perlu perhatian', kelas: 'turun' }
    return { teks: 'Stabil', kelas: 'tetap' }
  }
  return (
    <>
      <div className="mutu-rapor">
        {dimensi.map((d) => {
          const a = arah(d)
          return (
            <div key={d} className="kartu">
              <div className="mutu-rapor-kepala">
                <h3>{DIMENSI_RAPOR[d] ?? `Dimensi ${d}`}</h3>
                <span className={`mutu-arah ${a.kelas}`}>{a.teks}</span>
              </div>
              <div className="mutu-rapor-tahun">
                {tahun.map((t) => {
                  const b = baris.find((x) => x.dimensi === d && x.tahun === t)
                  const n = b ? b.baik + b.sedang + b.kurang : 0
                  return (
                    <div key={t} className="mutu-batang-baris">
                      <span>{t}</span>
                      {n ? (
                        <span className="mutu-batang" role="img" aria-label={`${t}: ${b!.baik} baik, ${b!.sedang} sedang, ${b!.kurang} kurang dari ${n} indikator utama`}>
                          {b!.baik > 0 && <i className="baik" style={{ flex: b!.baik }} title={`${b!.baik} baik`} />}
                          {b!.sedang > 0 && <i className="sedang" style={{ flex: b!.sedang }} title={`${b!.sedang} sedang`} />}
                          {b!.kurang > 0 && <i className="kurang" style={{ flex: b!.kurang }} title={`${b!.kurang} kurang`} />}
                        </span>
                      ) : <small className="catatan">tidak ada data</small>}
                    </div>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
      <p className="catatan jarak mutu-legenda">
        <span><i className="baik" /> Baik</span><span><i className="sedang" /> Sedang</span><span><i className="kurang" /> Kurang</span>
        Panjang warna = jumlah indikator utama Rapor Pendidikan pada kategori itu. Skor rinci dipakai tim SPMI untuk menyusun program perbaikan.
      </p>
    </>
  )
}

export default function MutuPublik() {
  const { data, galat } = useSpmiPublik()
  const jenis = (j: string) => JENIS_DOKUMEN.find((x) => x[0] === j)?.[1] ?? j
  return (
    <Halaman
      judul="Penjaminan Mutu Sekolah"
      lead="Bagaimana sekolah menetapkan standar, memeriksa capaiannya, dan memperbaiki diri setiap tahun melalui Sistem Penjaminan Mutu Internal (SPMI)."
    >
      {galat && <p className="kartu galat" role="alert">Data belum dapat dimuat. Coba lagi beberapa saat.</p>}
      {data === undefined && !galat && <p className="catatan">Memuat...</p>}
      {data === null && <p className="catatan">Siklus penjaminan mutu belum diterbitkan.</p>}
      {data && (
        <>
          <Siklus d={data} />

          <div className="judul-bagian jarak-besar"><h2>Kemajuan siklus</h2></div>
          <Kemajuan k={data.kemajuan} />

          <div className="judul-bagian jarak-besar"><h2>Standar mutu yang ditetapkan</h2></div>
          <div className="grid grid-3">
            {data.standar.map((s) => (
              <article key={s.kode} className="kartu">
                <h3>{s.nama}</h3>
                {s.uraian && <p className="catatan">{s.uraian.split(/(?<=\.)\s/)[0]}</p>}
                <small>{s.target > 0 ? `${angka(s.target)} target mutu` : 'Target sedang disusun'}</small>
              </article>
            ))}
          </div>

          <div className="judul-bagian jarak-besar"><h2>Program peningkatan mutu</h2></div>
          <Program daftar={data.program} />

          {data.rapor.length > 0 && (
            <>
              <div className="judul-bagian jarak-besar"><h2>Gambaran Rapor Pendidikan</h2></div>
              <Rapor baris={data.rapor} />
            </>
          )}

          <div className="judul-bagian jarak-besar"><h2>Tim penjaminan mutu</h2></div>
          <div className="grid grid-3">
            {data.tim.pimpinan.map((t) => (
              <article key={t.nama + t.peran} className="kartu">
                <span className="lencana">{PERAN[t.peran] ?? t.peran}</span>
                <h3>{t.nama}</h3>
                {t.jabatan && <small>{t.jabatan}</small>}
              </article>
            ))}
          </div>
          {data.tim.jumlah > 0 && (
            <p className="catatan jarak">
              Tim beranggotakan {angka(data.tim.jumlah)} orang:{' '}
              {Object.entries(data.tim.unsur).sort((a, b) => b[1] - a[1]).map(([u, n]) => `${angka(n)} ${(UNSUR[u] ?? u).toLowerCase()}`).join(', ')}.
            </p>
          )}

          <div className="judul-bagian jarak-besar"><h2>Dokumen mutu</h2></div>
          {data.dokumen.length === 0 ? (
            <p className="catatan">Belum ada dokumen yang diterbitkan untuk publik.</p>
          ) : (
            <ul className="mutu-dokumen">
              {data.dokumen.map((d) => (
                <li key={d.judul} className="kartu">
                  <div>
                    <b>{d.judul}</b>
                    <small>{jenis(d.jenis)}{d.nomor && <> · {d.nomor}</>}{d.tahun && <> · {d.tahun}</>}</small>
                  </div>
                  {d.tautan && <a href={d.tautan} target="_blank" rel="noopener noreferrer" className="tombol">Buka</a>}
                </li>
              ))}
            </ul>
          )}

          <div className="kartu mutu-masukan jarak-besar">
            <div>
              <h3>Punya masukan untuk mutu sekolah?</h3>
              <p className="catatan">Pendapat orang tua, alumni, dan dunia kerja menjadi bahan evaluasi tim SPMI.</p>
            </div>
            <Link to="/kontak" className="tombol tombol-isi">Sampaikan masukan</Link>
          </div>
        </>
      )}
    </Halaman>
  )
}

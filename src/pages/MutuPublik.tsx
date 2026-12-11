// Halaman publik penjaminan mutu (SPMI): bercerita tentang SPMI secara umum, lalu apa yang sedang dikerjakan sekolah.
// Data dari RPC spmi_publik (dikurasi di basis data): tanpa skor Rapor per butir, tanpa daftar masalah,
// tanpa data pribadi PTK, tanpa draf dan bukti.
import { useMemo, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { DIMENSI_RAPOR, JENIS_DOKUMEN, STATUS_PROGRAM, TAHAP, namaTahap, teksTw } from '../lib/spmi'
import { useSpmiPublik, type SpmiPublik } from '../lib/spmiPublik'
import { useSekolah } from '../lib/profilSekolah'
import './mutu.css'

const PERAN: Record<string, string> = {
  penanggung_jawab: 'Penanggung jawab', pengarah: 'Pengarah', ketua: 'Ketua tim', sekretaris: 'Sekretaris',
  koordinator_pengembang: 'Koordinator tim pengembang', koordinator_monev: 'Koordinator monitoring dan evaluasi',
}
const UNSUR: Record<string, string> = {
  pimpinan: 'pimpinan', pendidik: 'pendidik', tendik: 'tenaga kependidikan', komite: 'komite',
  orang_tua: 'orang tua', dudi: 'dunia kerja', lainnya: 'unsur luar sekolah',
}
const WARNA_TAHAP = ['#1a3e6f', '#25578f', '#2f6fae', '#e8a020', '#d17d14', '#2f8a4e']
const angka = (n: number) => n.toLocaleString('id-ID')
const tanggal = (t: string | null) => (t ? new Date(t + 'T00:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : null)
type Gaya = CSSProperties & Record<`--${string}`, string | number>

/** Cincin 3D berputar: enam tahap siklus. */
function Cincin({ aktif }: { aktif: number }) {
  return (
    <div className="mt-cincin-panggung" aria-hidden="true">
      <div className="mt-cincin">
        {TAHAP.map(([k, nama], i) => (
          <div key={k} className={'mt-cincin-sisi' + (i === aktif ? ' kini' : '')} style={{ '--i': i, '--w': WARNA_TAHAP[i] } as Gaya}>
            <b>{i + 1}</b><span>{nama}</span>
          </div>
        ))}
      </div>
      <div className="mt-cincin-poros"><small>Siklus</small><strong>SPMI</strong></div>
    </div>
  )
}

/** Tangga isometrik: enam langkah, langkah berjalan disorot. */
function Tangga({ aktif, selesai }: { aktif: number; selesai: boolean }) {
  return (
    <ol className="mt-tangga" aria-label="Enam tahap siklus SPMI">
      {TAHAP.map(([k, nama, ket], i) => {
        const keadaan = selesai || i < aktif ? 'lewat' : i === aktif ? 'kini' : 'nanti'
        return (
          <li key={k} className={`mt-anak-tangga ${keadaan}`} style={{ '--i': i, '--w': WARNA_TAHAP[i] } as Gaya} aria-current={i === aktif ? 'step' : undefined}>
            <div className="mt-balok"><span>{i + 1}</span></div>
            <div className="mt-anak-tangga-teks">
              <strong>{nama}</strong>
              <small>{ket}</small>
              {i === aktif && <em>Kami di sini</em>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** Grafik batang 3D: jumlah program per tahap. */
function BatangProgram({ daftar }: { daftar: SpmiPublik['program'] }) {
  const hitung = TAHAP.map(([k]) => daftar.filter((p) => p.tahap === k).length)
  const maks = Math.max(1, ...hitung)
  return (
    <div className="mt-batang3d" role="img" aria-label={'Jumlah program per tahap: ' + TAHAP.map(([, n], i) => `${n} ${hitung[i]}`).join(', ')}>
      {TAHAP.map(([k, nama], i) => (
        <div key={k} className="mt-batang3d-kolom">
          <div className="mt-batang3d-ruang">
            <div className="mt-prisma" style={{ '--t': `${Math.max(6, (hitung[i] / maks) * 100)}%`, '--w': WARNA_TAHAP[i] } as Gaya}>
              <span>{hitung[i]}</span>
            </div>
          </div>
          <small>{nama}</small>
        </div>
      ))}
    </div>
  )
}

function Ubin({ nilai, label, warna, catatan }: { nilai: string; label: string; warna: string; catatan?: string }) {
  return (
    <div className="mt-ubin" style={{ '--w': warna } as Gaya}>
      <strong>{nilai}</strong>
      <span>{label}</span>
      {catatan && <small>{catatan}</small>}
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
      <div className="mt-saring">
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
                <td><span className={`mt-status mt-status-${p.status}`}>{status(p.status)}</span></td>
              </tr>
            ))}
            {tampil.length === 0 && <tr><td colSpan={5} className="catatan">Tidak ada program yang cocok.</td></tr>}
          </tbody>
        </table>
      </div>
      {per > 0 && jumlahHal > 1 && (
        <div className="mt-halaman">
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
      <div className="mt-rapor">
        {dimensi.map((d) => {
          const a = arah(d)
          return (
            <div key={d} className="kartu">
              <div className="mt-rapor-kepala">
                <h3>{DIMENSI_RAPOR[d] ?? `Dimensi ${d}`}</h3>
                <span className={`mt-arah ${a.kelas}`}>{a.teks}</span>
              </div>
              {tahun.map((t) => {
                const b = baris.find((x) => x.dimensi === d && x.tahun === t)
                const n = b ? b.baik + b.sedang + b.kurang : 0
                return (
                  <div key={t} className="mt-pita-baris">
                    <span>{t}</span>
                    {n ? (
                      <span className="mt-pita" role="img" aria-label={`${t}: ${b!.baik} baik, ${b!.sedang} sedang, ${b!.kurang} kurang dari ${n} indikator utama`}>
                        {b!.baik > 0 && <i className="baik" style={{ flex: b!.baik }} />}
                        {b!.sedang > 0 && <i className="sedang" style={{ flex: b!.sedang }} />}
                        {b!.kurang > 0 && <i className="kurang" style={{ flex: b!.kurang }} />}
                      </span>
                    ) : <small className="catatan">tidak ada data</small>}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
      <p className="catatan jarak mt-legenda">
        <span><i className="baik" /> Baik</span><span><i className="sedang" /> Sedang</span><span><i className="kurang" /> Kurang</span>
        Panjang warna menunjukkan jumlah indikator utama pada tiap kategori.
      </p>
    </>
  )
}

export default function MutuPublik() {
  const { data, galat } = useSpmiPublik()
  const sekolah = useSekolah()
  const jenis = (j: string) => JENIS_DOKUMEN.find((x) => x[0] === j)?.[1] ?? j
  const aktif = data ? TAHAP.findIndex((t) => t[0] === data.siklus.tahap) : 0
  const selesai = data?.siklus.tahap === 'selesai'
  const tujuan = (data?.siklus.tujuan ?? '').split('\n').map((t) => t.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean)
  const tefa = /teaching factory|tefa/i.test(data?.siklus.fokus ?? '')
  const persen = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : 0)

  return (
    <div className="mt">
      {/* 1. Pembuka */}
      <section className="mt-pembuka">
        <div className="wadah mt-pembuka-isi">
          <div>
            <p className="mt-label">Mutu Sekolah · SPMI</p>
            <h1>Sekolah yang terus belajar memperbaiki diri</h1>
            <p className="mt-lead">
              Sistem Penjaminan Mutu Internal (SPMI) adalah cara sekolah menepati janji mutunya:
              menetapkan standar, mengukur diri dengan jujur, lalu memperbaiki. Setiap tahun, tanpa menunggu dinilai pihak luar.
            </p>
            <div className="aksi">
              <a href="#dikerjakan" className="tombol tombol-isi">Lihat yang sedang kami kerjakan</a>
              <a href="#apa-itu" className="tombol tombol-garis">Apa itu SPMI?</a>
            </div>
          </div>
          <Cincin aktif={selesai ? -1 : aktif} />
        </div>
      </section>

      {/* 2. SPMI secara umum */}
      <section id="apa-itu" className="wadah mt-bagian">
        <p className="mt-label">Mengenal SPMI</p>
        <h2>Mutu bukan hasil sekali jadi, melainkan kebiasaan</h2>
        <div className="mt-dua">
          <div className="mt-narasi">
            <p>
              Setiap sekolah memegang janji kepada siswa dan orang tua: pembelajaran yang bermutu, guru yang kompeten,
              lingkungan yang aman, dan lulusan yang siap melangkah. SPMI adalah sistem yang memastikan janji itu
              tidak berhenti di atas kertas.
            </p>
            <p>
              Pijakannya Peraturan Menteri Pendidikan Dasar dan Menengah Nomor 21 Tahun 2026. Aturan ini meminta
              setiap sekolah menjalankan siklus penjaminan mutu paling sedikit sekali setahun, oleh tim yang
              melibatkan pimpinan, pendidik, dan komite sekolah.
            </p>
            <p>
              SPMI berbeda dengan akreditasi. Akreditasi adalah penilaian dari luar pada waktu tertentu.
              SPMI berjalan dari dalam, terus-menerus, dan menjadi cara kerja sehari-hari.
            </p>
          </div>
          <div className="mt-pilar">
            {[
              ['Dari dalam', 'Dijalankan warga sekolah sendiri: pimpinan, guru, dan tenaga kependidikan.', '#1a3e6f'],
              ['Berbasis data', 'Titik awalnya Rapor Pendidikan dan data sekolah, bukan perasaan.', '#e8a020'],
              ['Berulang', 'Hasil satu siklus menjadi bahan perbaikan siklus berikutnya.', '#2f8a4e'],
            ].map(([j, t, w], i) => (
              <div key={j} className="mt-pilar-kartu" style={{ '--w': w, '--i': i } as Gaya}>
                <span className="mt-pilar-ikon">{i + 1}</span>
                <div><strong>{j}</strong><p>{t}</p></div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Siklus enam tahap */}
      <section className="mt-bagian-lembut">
        <div className="wadah mt-bagian">
          <p className="mt-label">Cara kerjanya</p>
          <h2>Enam langkah dalam satu siklus</h2>
          <p className="mt-sub">
            Setiap langkah punya keluaran yang jelas. Langkah terakhir, mengendalikan, memutuskan apa yang dipertahankan
            dan apa yang diperbaiki pada siklus berikutnya.
          </p>
          <Tangga aktif={data ? aktif : -1} selesai={!!selesai} />
        </div>
      </section>

      {galat && <div className="wadah"><p className="kartu galat" role="alert">Data siklus belum dapat dimuat. Coba lagi beberapa saat.</p></div>}
      {data === undefined && !galat && <div className="wadah mt-bagian"><p className="catatan">Memuat data siklus...</p></div>}

      {data && (
        <>
          {/* 4. Yang sedang dikerjakan */}
          <section id="dikerjakan" className="wadah mt-bagian">
            <p className="mt-label">SPMI di {sekolah.nama} · Siklus {data.siklus.tahun_ajaran}</p>
            <h2>{data.siklus.fokus ? `Tahun ini kami fokus pada ${data.siklus.fokus}` : 'Yang sedang kami kerjakan'}</h2>
            <div className="mt-dua">
              <div className="mt-narasi">
                {tefa && (
                  <p>
                    Teaching Factory adalah pembelajaran yang meniru cara kerja industri sungguhan. Siswa tidak hanya berlatih,
                    tetapi menghasilkan produk atau jasa sesuai standar mutu dan budaya kerja industri.
                  </p>
                )}
                <p>
                  {tefa ? 'Fokus ini dipilih dari hasil Rapor Pendidikan 2025 dan rekomendasi perbaikannya. ' : ''}Siklus berjalan
                  {data.siklus.mulai ? ` sejak ${tanggal(data.siklus.mulai)}` : ''}{data.siklus.selesai ? ` sampai ${tanggal(data.siklus.selesai)}` : ''},
                  {' '}saat ini pada tahap <b>{selesai ? 'selesai' : namaTahap(data.siklus.tahap).toLowerCase()}</b>.
                </p>
                {tujuan.length > 0 && (
                  <>
                    <p><b>Yang ingin kami capai:</b></p>
                    <ol className="mt-tujuan">{tujuan.map((t) => <li key={t}>{t}</li>)}</ol>
                  </>
                )}
              </div>
              <div>
                <div className="mt-ubin-grid">
                  <Ubin nilai={angka(data.kemajuan.program)} label="program peningkatan mutu" warna="#1a3e6f"
                    catatan={`${angka(data.kemajuan.program_berjalan)} berjalan, ${persen(data.kemajuan.program_selesai, data.kemajuan.program)}% selesai`} />
                  <Ubin nilai={angka(data.standar.length)} label="standar mutu ditetapkan" warna="#e8a020"
                    catatan={`${angka(data.standar.reduce((a, s) => a + s.target, 0))} target terukur`} />
                  <Ubin nilai={angka(data.kemajuan.dokumen)} label="dokumen mutu disiapkan" warna="#2f6fae"
                    catatan={`${angka(data.kemajuan.dokumen_final)} sudah ditetapkan`} />
                  <Ubin nilai={angka(data.tim.jumlah)} label="anggota tim SPMI" warna="#2f8a4e" catatan="ditetapkan dengan SK kepala sekolah" />
                </div>
              </div>
            </div>

            <h3 className="mt-judul-kecil">Sebaran program pada enam tahap</h3>
            <BatangProgram daftar={data.program} />

            <details className="mt-rinci">
              <summary>Lihat seluruh program ({data.program.length})</summary>
              <Program daftar={data.program} />
            </details>
          </section>

          {/* 5. Standar */}
          <section className="mt-bagian-lembut">
            <div className="wadah mt-bagian">
              <p className="mt-label">Ukuran mutu</p>
              <h2>Standar yang kami pegang</h2>
              <p className="mt-sub">Delapan standar nasional pendidikan ditambah satu standar sekolah untuk Teaching Factory.</p>
              <div className="mt-standar">
                {data.standar.map((s, i) => (
                  <article key={s.kode} className={'mt-standar-kartu' + (s.kode === 'TEFA' ? ' unggul' : '')} style={{ '--i': i } as Gaya}>
                    <span className="mt-standar-kode">{s.kode}</span>
                    <h3>{s.nama}</h3>
                    {s.uraian && <p>{s.uraian.split(/(?<=\.)\s/)[0]}</p>}
                    <small>{s.target > 0 ? `${angka(s.target)} target` : 'Target disusun'}</small>
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* 6. Titik berangkat */}
          {data.rapor.length > 0 && (
            <section className="wadah mt-bagian">
              <p className="mt-label">Titik berangkat</p>
              <h2>Membaca Rapor Pendidikan dengan jujur</h2>
              <p className="mt-sub">
                Rapor Pendidikan adalah potret tahunan mutu sekolah dari Kemendikdasmen. Kami membacanya sebagai titik
                berangkat, bukan nilai akhir. Bagian yang masih kurang menjadi bahan utama program perbaikan.
              </p>
              <Rapor baris={data.rapor} />
            </section>
          )}

          {/* 7. Tim */}
          <section className="mt-bagian-lembut">
            <div className="wadah mt-bagian">
              <p className="mt-label">Orang di baliknya</p>
              <h2>Tim penjaminan mutu</h2>
              {data.tim.jumlah > 0 && (
                <p className="mt-sub">
                  {angka(data.tim.jumlah)} orang dari{' '}
                  {Object.entries(data.tim.unsur).sort((a, b) => b[1] - a[1]).map(([u, n]) => `${angka(n)} ${UNSUR[u] ?? u}`).join(', ')}
                  {data.siklus.sk_nomor && <>, ditetapkan dengan SK {data.siklus.sk_nomor}</>}.
                </p>
              )}
              <div className="mt-tim">
                {data.tim.pimpinan.map((t) => (
                  <article key={t.nama + t.peran} className="kartu">
                    <span className="lencana">{PERAN[t.peran] ?? t.peran}</span>
                    <h3>{t.nama}</h3>
                    {t.jabatan && <small>{t.jabatan}</small>}
                  </article>
                ))}
              </div>
            </div>
          </section>

          {/* 8. Dokumen dan masukan */}
          <section className="wadah mt-bagian">
            {data.dokumen.length > 0 && (
              <>
                <h2>Dokumen mutu</h2>
                <ul className="mt-dokumen">
                  {data.dokumen.map((d) => (
                    <li key={d.judul} className="kartu">
                      <div><b>{d.judul}</b><small>{jenis(d.jenis)}{d.nomor && <> · {d.nomor}</>}{d.tahun && <> · {d.tahun}</>}</small></div>
                      {d.tautan && <a href={d.tautan} target="_blank" rel="noopener noreferrer" className="tombol">Buka</a>}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="mt-masukan">
              <div>
                <h3>Mutu sekolah adalah urusan bersama</h3>
                <p>Pendapat orang tua, alumni, dan dunia kerja menjadi bahan evaluasi tim SPMI. Sampaikan masukan Anda.</p>
              </div>
              <Link to="/kontak" className="tombol tombol-isi">Sampaikan masukan</Link>
            </div>
          </section>
        </>
      )}
      {data === null && <div className="wadah mt-bagian"><p className="catatan">Siklus penjaminan mutu tahun ini belum diterbitkan.</p></div>}
    </div>
  )
}

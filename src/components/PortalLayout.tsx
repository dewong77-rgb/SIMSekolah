import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { itemAktif, namaPeran, susunMenu, type MenuPortal } from '../data/menuPortal'
import { sekolah } from '../data/contoh'
import JamSistem from './JamSistem'
import { panggil } from '../lib/rpc'
import Ikon from './Ikon'
import PembatasGalat from './PembatasGalat'
import ChatMengambang from './ChatMengambang'
import Lonceng from './Lonceng'

export type Lencana = Partial<Record<'ajuan_masuk' | 'ajuan_saya' | 'disposisi' | 'surat' | 'sarpras' | 'sarpras_kerusakan' | 'sarpras_permintaan' | 'kesiswaan' | 'keluar' | 'panggilan' | 'chat', number>>

type NilaiPortal = { menu: MenuPortal; lencana: Lencana; nama: string | null }
const KonteksPortal = createContext<NilaiPortal | null>(null)

/** Menu dan lencana yang sama dipakai sidebar dan halaman utama portal. */
export function usePortal(): NilaiPortal {
  const k = useContext(KonteksPortal)
  return k ?? { menu: { kelompok: [], segera: [] }, lencana: {}, nama: null }
}

function namaTampil(email: string | undefined): string {
  if (!email) return 'Pengguna'
  // Akun massal memakai email teknis (NIK atau NIP di depan @). Tampilkan bagian depannya.
  return email.endsWith('.invalid') ? email.split('@')[0] : email
}

// Dapodik menyimpan nama huruf besar semua. Tampilkan huruf awal kapital per kata.
function kapital(n: string): string {
  return n.toLowerCase().replace(/(^|[\s.'-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase())
}

const sapaan = () => {
  const j = new Date().getHours()
  return j < 11 ? 'Selamat pagi' : j < 15 ? 'Selamat siang' : j < 19 ? 'Selamat sore' : 'Selamat malam'
}
export { sapaan }

const KUNCI_PILIHAN = 'sims.menu.pilihan'
type Pilihan = Record<string, boolean>
function bacaPilihan(): Pilihan {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KUNCI_PILIHAN) ?? '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Pilihan) : {}
  } catch { return {} }
}
/** Bawaan: kelompok tugas tambahan tertutup, lainnya terbuka. Pilihan pengguna menimpa bawaan. */
const bukaBawaan = (judul: string) => !judul.startsWith('Tugas tambahan')

export default function PortalLayout() {
  const { session, profil, superAdmin, penugasan, keluar } = useAuth()
  const { pathname } = useLocation()
  const [drawer, setDrawer] = useState(false)
  const [akun, setAkun] = useState(false)
  const [lencana, setLencana] = useState<Lencana>({})
  const [nama, setNama] = useState<string | null>(null)
  const [pilihan, setPilihan] = useState<Pilihan>(bacaPilihan)
  const akunRef = useRef<HTMLDivElement>(null)

  const wajibGanti = !!(session?.user.app_metadata as Record<string, unknown> | undefined)?.wajib_ganti_sandi
  const punyaMenu = !!profil && !wajibGanti

  const menu = useMemo<MenuPortal>(() => {
    if (!profil) return { kelompok: [], segera: [] }
    return susunMenu(profil.peran, superAdmin, penugasan)
  }, [profil, superAdmin, penugasan])

  useEffect(() => {
    window.scrollTo(0, 0)
    setDrawer(false)
    setAkun(false)
  }, [pathname])

  // Lencana dimuat ulang saat pindah halaman agar angka ikut turun setelah ajuan atau disposisi dikerjakan.
  // Jeda 30 detik antar pemuatan: lima panggilan ke basis data per klik menu membebani server saat banyak pengguna masuk bersamaan.
  const lencanaTerakhir = useRef(0)
  useEffect(() => {
    if (!punyaMenu) return
    if (Date.now() - lencanaTerakhir.current < 30_000) return
    lencanaTerakhir.current = Date.now()
    let batal = false
    // Hanya lencana yang benar-benar tampil di menu pengguna ini yang dihitung. Siswa, misalnya, tidak punya menu
    // surat, sarpras, atau kesiswaan: lima panggilan per klik menu itu murni beban bagi server.
    const dipakai = new Set<string>()
    for (const k of menu.kelompok) for (const i of k.item) if (i.lencana) dipakai.add(i.lencana)
    const perlu = (...kunci: string[]) => kunci.some((x) => dipakai.has(x))
    const ambil = <T,>(aktif: boolean, fn: string): Promise<T> => (aktif ? panggil<T>(fn) : Promise.reject(new Error('dilewati')))
    void (async () => {
      const [aj, sr, sp, ks, kt] = await Promise.allSettled([
        ambil<{ menunggu: number; antrean: number; saya: number }>(perlu('ajuan_masuk', 'ajuan_saya'), 'ajuan_ringkasan'),
        ambil<{ disposisi_menunggu: number; belum_disposisi: number }>(perlu('disposisi', 'surat'), 'surat_ringkasan'),
        ambil<{ perlu_aksi: number; perlu_kerusakan: number; perlu_permintaan: number }>(perlu('sarpras', 'sarpras_kerusakan', 'sarpras_permintaan'), 'sarpras_ringkasan'),
        ambil<{ pelanggaran: number; prestasi: number; izin: number }>(perlu('kesiswaan'), 'kesiswaan_lencana'),
        ambil<{ keluar: number; panggilan: number }>(perlu('kesiswaan', 'keluar', 'panggilan'), 'kesiswaan_lencana_tambahan'),
      ])
      if (batal) return
      const l: Lencana = {}
      if (aj.status === 'fulfilled') { l.ajuan_masuk = aj.value.menunggu + aj.value.antrean; l.ajuan_saya = aj.value.saya }
      if (sr.status === 'fulfilled') { l.disposisi = sr.value.disposisi_menunggu; l.surat = sr.value.belum_disposisi }
      if (sp.status === 'fulfilled' && sp.value) { l.sarpras = sp.value.perlu_aksi; l.sarpras_kerusakan = sp.value.perlu_kerusakan; l.sarpras_permintaan = sp.value.perlu_permintaan }
      if (ks.status === 'fulfilled' && ks.value) l.kesiswaan = ks.value.pelanggaran + ks.value.prestasi + ks.value.izin
      if (kt.status === 'fulfilled' && kt.value) { l.keluar = kt.value.keluar; l.panggilan = kt.value.panggilan; l.kesiswaan = (l.kesiswaan ?? 0) + kt.value.keluar + kt.value.panggilan }
      setLencana((lama) => ({ ...l, chat: lama.chat }))
    })()
    return () => { batal = true }
  }, [punyaMenu, pathname, menu])

  // Lencana chat: dihitung ulang tiap menit dan setiap halaman chat memberi kabar (sims:chat) setelah membaca atau mengirim.
  const bisaChat = punyaMenu && ['admin_tu', 'guru', 'staf', 'siswa'].includes(profil?.peran ?? '')
  useEffect(() => {
    if (!bisaChat) return
    let batal = false
    let terakhir = 0
    // Pembaruan dari halaman chat (sims:chat) langsung dihitung. Polling berkala dan kembalinya tab diberi jeda.
    const hitung = (e?: Event) => {
      if (document.hidden) return
      const paksa = e?.type === 'sims:chat'
      if (!paksa && Date.now() - terakhir < 45_000) return
      terakhir = Date.now()
      panggil<number>('chat_ringkasan').then((n) => { if (!batal) setLencana((l) => (l.chat === n ? l : { ...l, chat: n })) }).catch(() => undefined)
    }
    hitung()
    // Selang 90 detik ditambah acak: ribuan tab tidak lagi menembak server pada detik yang sama.
    const id = window.setInterval(hitung, 90_000 + Math.floor(Math.random() * 20_000))
    window.addEventListener('sims:chat', hitung)
    document.addEventListener('visibilitychange', hitung)
    return () => { batal = true; window.clearInterval(id); window.removeEventListener('sims:chat', hitung); document.removeEventListener('visibilitychange', hitung) }
  }, [bisaChat])

  // Denyut kehadiran guru dan siswa di LMS: dikirim saat membuka halaman LMS dan tiap 2 menit selama tab terlihat.
  const guruDiLms = (profil?.peran === 'guru' || profil?.peran === 'siswa') && /^\/portal\/(lms|penilaian|absensi|nilai)(\/|$)/.test(pathname)
  useEffect(() => {
    if (!guruDiLms) return
    const kirim = () => { if (!document.hidden) panggil('lms_denyut').catch(() => undefined) }
    kirim()
    const id = window.setInterval(kirim, 120000)
    document.addEventListener('visibilitychange', kirim)
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', kirim) }
  }, [guruDiLms])

  // Nama dari data PTK atau peserta didik. Gagal atau kosong: header memakai email.
  const userId = session?.user.id
  useEffect(() => {
    if (!userId || !profil) { setNama(null); return }
    let batal = false
    panggil<string | null>('nama_saya').then((n) => { if (!batal) setNama(n ? kapital(n) : null) }).catch(() => { if (!batal) setNama(null) })
    return () => { batal = true }
  }, [userId, profil])

  useEffect(() => {
    if (!akun) return
    const tutupLuar = (e: MouseEvent) => { if (!akunRef.current?.contains(e.target as Node)) setAkun(false) }
    const tutupEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAkun(false) }
    document.addEventListener('mousedown', tutupLuar)
    document.addEventListener('keydown', tutupEsc)
    return () => { document.removeEventListener('mousedown', tutupLuar); document.removeEventListener('keydown', tutupEsc) }
  }, [akun])

  const aktif = itemAktif(menu.kelompok, pathname)
  // Kelompok berisi halaman aktif selalu terbuka. Pilihan buka-tutup lainnya diingat di peramban.
  const alihKelompok = (judul: string, sekarangBuka: boolean) => {
    setPilihan((lama) => {
      const baru = { ...lama, [judul]: !sekarangBuka }
      try { localStorage.setItem(KUNCI_PILIHAN, JSON.stringify(baru)) } catch { /* penyimpanan diblokir: abaikan */ }
      return baru
    })
  }
  const email = session?.user.email
  const tampil = nama ?? namaTampil(email)
  const inisial = (tampil[0] ?? 'P').toUpperCase()
  const ada = (to: string) => menu.kelompok.some((k) => k.item.some((i) => i.to === to))
  const nAjuan = ada('/portal/ajuan-masuk') ? lencana.ajuan_masuk ?? 0 : 0
  const nDisposisi = ada('/portal/disposisi') ? lencana.disposisi ?? 0 : 0
  const nSarpras = (ada('/portal/sarpras/usulan') ? lencana.sarpras ?? 0 : 0) + (ada('/portal/sarpras/kerusakan') ? lencana.sarpras_kerusakan ?? 0 : 0) + (ada('/portal/sarpras/permintaan') ? lencana.sarpras_permintaan ?? 0 : 0)

  return (
    <KonteksPortal.Provider value={{ menu, lencana, nama }}>
      <div className={'portal' + (punyaMenu ? '' : ' tanpa-menu')}>
        <a href="#isi-portal" className="lewati">Lewati ke isi</a>

        {punyaMenu && drawer && <div className="portal-tabir" onClick={() => setDrawer(false)} aria-hidden="true" />}

        {punyaMenu && (
          <aside id="menu-portal" className={'portal-samping' + (drawer ? ' buka' : '')} aria-label="Menu portal">
            <div className="samping-kepala">
              <Link to="/portal" className="merek" aria-label="Beranda portal">
                <span className="logo" aria-hidden="true">S1</span>
                <span className="merek-teks">
                  <strong>{sekolah.nama}</strong>
                  <small>Portal sekolah</small>
                </span>
              </Link>
              <button className="ikon-tombol samping-tutup" onClick={() => setDrawer(false)} aria-label="Tutup menu">
                <Ikon nama="tutup" />
              </button>
            </div>

            <nav className="samping-nav">
              <NavLink to="/portal" end className={({ isActive }) => 'samping-item' + (isActive ? ' aktif' : '')}>
                <Ikon nama="beranda" /><span>Beranda</span>
              </NavLink>
              {menu.kelompok.map((k, idx) => {
                const berisiAktif = !!aktif && k.item.some((i) => i.to === aktif.to)
                const buka = berisiAktif || (pilihan[k.judul] ?? bukaBawaan(k.judul))
                const nKelompok = k.item.reduce((a, i) => a + (i.lencana ? lencana[i.lencana] ?? 0 : 0), 0)
                const idDaftar = `kelompok-menu-${idx}`
                return (
                  <div className="samping-kelompok" key={k.judul}>
                    <button
                      type="button"
                      className={'samping-judul' + (buka ? ' buka' : '')}
                      aria-expanded={buka}
                      aria-controls={idDaftar}
                      onClick={() => { if (!berisiAktif) alihKelompok(k.judul, buka) }}
                    >
                      <Ikon nama="panah" ukuran={14} />
                      <span>{k.judul}</span>
                      {!buka && nKelompok > 0 && <b className="angka" aria-label={`${nKelompok} menunggu`}>{nKelompok > 99 ? '99+' : nKelompok}</b>}
                    </button>
                    <div id={idDaftar} hidden={!buka}>
                      {k.item.map((i) => {
                        const n = i.lencana ? lencana[i.lencana] ?? 0 : 0
                        return (
                          <Link
                            key={i.to}
                            to={i.to}
                            className={'samping-item' + (aktif?.to === i.to ? ' aktif' : '')}
                            aria-current={aktif?.to === i.to ? 'page' : undefined}
                          >
                            <Ikon nama={i.ikon} /><span>{i.label}</span>
                            {n > 0 && <b className="angka" aria-label={`${n} menunggu`}>{n > 99 ? '99+' : n}</b>}
                          </Link>
                        )
                      })}
                    </div>
                  </div>
                )
              })}
            </nav>

            <div className="samping-kaki">
              <Link to="/" className="samping-item"><Ikon nama="luar" /><span>Situs sekolah</span></Link>
              <button className="samping-item" onClick={keluar}><Ikon nama="keluar" /><span>Keluar</span></button>
            </div>
          </aside>
        )}

        <div className="portal-utama">
          <header className="portal-atas">
            {punyaMenu ? (
              <button
                className="ikon-tombol atas-menu"
                aria-expanded={drawer}
                aria-controls="menu-portal"
                onClick={() => setDrawer(true)}
                aria-label="Buka menu"
              >
                <Ikon nama="menu" ukuran={22} />
              </button>
            ) : (
              <Link to="/" className="merek" aria-label="Situs sekolah">
                <span className="logo" aria-hidden="true">S1</span>
                <span className="merek-teks"><strong>{sekolah.nama}</strong><small>Portal sekolah</small></span>
              </Link>
            )}
            {punyaMenu && (
              <nav className="remah" aria-label="Posisi halaman">
                <Link to="/portal">Portal</Link>
                {aktif && <><Ikon nama="panah" ukuran={14} /><span aria-current="page">{aktif.label}</span></>}
              </nav>
            )}
            <div className="atas-kanan">
              <JamSistem varian="ringkas" />
              {punyaMenu && (
                <Lonceng
                  guru={profil?.peran === 'guru'}
                  ptk={!!profil?.ptk_id}
                  tindakan={[
                    { label: 'ajuan menunggu persetujuan', to: '/portal/ajuan-masuk', n: nAjuan },
                    { label: 'surat menunggu disposisi', to: '/portal/disposisi', n: nDisposisi },
                    { label: 'usulan atau laporan sarpras menunggu', to: ['/portal/sarpras/usulan', '/portal/sarpras/kerusakan', '/portal/sarpras/permintaan'].find(ada) ?? '/portal', n: nSarpras },
                  ]}
                />
              )}
              {session && (
                <div className="akun-menu" ref={akunRef}>
                  <button className="akun-tombol" aria-expanded={akun} aria-haspopup="menu" onClick={() => setAkun(!akun)}>
                    <span className="avatar-bulat" aria-hidden="true">{inisial}</span>
                    <span className="akun-teks">
                      <strong>{tampil}</strong>
                      <small>{profil ? namaPeran[profil.peran] : 'Akun'}{superAdmin ? ' (super admin)' : ''}</small>
                    </span>
                  </button>
                  {akun && (
                    <div className="akun-kotak" role="menu">
                      {profil && (
                        <div className="akun-info">
                          <small>Masuk sebagai</small>
                          <strong>{tampil}</strong>
                          <small>{namaPeran[profil.peran]} · NPSN {profil.npsn}</small>
                          <small>{namaTampil(email)}</small>
                          {penugasan.length > 0 && (
                            <ul className="label-tugas">
                              {penugasan.map((p, i) => <li key={i}>{p.jabatan_nama}{p.lingkup_label ? `: ${p.lingkup_label}` : ''}</li>)}
                            </ul>
                          )}
                        </div>
                      )}
                      {profil && !wajibGanti && (
                        <>
                          {profil.peran !== 'siswa' && <Link role="menuitem" to="/portal/profil"><Ikon nama="pengguna" />Profil dan password</Link>}
                          <Link role="menuitem" to="/portal/ganti-sandi"><Ikon nama="kunci" />Ganti password</Link>
                        </>
                      )}
                      <Link role="menuitem" to="/"><Ikon nama="luar" />Situs sekolah</Link>
                      <button role="menuitem" onClick={keluar}><Ikon nama="keluar" />Keluar</button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </header>

          <main id="isi-portal" className="portal-isi">
            <PembatasGalat key={pathname} ruang="portal"><Outlet /></PembatasGalat>
          </main>
          <footer className="portal-kaki">
            <small>{sekolah.nama} · Sistem Informasi Manajemen Sekolah · Data bersumber dari Dapodik</small>
          </footer>
        </div>
        {bisaChat && <ChatMengambang jumlah={lencana.chat ?? 0} />}
      </div>
    </KonteksPortal.Provider>
  )
}

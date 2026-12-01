import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  DatabaseZap,
  GraduationCap,
  ShieldCheck,
  UserCog,
} from 'lucide-react';
import { AdminDashboard } from './components/AdminDashboard';
import { StudentPortal } from './components/StudentPortal';
import type { SchoolProfile } from './types/cbt';

type PortalMode = 'home' | 'student' | 'admin';

const DEFAULT_SCHOOL: SchoolProfile = {
  name: 'MA Negeri 1 Cendekia Nusantara',
  institutionType: 'Madrasah',
  npsn: '20261408',
  academicYear: '2026/2027',
  semester: 'Ganjil',
  kkm: 75,
  headmasterName: 'Dr. H. Ahmad Fauzi, M.Pd.',
  address: 'Jl. Pendidikan No. 45, Kota Cendekia',
};

export default function App() {
  const [mode, setMode] = useState<PortalMode>('home');
  const [school, setSchool] = useState<SchoolProfile>(DEFAULT_SCHOOL);
  const [activeExamTitle, setActiveExamTitle] = useState<string>(
    'Asesmen Sumatif Akhir Semester — Sains & Matematika Terpadu'
  );
  const [activeExamDuration, setActiveExamDuration] = useState<number>(60);

  useEffect(() => {
    fetch('/api/public/school')
      .then((r) => r.json())
      .then((d) => {
        if (d.school) setSchool(d.school);
        if (d.activeExamSummary) {
          setActiveExamTitle(d.activeExamSummary.title);
          setActiveExamDuration(d.activeExamSummary.durationMinutes);
        }
      })
      .catch(() => {
        // Keep defaults if offline
      });
  }, []);

  if (mode === 'student') {
    return <StudentPortal school={school} onBackToPortal={() => setMode('home')} />;
  }

  if (mode === 'admin') {
    return (
      <AdminDashboard
        onBackToPortal={() => setMode('home')}
        onSchoolUpdated={setSchool}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#090D16] text-slate-100">
      {/* Top Bar Contract: 3 zones */}
      <header className="border-b border-slate-800/80 bg-[#090D16]/95 backdrop-blur-md">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-8 px-6 py-4">
          <a
            href="#beranda"
            onClick={(e) => {
              e.preventDefault();
              setMode('home');
            }}
            className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            DTShool
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-400">
            <a
              href="#keamanan"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Keamanan Ujian
            </a>
            <a
              href="#sinkronisasi"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Local-First
            </a>
            <a
              href="#bank-soal"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Bank Soal
            </a>
            <button
              type="button"
              onClick={() => setMode('admin')}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Panel Proktor
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setMode('student')}
            className="rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
          >
            Masuk Ruang Ujian
          </button>
        </div>
      </header>

      {/* Main Hero & Dual Role Portal */}
      <main id="beranda" className="flex-1 px-6 py-12 sm:py-16">
        <div className="max-w-7xl mx-auto space-y-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            {/* Hero Statement */}
            <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
              <div className="flex flex-wrap items-center gap-3 text-xs text-cyan-400 font-medium">
                {school.logoUrl && (
                  <img
                    src={school.logoUrl}
                    alt={`Logo ${school.name}`}
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 rounded-lg object-contain border border-slate-700 bg-white/95 p-0.5"
                  />
                )}
                <span>{school.name}</span>
                <span aria-hidden="true">·</span>
                <span>NPSN {school.npsn}</span>
                <span aria-hidden="true">·</span>
                <span>
                  TA {school.academicYear} ({school.semester})
                </span>
              </div>

              <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white leading-tight [text-wrap:balance] max-w-2xl">
                Asesmen Berbasis Komputer yang Aman, Cepat, dan Tahan Putus Jaringan
              </h1>

              <p className="text-base text-slate-300 leading-relaxed max-w-xl">
                Dirancang untuk sekolah dan madrasah menyelenggarakan ujian serentak dengan
                penyimpanan lokal instan, sinkronisasi otomatis ke server, dukungan penuh rumus
                sains KaTeX, serta pengawasan integritas layar penuh.
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <button
                  type="button"
                  onClick={() => setMode('student')}
                  className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-6 py-3.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
                >
                  <GraduationCap className="h-4 w-4" />
                  Mulai Ujian Peserta
                  <ArrowRight className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={() => setMode('admin')}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#111827] px-5 py-3.5 text-sm font-semibold text-slate-200 hover:border-slate-500 hover:text-white transition-colors"
                >
                  <UserCog className="h-4 w-4 text-cyan-400" />
                  Konsol Admin & Proktor
                </button>
              </div>
            </div>

            {/* Active Session Overview Card */}
            <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#111827] p-7 flex flex-col justify-between space-y-6">
              <div className="space-y-4">
                <p className="text-xs font-medium text-slate-400">Jadwal Asesmen Aktif</p>
                <h2 className="text-xl font-bold text-white leading-snug">{activeExamTitle}</h2>
                <dl className="space-y-3 pt-2 border-t border-slate-800 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-400">Durasi Pengerjaan</dt>
                    <dd className="font-mono text-white tabular-nums">
                      {activeExamDuration} Menit
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-400">Batas Kelulusan (KKM)</dt>
                    <dd className="font-mono text-emerald-400 tabular-nums">{school.kkm}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-400">Tipe Soal Aktif</dt>
                    <dd className="text-slate-200 text-right">
                      PG · PGK · B/S · Menjodohkan · Isian
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#090D16] p-4 text-xs text-slate-300 space-y-1">
                <p className="font-semibold text-white">Panduan Akses Cepat</p>
                <p>
                  Peserta masuk memakai NIS (<span className="font-mono">2026001</span>–
                  <span className="font-mono">2026005</span>) dan Token Ujian aktif dari Proktor.
                </p>
              </div>
            </div>
          </div>

          {/* 3 Core Architectural Pillars */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-slate-800/80">
            <section id="keamanan" className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-2.5">
              <ShieldCheck className="h-5 w-5 text-cyan-400" />
              <h3 className="text-base font-bold text-white">Anti-Kecurangan & Reset Proktor</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Wajib layar penuh, deteksi perpindahan tab dan fokus jendela, blokir salin-tempel,
                serta fitur Reset Peserta Terkunci langsung dari panel pengawas.
              </p>
            </section>

            <section id="sinkronisasi" className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-2.5">
              <DatabaseZap className="h-5 w-5 text-emerald-400" />
              <h3 className="text-base font-bold text-white">Local-First IndexedDB & Auto Sync</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Setiap jawaban tersimpan di perangkat dalam hitungan milidetik dan disinkronkan
                otomatis ke server saat daring tanpa menghentikan ujian.
              </p>
            </section>

            <section id="bank-soal" className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-2.5">
              <BookOpenCheck className="h-5 w-5 text-amber-400" />
              <h3 className="text-base font-bold text-white">KaTeX, 5 Tipe Soal, Impor & Ekspor</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Penilaian otomatis untuk 5 tipe soal, pratinjau rumus matematika/sains KaTeX,
                impor Excel/Word, cetak kartu peserta, serta ekspor rekap Excel & PDF.
              </p>
            </section>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-800/80 px-6 py-5 text-xs text-slate-500">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <span>
            {school.name} · Sistem Asesmen Berbasis Komputer
          </span>
          <span>Tahun Ajaran {school.academicYear}</span>
        </div>
      </footer>
    </div>
  );
}

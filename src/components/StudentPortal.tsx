import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  CloudCheck,
  Download,
  Flag,
  HardDrive,
  Info,
  LayoutGrid,
  LogOut,
  RefreshCw,
  Send,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react';
import { exportStudentExamProofPdf } from '../lib/export/exporters';
import {
  AutoSyncEngine,
  clearLocalSnapshot,
  loadLocalSnapshot,
  type LocalExamSnapshot,
} from '../lib/local-first/db';
import type {
  ExamSchedule,
  ExamSession,
  SanitizedQuestion,
  SchoolProfile,
  Student,
  StudentAnswerValue,
  SyncStatus,
  ViolationLog,
} from '../types/cbt';
import { ExamSecurityGuard } from './ExamSecurityGuard';
import { KatexRenderer } from './KatexRenderer';
import { QuestionRenderer } from './QuestionRenderer';

interface StudentPortalProps {
  school: SchoolProfile;
  onBackToPortal: () => void;
}

type Stage = 'login' | 'confirm' | 'active' | 'result';

function isQuestionAnswered(
  q: SanitizedQuestion,
  ans: StudentAnswerValue | undefined
): boolean {
  if (!ans) return false;
  switch (q.type) {
    case 'multiple_choice':
      return ans.type === 'multiple_choice' && Boolean(ans.optionId);
    case 'complex_mc':
      return ans.type === 'complex_mc' && ans.optionIds.length > 0;
    case 'true_false':
      return (
        ans.type === 'true_false' &&
        Object.keys(ans.values).length > 0
      );
    case 'matching':
      return (
        ans.type === 'matching' &&
        Object.values(ans.pairs).some((v) => Boolean(v))
      );
    case 'short_answer':
      return ans.type === 'short_answer' && ans.text.trim().length > 0;
  }
}

export const StudentPortal: React.FC<StudentPortalProps> = ({ school, onBackToPortal }) => {
  const [stage, setStage] = useState<Stage>('login');
  const [nis, setNis] = useState('');
  const [token, setToken] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [student, setStudent] = useState<Student | null>(null);
  const [exam, setExam] = useState<ExamSchedule | null>(null);
  const [session, setSession] = useState<ExamSession | null>(null);
  const [questions, setQuestions] = useState<SanitizedQuestion[]>([]);

  const [answers, setAnswers] = useState<Record<string, StudentAnswerValue>>({});
  const [doubtfulIds, setDoubtfulIds] = useState<string[]>([]);
  const [violationCount, setViolationCount] = useState(0);
  const [violationLogs, setViolationLogs] = useState<ViolationLog[]>([]);
  const [isLocked, setIsLocked] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('synced_cloud');

  const [currentIndex, setCurrentIndex] = useState(0);
  const [fontSize, setFontSize] = useState<'sm' | 'base' | 'lg'>('base');
  const [showQuestionList, setShowQuestionList] = useState(false);
  const [showQuestionInfo, setShowQuestionInfo] = useState(false);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(3600);

  const syncEngineRef = useRef<AutoSyncEngine | null>(null);

  // Initialize AutoSyncEngine when active
  useEffect(() => {
    if (!authToken || !session || stage !== 'active') return;

    const engine = new AutoSyncEngine({
      authToken,
      onStatusChange: (status) => {
        setSyncStatus(status);
      },
      onServerLocked: () => {
        setIsLocked(true);
      },
      onServerUnlocked: () => {
        setIsLocked(false);
      },
    });
    syncEngineRef.current = engine;

    return () => {
      engine.destroy();
      syncEngineRef.current = null;
    };
  }, [authToken, session?.id, stage]);

  // Countdown timer
  useEffect(() => {
    if (stage !== 'active' || !exam || !session || isLocked) return;

    const computeRemaining = () => {
      const startedMs = new Date(session.startedAt).getTime();
      const endMs = startedMs + exam.durationMinutes * 60 * 1000;
      const left = Math.max(0, Math.floor((endMs - Date.now()) / 1000));
      setRemainingSeconds(left);
      if (left === 0 && !submitting) {
        void handleFinalSubmit();
      }
    };

    computeRemaining();
    const timer = setInterval(computeRemaining, 1000);
    return () => clearInterval(timer);
  }, [stage, exam?.id, session?.startedAt, isLocked]);

  const formatCountdown = (totalSec: number) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
  };

  const persistLocalAndQueue = useCallback(
    (
      nextAnswers: Record<string, StudentAnswerValue>,
      nextDoubtful: string[],
      nextViolations: number,
      nextLogs: ViolationLog[]
    ) => {
      if (!session || !exam || !student) return;
      const snapshot: LocalExamSnapshot = {
        sessionId: session.id,
        examId: exam.id,
        studentId: student.id,
        answers: nextAnswers,
        doubtfulQuestionIds: nextDoubtful,
        violationCount: nextViolations,
        violationLogs: nextLogs,
        updatedAt: new Date().toISOString(),
        dirty: true,
      };
      void syncEngineRef.current?.enqueueLocalFirst(snapshot);
    },
    [session, exam, student]
  );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoggingIn(true);
    try {
      const res = await fetch('/api/student/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nis, token }),
      });
      const data = await res.json();
      if (!res.ok) {
        setLoginError(data.error || 'Gagal masuk ke asesmen.');
        return;
      }

      const loadedSession = data.session as ExamSession;
      setAuthToken(data.authToken);
      setStudent(data.student);
      setExam(data.exam);
      setSession(loadedSession);
      setQuestions(data.questions);

      // Merge Local-First IndexedDB snapshot if newer/unsynced
      const local = await loadLocalSnapshot(loadedSession.id);
      if (local && loadedSession.status !== 'submitted') {
        const mergedAnswers = { ...loadedSession.answers, ...local.answers };
        const mergedDoubtful = Array.from(
          new Set([...loadedSession.doubtfulQuestionIds, ...local.doubtfulQuestionIds])
        );
        setAnswers(mergedAnswers);
        setDoubtfulIds(mergedDoubtful);
        setViolationCount(Math.max(loadedSession.violationCount, local.violationCount));
        setViolationLogs(
          local.violationLogs.length >= loadedSession.violationLogs.length
            ? local.violationLogs
            : loadedSession.violationLogs
        );
      } else {
        setAnswers(loadedSession.answers ?? {});
        setDoubtfulIds(loadedSession.doubtfulQuestionIds ?? []);
        setViolationCount(loadedSession.violationCount ?? 0);
        setViolationLogs(loadedSession.violationLogs ?? []);
      }

      setIsLocked(loadedSession.status === 'locked');

      if (loadedSession.status === 'submitted') {
        // Fetch graded result view
        const subRes = await fetch('/api/student/submit', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${data.authToken}`,
          },
          body: JSON.stringify({}),
        });
        if (subRes.ok) {
          const subData = await subRes.json();
          setSession(subData.session);
        }
        setStage('result');
      } else {
        setStage('confirm');
      }
    } catch {
      setLoginError('Tidak dapat terhubung ke server ujian. Periksa jaringan Anda.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleStartExam = async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Allow fallback if browser blocks fullscreen in embedded iframe
    }
    setStage('active');
  };

  const handleAnswerChange = (questionId: string, val: StudentAnswerValue) => {
    const nextAnswers = { ...answers, [questionId]: val };
    setAnswers(nextAnswers);
    persistLocalAndQueue(nextAnswers, doubtfulIds, violationCount, violationLogs);
  };

  const handleToggleDoubtful = (questionId: string) => {
    const exists = doubtfulIds.includes(questionId);
    const nextDoubtful = exists
      ? doubtfulIds.filter((id) => id !== questionId)
      : [...doubtfulIds, questionId];
    setDoubtfulIds(nextDoubtful);
    persistLocalAndQueue(answers, nextDoubtful, violationCount, violationLogs);
  };

  const handleViolation = (log: ViolationLog) => {
    if (!exam) return;
    const nextCount = violationCount + 1;
    const nextLogs = [...violationLogs, log];
    setViolationCount(nextCount);
    setViolationLogs(nextLogs);
    if (nextCount >= exam.maxViolations) {
      setIsLocked(true);
    }
    persistLocalAndQueue(answers, doubtfulIds, nextCount, nextLogs);
    // Attempt immediate flush on violation
    setTimeout(() => {
      void syncEngineRef.current?.flushNow();
    }, 50);
  };

  const handleCheckUnlockStatus = async () => {
    if (!authToken || !session) return;
    const res = await fetch('/api/student/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({}),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.session) {
        setSession(data.session);
        setViolationCount(data.session.violationCount);
        setViolationLogs(data.session.violationLogs);
        setIsLocked(data.serverStatus === 'locked');
      }
    }
  };

  const handleFinalSubmit = async () => {
    if (!authToken || !session || submitting) return;
    setSubmitting(true);
    try {
      await syncEngineRef.current?.flushNow();
      const res = await fetch('/api/student/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          answers,
          doubtfulQuestionIds: doubtfulIds,
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setSession(data.session);
        await clearLocalSnapshot(session.id);
        if (document.fullscreenElement && document.exitFullscreen) {
          try {
            await document.exitFullscreen();
          } catch {
            // ignore
          }
        }
        setShowSubmitConfirm(false);
        setStage('result');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const currentQuestion = questions[currentIndex];
  const answeredCount = useMemo(
    () => questions.filter((q) => isQuestionAnswered(q, answers[q.id])).length,
    [questions, answers]
  );

  // STAGE 1: LOGIN PESERTA
  if (stage === 'login') {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 py-12 bg-[#090D16]">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#111827] p-8 shadow-2xl">
          <div className="flex items-center justify-between mb-6 gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {school.logoUrl && (
                <img
                  src={school.logoUrl}
                  alt={`Logo ${school.name}`}
                  referrerPolicy="no-referrer"
                  className="h-10 w-10 rounded-xl object-contain border border-slate-700 bg-white/95 p-0.5 shrink-0"
                />
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-cyan-400 truncate">{school.name}</p>
                <h1 className="text-2xl font-bold text-white mt-0.5">Masuk Ruang Ujian</h1>
              </div>
            </div>
            <button
              type="button"
              onClick={onBackToPortal}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Beranda
            </button>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Nomor Induk Siswa (NIS / Nomor Peserta)
              </label>
              <input
                type="text"
                required
                value={nis}
                onChange={(e) => setNis(e.target.value)}
                placeholder="Contoh: 2026001"
                className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-4 py-3 text-sm font-mono text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Token Ujian
              </label>
              <input
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value.toUpperCase())}
                placeholder="Masukkan token dari Proktor"
                className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-4 py-3 text-sm font-mono uppercase tracking-wider text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            {loginError && (
              <div className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full rounded-xl bg-cyan-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-400 transition-colors disabled:opacity-60"
            >
              {loggingIn ? 'Memverifikasi Data...' : 'Masuk & Verifikasi Identitas'}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-800 text-xs text-slate-400 space-y-1.5">
            <p className="font-medium text-slate-300">Informasi Uji Coba Cepat:</p>
            <p>
              NIS terdaftar bawaan: <span className="font-mono text-slate-200">2026001</span> s.d.{' '}
              <span className="font-mono text-slate-200">2026005</span> (lihat Token aktif pada Panel Proktor).
            </p>
          </div>
        </div>
      </div>
    );
  }

  // STAGE 2: KONFIRMASI DATA & TES
  if (stage === 'confirm' && student && exam) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 py-10 bg-[#090D16]">
        <div className="w-full max-w-3xl rounded-2xl border border-slate-800 bg-[#111827] p-7 sm:p-9 shadow-2xl space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
            <div className="flex items-center gap-3">
              {school.logoUrl && (
                <img
                  src={school.logoUrl}
                  alt={`Logo ${school.name}`}
                  referrerPolicy="no-referrer"
                  className="h-11 w-11 rounded-xl object-contain border border-slate-700 bg-white/95 p-0.5 shrink-0"
                />
              )}
              <div>
                <p className="text-xs text-cyan-400 font-medium">
                  {school.name} · TA {school.academicYear} ({school.semester})
                </p>
                <h1 className="text-2xl font-bold text-white mt-0.5">Konfirmasi Data & Tes</h1>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setStage('login')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:border-slate-600"
            >
              <LogOut className="h-3.5 w-3.5" />
              Ganti Peserta
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Identitas Peserta */}
            <div className="rounded-xl border border-slate-800 bg-[#0B111E] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Identitas Peserta</h2>
              <dl className="space-y-2.5 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-400">Nama Lengkap</dt>
                  <dd className="font-medium text-white text-right">{student.name}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-400">NIS / ID Peserta</dt>
                  <dd className="font-mono text-cyan-300 tabular-nums">{student.nis}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-400">Kelas</dt>
                  <dd className="text-slate-200">{student.className}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-400">Ruang / Kursi</dt>
                  <dd className="text-slate-200 tabular-nums">
                    {student.room} / No. {student.seatNumber}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Konfirmasi Tes */}
            <div className="rounded-xl border border-slate-800 bg-[#0B111E] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Informasi Asesmen</h2>
              <dl className="space-y-2.5 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-400">Nama Tes</dt>
                  <dd className="font-medium text-white text-right">{exam.title}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-400">Status</dt>
                  <dd className="text-emerald-400 font-medium">
                    {isLocked ? 'Terkunci (Hubungi Proktor)' : 'Siap Dikerjakan'}
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-400">Durasi & Jumlah Soal</dt>
                  <dd className="font-mono text-slate-200 tabular-nums">
                    {exam.durationMinutes} Menit · {questions.length} Soal
                  </dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-slate-400">Batas KKM</dt>
                  <dd className="font-mono text-slate-200 tabular-nums">{school.kkm}</dd>
                </div>
              </dl>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0B111E] p-5 space-y-2 text-xs text-slate-300 leading-relaxed">
            <div className="flex items-center gap-2 text-cyan-300 font-semibold text-sm mb-1">
              <ShieldCheck className="h-4 w-4" />
              Ketentuan Integritas & Penyimpanan Local-First
            </div>
            <p>
              1. Ujian berlangsung dalam mode <strong>Layar Penuh (Fullscreen)</strong>. Keluar dari layar
              penuh, berpindah tab, atau meminimalkan jendela dicatat sebagai pelanggaran (maksimal{' '}
              <span className="font-mono">{exam.maxViolations}x</span> sebelum sesi dikunci).
            </p>
            <p>
              2. Setiap perubahan jawaban tersimpan otomatis secara instan di perangkat Anda (IndexedDB) dan
              disinkronkan otomatis ke server sekolah tanpa mengganggu kelancaran ujian.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={handleStartExam}
              className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-6 py-3.5 text-sm font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
            >
              Mulai Tes Sekarang
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // STAGE 4: HASIL & REVIU
  if (stage === 'result' && session && exam && student) {
    const hasReview = exam.showReviewToStudent && session.gradingBreakdown.length > 0;
    return (
      <div className="min-h-screen bg-[#090D16] px-4 py-10">
        <div className="max-w-5xl mx-auto space-y-8">
          {/* Kartu Hasil Cyber-Modern */}
          <div className="rounded-2xl border border-slate-800 bg-[#111827] p-7 sm:p-9 shadow-2xl">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-6">
              <div>
                <p className="text-xs font-medium text-cyan-400">
                  {school.name} · {exam.subject}
                </p>
                <h1 className="text-2xl sm:text-3xl font-bold text-white mt-1">
                  Hasil Asesmen Selesai
                </h1>
                <p className="text-sm text-slate-400 mt-1">
                  {student.name} · NIS {student.nis} · {student.className}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => exportStudentExamProofPdf(school, exam, student, session)}
                  className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors"
                >
                  <Download className="h-4 w-4" />
                  Cetak / Unduh Bukti Ujian (PDF)
                </button>
                <button
                  type="button"
                  onClick={onBackToPortal}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#0B111E] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-slate-600"
                >
                  Kembali ke Portal Utama
                </button>
              </div>
            </div>

            {exam.showResultToStudent ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-6">
                <div className="rounded-xl border border-slate-800 bg-[#0B111E] p-5">
                  <p className="text-xs text-slate-400">Nilai Akhir</p>
                  <p className="text-3xl font-bold font-mono text-cyan-300 mt-1 tabular-nums">
                    {(session.percentage ?? 0).toFixed(1)}
                  </p>
                  <p className="text-xs text-slate-500 mt-1 tabular-nums">
                    Skor {session.score ?? 0} / {session.maxScore ?? 100}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#0B111E] p-5">
                  <p className="text-xs text-slate-400">Status Kelulusan (KKM {school.kkm})</p>
                  <div className="flex items-center gap-2 mt-2">
                    <Award
                      className={`h-6 w-6 ${
                        session.passed ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    />
                    <span
                      className={`text-lg font-bold ${
                        session.passed ? 'text-emerald-400' : 'text-amber-400'
                      }`}
                    >
                      {session.passed ? 'Lulus KKM' : 'Belum Mencapai KKM'}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#0B111E] p-5">
                  <p className="text-xs text-slate-400">Ringkasan Jawaban</p>
                  <p className="text-sm font-medium text-slate-200 mt-2 tabular-nums">
                    Benar: <span className="text-emerald-400 font-mono">{session.correctCount}</span> ·
                    Salah/Parsial:{' '}
                    <span className="text-rose-400 font-mono">{session.wrongCount}</span> · Kosong:{' '}
                    <span className="text-slate-400 font-mono">{session.unansweredCount}</span>
                  </p>
                </div>

                <div className="rounded-xl border border-slate-800 bg-[#0B111E] p-5">
                  <p className="text-xs text-slate-400">Catatan Integritas</p>
                  <p className="text-2xl font-bold font-mono text-slate-100 mt-1 tabular-nums">
                    {session.violationCount}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">Pelanggaran tercatat</p>
                </div>
              </div>
            ) : (
              <div className="pt-6 text-sm text-slate-300">
                Jawaban Anda telah dikumpulkan dengan aman. Nilai resmi akan diumumkan oleh Proktor
                atau Wali Kelas sesuai jadwal satuan pendidikan.
              </div>
            )}
          </div>

          {/* Reviu Jawaban Anda vs Kunci Jawaban */}
          {hasReview && (
            <div className="space-y-4">
              <h2 className="text-lg font-bold text-white">
                Reviu Jawaban Anda vs Kunci Jawaban
              </h2>
              <div className="space-y-4">
                {session.gradingBreakdown.map((item) => (
                  <div
                    key={item.questionId}
                    className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-slate-800 pb-3">
                      <div className="flex items-center gap-2 text-slate-400">
                        <span className="font-mono font-semibold text-white tabular-nums">
                          Soal No. {item.orderIndex}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            item.status === 'correct'
                              ? 'text-emerald-400 font-semibold'
                              : item.status === 'partial'
                                ? 'text-amber-400 font-semibold'
                                : 'text-rose-400 font-semibold'
                          }
                        >
                          {item.status === 'correct'
                            ? 'Benar'
                            : item.status === 'partial'
                              ? 'Benar Sebagian'
                              : item.status === 'unanswered'
                                ? 'Tidak Dijawab'
                                : 'Kurang Tepat'}
                        </span>
                      </div>
                      <span className="font-mono text-slate-300 tabular-nums">
                        Poin: {item.earnedPoints} / {item.maxPoints}
                      </span>
                    </div>

                    <div className="text-sm text-slate-100">
                      <KatexRenderer content={item.prompt} />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="rounded-xl border border-slate-800 bg-[#0B111E] p-4 space-y-1.5">
                        <p className="text-slate-400 font-medium">Jawaban Anda</p>
                        <div className="text-slate-200 text-sm">
                          <KatexRenderer content={item.userAnswerSummary} />
                        </div>
                      </div>
                      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4 space-y-1.5">
                        <p className="text-emerald-400 font-medium">Kunci Jawaban</p>
                        <div className="text-slate-100 text-sm">
                          <KatexRenderer content={item.correctAnswerSummary} />
                        </div>
                      </div>
                    </div>

                    {item.explanation && (
                      <div className="rounded-xl border border-slate-800 bg-[#090D16] p-4 text-xs text-slate-300">
                        <span className="font-semibold text-cyan-300">Pembahasan: </span>
                        <KatexRenderer content={item.explanation} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // STAGE 3: RUANG UJIAN AKTIF
  const syncIndicator = () => {
    switch (syncStatus) {
      case 'synced_cloud':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
            <CloudCheck className="h-3.5 w-3.5" />
            Tersinkron Cloud
          </span>
        );
      case 'syncing':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-cyan-300">
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            Menyinkronkan...
          </span>
        );
      case 'offline_queued':
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-amber-400">
            <WifiOff className="h-3.5 w-3.5" />
            Antrean Offline (Aman Lokal)
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
            <HardDrive className="h-3.5 w-3.5" />
            Tersimpan Lokal
          </span>
        );
    }
  };

  return (
    <ExamSecurityGuard
      active={stage === 'active'}
      isLocked={isLocked}
      violationCount={violationCount}
      maxViolations={exam?.maxViolations ?? 3}
      violationLogs={violationLogs}
      onViolation={handleViolation}
      onCheckUnlockStatus={handleCheckUnlockStatus}
    >
      <div className="min-h-screen flex flex-col bg-[#090D16] text-slate-100">
        {/* Header Informasi Ujian */}
        <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0F172A]/95 backdrop-blur-md px-4 sm:px-6 py-3">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-400 truncate">
                <span className="font-semibold text-white truncate">{student?.name}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{student?.nis}</span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="hidden sm:inline truncate">{exam?.subject}</span>
              </div>
              <div className="mt-0.5">{syncIndicator()}</div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              {/* Ukuran Font A A A */}
              <div
                className="flex items-center rounded-lg border border-slate-700 bg-[#090D16] p-0.5"
                aria-label="Pengaturan ukuran huruf soal"
              >
                <button
                  type="button"
                  onClick={() => setFontSize('sm')}
                  className={`px-2 py-1 text-xs rounded-md transition-colors ${
                    fontSize === 'sm' ? 'bg-cyan-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  A
                </button>
                <button
                  type="button"
                  onClick={() => setFontSize('base')}
                  className={`px-2 py-1 text-sm rounded-md transition-colors ${
                    fontSize === 'base' ? 'bg-cyan-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  A
                </button>
                <button
                  type="button"
                  onClick={() => setFontSize('lg')}
                  className={`px-2 py-1 text-base rounded-md transition-colors ${
                    fontSize === 'lg' ? 'bg-cyan-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  A
                </button>
              </div>

              {/* Informasi Soal */}
              <button
                type="button"
                onClick={() => setShowQuestionInfo(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#090D16] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600 whitespace-nowrap"
              >
                <Info className="h-3.5 w-3.5 text-cyan-400" />
                <span className="hidden sm:inline">Informasi Soal</span>
              </button>

              {/* Daftar Soal */}
              <button
                type="button"
                onClick={() => setShowQuestionList(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#090D16] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-600 whitespace-nowrap tabular-nums"
              >
                <LayoutGrid className="h-3.5 w-3.5 text-cyan-400" />
                Daftar Soal ({answeredCount}/{questions.length})
              </button>

              {/* Sisa Waktu */}
              <div
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-mono text-sm font-bold tabular-nums ${
                  remainingSeconds <= 300
                    ? 'border-red-500/40 bg-red-500/15 text-red-300'
                    : 'border-cyan-500/30 bg-cyan-500/10 text-cyan-300'
                }`}
              >
                <Clock className="h-4 w-4" />
                {formatCountdown(remainingSeconds)}
              </div>
            </div>
          </div>
        </header>

        {/* Konten Soal Utama */}
        <main className="flex-1 px-4 sm:px-6 py-6 sm:py-8">
          <div className="max-w-7xl mx-auto">
            {currentQuestion ? (
              <QuestionRenderer
                question={currentQuestion}
                answer={answers[currentQuestion.id]}
                fontSize={fontSize}
                onAnswerChange={(val) => handleAnswerChange(currentQuestion.id, val)}
              />
            ) : (
              <div className="rounded-2xl border border-slate-800 bg-[#111827] p-8 text-center text-sm text-slate-400">
                Belum ada butir soal pada asesmen ini.
              </div>
            )}
          </div>
        </main>

        {/* Footer Navigasi Soal */}
        <footer className="sticky bottom-0 z-20 border-t border-slate-800 bg-[#0F172A]/95 backdrop-blur-md px-4 sm:px-6 py-3.5">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              disabled={currentIndex === 0}
              onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-[#090D16] px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-200 hover:border-slate-600 disabled:opacity-40 whitespace-nowrap"
            >
              <ArrowLeft className="h-4 w-4" />
              Soal Sebelumnya
            </button>

            {currentQuestion && (
              <button
                type="button"
                onClick={() => handleToggleDoubtful(currentQuestion.id)}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                  doubtfulIds.includes(currentQuestion.id)
                    ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                    : 'border-slate-700 bg-[#090D16] text-slate-300 hover:border-amber-500/50'
                }`}
              >
                <Flag className="h-4 w-4" />
                {doubtfulIds.includes(currentQuestion.id) ? 'Ditandai Ragu-ragu' : 'Ragu-ragu'}
              </button>
            )}

            <div className="flex items-center gap-2.5">
              {currentIndex < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() => setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))}
                  className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap"
                >
                  Soal Berikutnya
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSubmitConfirm(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs sm:text-sm font-semibold text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap"
                >
                  <Send className="h-4 w-4" />
                  Selesai & Kumpulkan
                </button>
              )}
            </div>
          </div>
        </footer>

        {/* Drawer Daftar Soal */}
        {showQuestionList && (
          <div className="fixed inset-0 z-40 flex justify-end bg-black/70 backdrop-blur-xs">
            <div className="w-full max-w-sm bg-[#0F172A] border-l border-slate-800 h-full flex flex-col p-6">
              <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-5">
                <h2 className="text-base font-bold text-white">Daftar Nomor Soal</h2>
                <button
                  type="button"
                  onClick={() => setShowQuestionList(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="grid grid-cols-5 gap-2.5 overflow-y-auto flex-1 content-start">
                {questions.map((q, idx) => {
                  const answered = isQuestionAnswered(q, answers[q.id]);
                  const doubtful = doubtfulIds.includes(q.id);
                  const active = idx === currentIndex;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => {
                        setCurrentIndex(idx);
                        setShowQuestionList(false);
                      }}
                      className={`h-11 rounded-xl border font-mono text-sm font-bold tabular-nums transition-colors ${
                        active
                          ? 'border-cyan-400 bg-cyan-500 text-slate-950'
                          : doubtful
                            ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                            : answered
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                              : 'border-slate-700 bg-[#090D16] text-slate-400 hover:text-white'
                      }`}
                    >
                      {q.orderIndex}
                    </button>
                  );
                })}
              </div>

              <div className="border-t border-slate-800 pt-4 mt-4 space-y-3 text-xs text-slate-400">
                <div className="grid grid-cols-2 gap-2">
                  <span>Hijau: Sudah dijawab</span>
                  <span>Kuning: Ragu-ragu</span>
                  <span>Biru: Soal aktif</span>
                  <span>Gelap: Belum dijawab</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowQuestionList(false);
                    setShowSubmitConfirm(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Akhiri & Kumpulkan Ujian
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal Informasi Soal */}
        {showQuestionInfo && (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-base font-bold text-white">Informasi Asesmen</h3>
                <button
                  type="button"
                  onClick={() => setShowQuestionInfo(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <dl className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-400">Judul Tes</dt>
                  <dd className="text-white font-medium text-right max-w-[60%]">{exam?.title}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Total Soal</dt>
                  <dd className="font-mono text-slate-200 tabular-nums">{questions.length} Butir</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Sudah Dijawab</dt>
                  <dd className="font-mono text-emerald-400 tabular-nums">{answeredCount} Butir</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Ditandai Ragu-ragu</dt>
                  <dd className="font-mono text-amber-400 tabular-nums">{doubtfulIds.length} Butir</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">Pelanggaran Tercatat</dt>
                  <dd className="font-mono text-slate-200 tabular-nums">
                    {violationCount} / {exam?.maxViolations}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        )}

        {/* Modal Konfirmasi Kumpulkan Ujian */}
        {showSubmitConfirm && (
          <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4">
            <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-5">
              <h3 className="text-lg font-bold text-white">Konfirmasi Pengumpulan Ujian</h3>
              <div className="rounded-xl border border-slate-800 bg-[#090D16] p-4 space-y-2 text-sm tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-400">Soal Terjawab</span>
                  <span className="font-mono text-emerald-400 font-semibold">
                    {answeredCount} dari {questions.length}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Belum Terjawab</span>
                  <span className="font-mono text-rose-400 font-semibold">
                    {questions.length - answeredCount}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Masih Ragu-ragu</span>
                  <span className="font-mono text-amber-400 font-semibold">
                    {doubtfulIds.length}
                  </span>
                </div>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Setelah dikumpulkan, jawaban akan disinkronkan terakhir kali ke server dan dinilai
                secara otomatis. Anda tidak dapat mengubah jawaban kembali.
              </p>
              <div className="flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowSubmitConfirm(false)}
                  className="rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-300 hover:text-white"
                >
                  Periksa Kembali
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleFinalSubmit}
                  className="rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60"
                >
                  {submitting ? 'Menyinkronkan & Menilai...' : 'Ya, Selesai & Kumpulkan'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </ExamSecurityGuard>
  );
};

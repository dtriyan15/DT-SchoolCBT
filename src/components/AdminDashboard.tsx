import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Copy,
  Database,
  Download,
  Edit3,
  FileSpreadsheet,
  FileText,
  Home,
  ImagePlus,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  School,
  ShieldAlert,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  exportScoresToExcel,
  exportScoresToPdf,
  exportStudentCardsPdf,
  exportStudentExamProofPdf,
} from '../lib/export/exporters';
import {
  downloadStudentExcelTemplate,
  parseStudentsFromExcel,
} from '../lib/importers/studentImporter';
import type {
  ExamSchedule,
  ExamSession,
  Question,
  SchoolProfile,
  Student,
} from '../types/cbt';
import { KatexRenderer } from './KatexRenderer';
import { GoogleSheetsIntegrationPanel } from './GoogleSheetsIntegrationPanel';
import { QuestionEditorModal } from './QuestionEditorModal';
import { QuestionImporterModal } from './QuestionImporterModal';
import { SupabaseIntegrationPanel } from './SupabaseIntegrationPanel';

interface AdminDashboardProps {
  onBackToPortal: () => void;
  onSchoolUpdated: (school: SchoolProfile) => void;
}

type AdminTab =
  | 'overview'
  | 'questions'
  | 'students'
  | 'exams'
  | 'recap'
  | 'school'
  | 'sheets'
  | 'architecture';

const QUESTION_TYPE_NAME: Record<Question['type'], string> = {
  multiple_choice: 'Pilihan Berganda',
  complex_mc: 'PG Kompleks',
  true_false: 'Benar / Salah',
  matching: 'Menjodohkan',
  short_answer: 'Uraian Singkat',
};

const StudentCardQr: React.FC<{ payload: string }> = ({ payload }) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(payload, { width: 150, margin: 1, errorCorrectionLevel: 'M' })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [payload]);

  if (!dataUrl) {
    return (
      <div className="h-20 w-20 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-[10px] text-slate-400">
        QR
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt="QR Verifikasi Kartu Peserta"
      className="h-20 w-20 rounded-lg border border-slate-200 bg-white p-0.5"
    />
  );
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  onBackToPortal,
  onSchoolUpdated,
}) => {
  const [proctorToken, setProctorToken] = useState<string | null>(null);
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [school, setSchool] = useState<SchoolProfile | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [exams, setExams] = useState<ExamSchedule[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [sessions, setSessions] = useState<ExamSession[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Modals & Filters
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [showQuestionEditor, setShowQuestionEditor] = useState(false);
  const [showQuestionImporter, setShowQuestionImporter] = useState(false);
  const [deletingQuestionId, setDeletingQuestionId] = useState<string | null>(null);
  const [questionFilterType, setQuestionFilterType] = useState<string>('all');
  const [questionSearch, setQuestionSearch] = useState('');

  const [newStudent, setNewStudent] = useState({
    nis: '',
    name: '',
    className: 'XII IPA 1',
    room: 'Lab Komputer 01',
    seatNumber: '06',
  });
  const [studentFilterClass, setStudentFilterClass] = useState<string>('all');
  const [studentFilterRoom, setStudentFilterRoom] = useState<string>('all');
  const [recapFilterClass, setRecapFilterClass] = useState<string>('all');
  const [recapFilterSubject, setRecapFilterSubject] = useState<string>('all');
  const [recapScoreMode, setRecapScoreMode] = useState<
    'highest_desc' | 'top_3' | 'top_5' | 'passed' | 'not_passed' | 'default'
  >('highest_desc');
  const [showCardPreview, setShowCardPreview] = useState(false);

  const [selectedViolationSession, setSelectedViolationSession] = useState<ExamSession | null>(null);
  const [newExamForm, setNewExamForm] = useState({
    title: '',
    subject: '',
    durationMinutes: 60,
    maxViolations: 3,
  });
  const [schoolForm, setSchoolForm] = useState<SchoolProfile | null>(null);
  const onSchoolUpdatedRef = useRef(onSchoolUpdated);
  onSchoolUpdatedRef.current = onSchoolUpdated;

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    fetch('/api/auth/proctor-status')
      .then((r) => r.json())
      .then((d) => setNeedsSetup(Boolean(d.needsSetup)))
      .catch(() => setNeedsSetup(false));
  }, []);

  const authFetch = useCallback(
    async (url: string, options: RequestInit = {}) => {
      const headers = new Headers(options.headers);
      headers.set('Content-Type', 'application/json');
      if (proctorToken) {
        headers.set('Authorization', `Bearer ${proctorToken}`);
      }
      return fetch(url, { ...options, headers });
    },
    [proctorToken]
  );

  const loadBootstrap = useCallback(async () => {
    if (!proctorToken) return;
    setLoadingData(true);
    try {
      const res = await authFetch('/api/admin/bootstrap');
      if (res.status === 401) {
        setProctorToken(null);
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setSchool(data.school);
        setSchoolForm((prev) => prev ?? data.school);
        setStudents(data.students);
        setExams(data.exams);
        setQuestions(data.questions);
        setSessions(data.sessions);
        onSchoolUpdatedRef.current(data.school);
      }
    } finally {
      setLoadingData(false);
    }
  }, [proctorToken, authFetch]);

  useEffect(() => {
    if (proctorToken) {
      void loadBootstrap();
    }
  }, [proctorToken, loadBootstrap]);

  // Auto refresh monitoring every 10s when on overview
  useEffect(() => {
    if (!proctorToken || activeTab !== 'overview') return;
    const timer = setInterval(() => {
      void loadBootstrap();
    }, 10000);
    return () => clearInterval(timer);
  }, [proctorToken, activeTab, loadBootstrap]);

  const handleProctorAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    if (needsSetup && pinInput !== pinConfirm) {
      setAuthError('Konfirmasi PIN tidak cocok.');
      return;
    }

    setAuthLoading(true);
    try {
      const endpoint = needsSetup ? '/api/auth/setup-proctor' : '/api/auth/login-proctor';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin: pinInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || 'Autentikasi gagal.');
        return;
      }
      setProctorToken(data.token);
      setNeedsSetup(false);
      setPinInput('');
      setPinConfirm('');
    } catch {
      setAuthError('Gagal menghubungi server.');
    } finally {
      setAuthLoading(false);
    }
  };

  const activeExam = useMemo(
    () => exams.find((e) => e.status === 'active') ?? exams[0] ?? null,
    [exams]
  );

  // Metrics
  const stats = useMemo(() => {
    const submitted = sessions.filter((s) => s.status === 'submitted' && s.percentage !== null);
    const lockedCount = sessions.filter((s) => s.status === 'locked').length;
    const avg =
      submitted.length > 0
        ? submitted.reduce((acc, s) => acc + (s.percentage ?? 0), 0) / submitted.length
        : 0;
    const totalViolations = sessions.reduce((acc, s) => acc + s.violationCount, 0);
    const scores = submitted.map((s) => s.percentage ?? 0);
    const highest = scores.length > 0 ? Math.max(...scores) : 0;
    const lowest = scores.length > 0 ? Math.min(...scores) : 0;
    const passedCount = submitted.filter((s) => s.passed).length;

    return {
      registered: students.length,
      submittedCount: submitted.length,
      inProgressCount: sessions.filter((s) => s.status === 'in_progress').length,
      lockedCount,
      avg,
      highest,
      lowest,
      passedCount,
      totalViolations,
    };
  }, [students, sessions]);

  const filteredQuestions = useMemo(() => {
    return questions.filter((q) => {
      const matchType = questionFilterType === 'all' || q.type === questionFilterType;
      const matchQuery =
        !questionSearch.trim() ||
        q.prompt.toLowerCase().includes(questionSearch.toLowerCase()) ||
        q.subject.toLowerCase().includes(questionSearch.toLowerCase());
      return matchType && matchQuery;
    });
  }, [questions, questionFilterType, questionSearch]);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => s.className && set.add(s.className));
    sessions.forEach((s) => s.className && set.add(s.className));
    return Array.from(set).sort();
  }, [students, sessions]);

  const roomOptions = useMemo(() => {
    const set = new Set<string>();
    students.forEach((s) => s.room && set.add(s.room));
    return Array.from(set).sort();
  }, [students]);

  const subjectOptions = useMemo(() => {
    const set = new Set<string>();
    exams.forEach((e) => e.subject && set.add(e.subject));
    return Array.from(set).sort();
  }, [exams]);

  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      const matchClass = studentFilterClass === 'all' || s.className === studentFilterClass;
      const matchRoom = studentFilterRoom === 'all' || s.room === studentFilterRoom;
      return matchClass && matchRoom;
    });
  }, [students, studentFilterClass, studentFilterRoom]);

  const studentCardFilterSuffix = useMemo(() => {
    const parts: string[] = [];
    if (studentFilterClass !== 'all') parts.push(studentFilterClass);
    if (studentFilterRoom !== 'all') parts.push(studentFilterRoom);
    return parts.length > 0 ? parts.join('_') : undefined;
  }, [studentFilterClass, studentFilterRoom]);

  const filteredRecapSessions = useMemo(() => {
    const examById = new Map(exams.map((e) => [e.id, e]));
    let list = sessions.filter((s) => {
      const matchClass = recapFilterClass === 'all' || s.className === recapFilterClass;
      const examObj = examById.get(s.examId);
      const matchSubject =
        recapFilterSubject === 'all' || examObj?.subject === recapFilterSubject;
      if (!matchClass || !matchSubject) return false;

      if (recapScoreMode === 'passed') {
        return s.status === 'submitted' && Boolean(s.passed);
      }
      if (recapScoreMode === 'not_passed') {
        return s.status === 'submitted' && s.passed === false;
      }
      return true;
    });

    if (
      recapScoreMode === 'highest_desc' ||
      recapScoreMode === 'top_3' ||
      recapScoreMode === 'top_5'
    ) {
      list = [...list].sort((a, b) => {
        const scoreA = a.percentage ?? -1;
        const scoreB = b.percentage ?? -1;
        return scoreB - scoreA;
      });
    }

    if (recapScoreMode === 'top_3') {
      list = list.slice(0, 3);
    } else if (recapScoreMode === 'top_5') {
      list = list.slice(0, 5);
    }

    return list;
  }, [sessions, exams, recapFilterClass, recapFilterSubject, recapScoreMode]);

  const recapStats = useMemo(() => {
    const submitted = filteredRecapSessions.filter(
      (s) => s.status === 'submitted' && s.percentage !== null
    );
    const scores = submitted.map((s) => s.percentage ?? 0);
    const avg = scores.length > 0 ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
    const highest = scores.length > 0 ? Math.max(...scores) : 0;
    const lowest = scores.length > 0 ? Math.min(...scores) : 0;
    const passedCount = submitted.filter((s) => s.passed).length;
    return {
      total: filteredRecapSessions.length,
      submittedCount: submitted.length,
      passedCount,
      avg,
      highest,
      lowest,
    };
  }, [filteredRecapSessions]);

  const recapFilterLabel = useMemo(() => {
    const scoreModeText: Record<typeof recapScoreMode, string> = {
      highest_desc: 'Skor Tertinggi ke Terendah',
      top_3: 'Skor Tertinggi (Top 3)',
      top_5: 'Skor Tertinggi (Top 5)',
      passed: 'Hanya Lulus KKM',
      not_passed: 'Belum Mencapai KKM',
      default: 'Urutan Default',
    };
    const kelasText = recapFilterClass === 'all' ? 'Semua Kelas' : recapFilterClass;
    const mapelText = recapFilterSubject === 'all' ? 'Semua Mata Pelajaran' : recapFilterSubject;
    return `Kelas: ${kelasText} · Mapel: ${mapelText} · ${scoreModeText[recapScoreMode]}`;
  }, [recapFilterClass, recapFilterSubject, recapScoreMode]);

  // Actions
  const handleResetSession = async (sessionId: string, mode: 'unlock' | 'full_restart') => {
    const res = await authFetch(`/api/admin/sessions/${sessionId}/reset`, {
      method: 'POST',
      body: JSON.stringify({ mode }),
    });
    if (res.ok) {
      await loadBootstrap();
      showToast(
        mode === 'unlock'
          ? 'Akses peserta terkunci berhasil dibuka kembali.'
          : 'Sesi peserta direset ulang dari awal.'
      );
    }
  };

  const handleForceSubmit = async (sessionId: string) => {
    const res = await authFetch(`/api/admin/sessions/${sessionId}/force-submit`, {
      method: 'POST',
    });
    if (res.ok) {
      await loadBootstrap();
      showToast('Sesi peserta diselesaikan & dinilai otomatis.');
    }
  };

  const handleRotateToken = async (examId: string) => {
    const res = await authFetch(`/api/admin/exams/${examId}/rotate-token`, {
      method: 'POST',
    });
    if (res.ok) {
      await loadBootstrap();
      showToast('Token ujian baru berhasil dibuat.');
    }
  };

  const handleSaveQuestion = async (payload: Partial<Question>, existingId?: string) => {
    const url = existingId ? `/api/admin/questions/${existingId}` : '/api/admin/questions';
    const method = existingId ? 'PUT' : 'POST';
    const res = await authFetch(url, {
      method,
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const d = await res.json();
      throw new Error(d.error || 'Gagal menyimpan soal.');
    }
    await loadBootstrap();
    showToast(existingId ? 'Butir soal berhasil diperbarui.' : 'Butir soal baru ditambahkan.');
  };

  const handleBulkImportQuestions = async (imported: Partial<Question>[]) => {
    if (!activeExam) return;
    const res = await authFetch('/api/admin/questions/bulk', {
      method: 'POST',
      body: JSON.stringify({ examId: activeExam.id, questions: imported }),
    });
    if (res.ok) {
      const d = await res.json();
      await loadBootstrap();
      showToast(`${d.addedCount} butir soal berhasil diimpor ke Bank Soal.`);
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    setDeletingQuestionId(id);
    try {
      const res = await authFetch(`/api/admin/questions/${id}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Gagal menghapus soal dari server / Supabase.');
        return;
      }
      await loadBootstrap();
      showToast(
        data.supabaseDeleted
          ? 'Soal dihapus dari bank soal & database Supabase.'
          : 'Soal dihapus dari bank soal.'
      );
    } finally {
      setDeletingQuestionId(null);
    }
  };

  const handleAddStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/students', {
      method: 'POST',
      body: JSON.stringify(newStudent),
    });
    const d = await res.json();
    if (!res.ok) {
      showToast(d.error || 'Gagal menambah peserta.');
      return;
    }
    setNewStudent({ nis: '', name: '', className: 'XII IPA 1', room: 'Lab Komputer 01', seatNumber: '07' });
    await loadBootstrap();
    showToast('Peserta baru berhasil ditambahkan.');
  };

  const handleStudentExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const parsed = await parseStudentsFromExcel(file);
    const valid = parsed.filter((p) => p.valid);
    if (valid.length === 0) {
      showToast('Tidak ditemukan baris peserta valid pada file Excel.');
      return;
    }
    const res = await authFetch('/api/admin/students/bulk', {
      method: 'POST',
      body: JSON.stringify({ students: valid }),
    });
    if (res.ok) {
      const d = await res.json();
      await loadBootstrap();
      showToast(`${d.addedCount} peserta baru berhasil diimpor.`);
    }
  };

  const handleDeleteStudent = async (id: string) => {
    const res = await authFetch(`/api/admin/students/${id}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(data.error || 'Gagal menghapus peserta dari server / Supabase.');
      return;
    }
    await loadBootstrap();
    showToast(
      data.supabaseDeleted
        ? 'Data peserta dihapus dari lokal & database Supabase.'
        : 'Data peserta dihapus.'
    );
  };

  const handleCreateExam = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/admin/exams', {
      method: 'POST',
      body: JSON.stringify({ ...newExamForm, status: 'active' }),
    });
    if (res.ok) {
      setNewExamForm({ title: '', subject: '', durationMinutes: 60, maxViolations: 3 });
      await loadBootstrap();
      showToast('Jadwal ujian baru dibuat.');
    }
  };

  const handleToggleExamField = async (exam: ExamSchedule, patch: Partial<ExamSchedule>) => {
    const res = await authFetch(`/api/admin/exams/${exam.id}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      await loadBootstrap();
      showToast('Pengaturan jadwal ujian diperbarui.');
    }
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('Ukuran file logo maksimal 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const dataUrl = reader.result;
        setSchoolForm((prev) => (prev ? { ...prev, logoUrl: dataUrl } : prev));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolForm) return;
    const res = await authFetch('/api/admin/school', {
      method: 'PUT',
      body: JSON.stringify(schoolForm),
    });
    if (res.ok) {
      const data = await res.json();
      setSchool(data.school);
      setSchoolForm(data.school);
      onSchoolUpdatedRef.current(data.school);
      showToast('Profil satuan pendidikan, logo & KKM berhasil disimpan.');
    }
  };

  const handleLogoutProctor = () => {
    setProctorToken(null);
    setSchoolForm(null);
    setPinInput('');
    setPinConfirm('');
    setAuthError(null);
  };

  // Auth Gate
  if (!proctorToken) {
    return (
      <div className="min-h-screen flex items-center justify-center px-4 py-12 bg-[#090D16]">
        <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#111827] p-8 shadow-2xl">
          <div className="flex items-center justify-between mb-6">
            <div>
              <p className="text-xs font-medium text-cyan-400">Konsol Pengawas & Admin</p>
              <h1 className="text-2xl font-bold text-white mt-1">
                {needsSetup ? 'Aktivasi PIN Proktor' : 'Masuk Panel Proktor'}
              </h1>
            </div>
            <button
              type="button"
              onClick={onBackToPortal}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Beranda
            </button>
          </div>

          <form onSubmit={handleProctorAuth} className="space-y-4">
            {needsSetup && (
              <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3.5 text-xs text-cyan-200 leading-relaxed">
                Belum ada PIN Proktor yang diatur pada server. Buat PIN Proktor pertama kali
                untuk mengamankan panel Admin, Bank Soal, dan Reset Peserta.
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {needsSetup ? 'Buat PIN / Sandi Proktor Baru (min. 4 karakter)' : 'PIN / Sandi Proktor'}
              </label>
              <input
                type="password"
                required
                minLength={4}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Masukkan PIN Proktor"
                className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-4 py-3 text-sm font-mono text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            {needsSetup && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Konfirmasi PIN Proktor
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={pinConfirm}
                  onChange={(e) => setPinConfirm(e.target.value)}
                  placeholder="Ulangi PIN Proktor"
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-4 py-3 text-sm font-mono text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
            )}

            {authError && (
              <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authLoading || needsSetup === null}
              className="w-full rounded-xl bg-cyan-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-400 transition-colors disabled:opacity-60"
            >
              {authLoading
                ? 'Memproses...'
                : needsSetup
                  ? 'Simpan PIN & Masuk Konsol'
                  : 'Buka Konsol Proktor'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const navItems: { id: AdminTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Ringkasan & Pengawas', icon: <Activity className="h-4 w-4" /> },
    { id: 'questions', label: 'Bank Soal & KaTeX', icon: <BookOpen className="h-4 w-4" /> },
    { id: 'students', label: 'Peserta & Kartu', icon: <Users className="h-4 w-4" /> },
    { id: 'exams', label: 'Jadwal & Token', icon: <CalendarClock className="h-4 w-4" /> },
    { id: 'recap', label: 'Rekap Nilai & Ekspor', icon: <FileSpreadsheet className="h-4 w-4" /> },
    { id: 'school', label: 'Profil Lembaga', icon: <School className="h-4 w-4" /> },
    { id: 'sheets', label: 'Koneksi Google Sheet', icon: <FileSpreadsheet className="h-4 w-4" /> },
    { id: 'architecture', label: 'Koneksi & DB Supabase', icon: <Database className="h-4 w-4" /> },
  ];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#090D16] text-slate-100">
      {/* Sidebar Proktor */}
      <aside className="no-print w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 bg-[#0B111E] p-5 flex flex-col justify-between">
        <div>
          <div className="pb-5 mb-5 border-b border-slate-800 flex items-center gap-3">
            {school?.logoUrl ? (
              <img
                src={school.logoUrl}
                alt={`Logo ${school.name}`}
                referrerPolicy="no-referrer"
                className="h-10 w-10 rounded-xl object-contain border border-slate-700 bg-white/95 p-0.5 shrink-0"
              />
            ) : (
              <div className="h-10 w-10 rounded-xl border border-slate-800 bg-[#111827] flex items-center justify-center text-cyan-400 shrink-0">
                <School className="h-5 w-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium text-cyan-400">{school?.institutionType ?? 'Sekolah'}</p>
              <h1 className="text-base font-bold text-white truncate mt-0.5">
                {school?.name ?? 'DTShool'}
              </h1>
              <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                TA {school?.academicYear} · KKM {school?.kkm}
              </p>
            </div>
          </div>

          <nav className="flex lg:flex-col gap-1 overflow-x-auto pb-2 lg:pb-0">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="pt-4 mt-4 border-t border-slate-800 flex lg:flex-col gap-2">
          <button
            type="button"
            onClick={onBackToPortal}
            className="flex-1 lg:w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-700 bg-[#111827] px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-500/50 hover:text-white transition-colors whitespace-nowrap"
          >
            <Home className="h-3.5 w-3.5 text-cyan-400" />
            Tampilan Awal
          </button>
          <button
            type="button"
            onClick={handleLogoutProctor}
            className="flex-1 lg:w-full inline-flex items-center justify-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20 hover:text-rose-200 transition-colors whitespace-nowrap"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-5 sm:p-8 space-y-6">
        {/* Top Context Header */}
        <header className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <p className="text-xs text-slate-400">
              Panel Admin & Proktor / {navItems.find((n) => n.id === activeTab)?.label}
            </p>
            <h2 className="text-xl sm:text-2xl font-bold text-white mt-0.5">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {activeExam && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#111827] px-3.5 py-2 text-xs">
                <span className="text-slate-400">Token Aktif:</span>
                <span className="font-mono font-bold text-cyan-300 tracking-wider">
                  {activeExam.token}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(activeExam.token);
                    showToast(`Token ${activeExam.token} disalin.`);
                  }}
                  title="Salin Token"
                  className="text-slate-400 hover:text-white"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => void loadBootstrap()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#111827] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600 whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
              Segarkan
            </button>
            <button
              type="button"
              onClick={onBackToPortal}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#111827] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-500/50 hover:text-white whitespace-nowrap"
            >
              <Home className="h-3.5 w-3.5 text-cyan-400" />
              Kembali ke Tampilan Awal
            </button>
            <button
              type="button"
              onClick={handleLogoutProctor}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20 whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              Logout
            </button>
          </div>
        </header>

        {toast && (
          <div className="no-print flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-3 text-xs font-medium text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {toast}
          </div>
        )}

        {/* TAB 1: RINGKASAN & PENGAWAS */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* 4 Kartu Metrik Ringkas */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
                <p className="text-xs text-slate-400">Peserta Terdaftar</p>
                <p className="text-3xl font-bold font-mono text-white mt-1 tabular-nums">
                  {stats.registered}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  Aktif: {stats.inProgressCount} · Terkunci: {stats.lockedCount}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
                <p className="text-xs text-slate-400">Sudah Selesai Ujian</p>
                <p className="text-3xl font-bold font-mono text-emerald-400 mt-1 tabular-nums">
                  {stats.submittedCount}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  Lulus KKM: {stats.passedCount} peserta
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
                <p className="text-xs text-slate-400">Rata-Rata Nilai</p>
                <p className="text-3xl font-bold font-mono text-cyan-300 mt-1 tabular-nums">
                  {stats.avg.toFixed(1)}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  Tertinggi {stats.highest.toFixed(1)} · Terendah {stats.lowest.toFixed(1)}
                </p>
              </div>

              <div className="rounded-2xl border border-slate-800 bg-[#111827] p-5">
                <p className="text-xs text-slate-400">Total Pelanggaran Tercatat</p>
                <p className="text-3xl font-bold font-mono text-amber-400 mt-1 tabular-nums">
                  {stats.totalViolations}
                </p>
                <p className="text-xs text-slate-500 mt-1 tabular-nums">
                  {stats.lockedCount} peserta sedang terkunci
                </p>
              </div>
            </div>

            {/* Tindakan Cepat Pengawas */}
            <section className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-white">Tindakan Cepat Pengawas</h3>
                  <p className="text-xs text-slate-400">
                    Kontrol langsung token ujian, rekap instan, dan cetak kartu peserta.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {activeExam && (
                    <button
                      type="button"
                      onClick={() => handleRotateToken(activeExam.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Putar Token Baru
                    </button>
                  )}
                  {school && activeExam && (
                    <>
                      <button
                        type="button"
                        onClick={() => exportScoresToExcel(school, activeExam, sessions)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0B111E] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-400" />
                        Ekspor Excel
                      </button>
                      <button
                        type="button"
                        onClick={() => exportScoresToPdf(school, activeExam, sessions)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0B111E] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600"
                      >
                        <FileText className="h-3.5 w-3.5 text-rose-400" />
                        Ekspor PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => exportStudentCardsPdf(school, activeExam, students)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#0B111E] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600"
                      >
                        <Printer className="h-3.5 w-3.5 text-cyan-400" />
                        Cetak Kartu Peserta
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('sheets')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5" />
                        Setting Google Sheet
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('architecture')}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3.5 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20"
                      >
                        <Database className="h-3.5 w-3.5" />
                        Setting API Supabase
                      </button>
                    </>
                  )}
                </div>
              </div>
            </section>

            {/* Pemantauan Sesi & Reset Peserta Terkunci */}
            <section className="rounded-2xl border border-slate-800 bg-[#111827] overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
                <h3 className="text-base font-bold text-white">
                  Pemantauan Sesi & Pelanggaran Peserta
                </h3>
                <span className="text-xs text-slate-400 tabular-nums">
                  {sessions.length} sesi terekam
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#0B111E] text-slate-400">
                      <th className="py-3 px-4 font-medium">NIS</th>
                      <th className="py-3 px-4 font-medium">Nama Peserta</th>
                      <th className="py-3 px-4 font-medium">Kelas</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Pelanggaran</th>
                      <th className="py-3 px-4 font-medium text-right">Nilai</th>
                      <th className="py-3 px-4 font-medium text-right">Tindakan Proktor</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {sessions.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-400">
                          Belum ada peserta yang memulai sesi ujian.
                        </td>
                      </tr>
                    ) : (
                      sessions.map((sess) => (
                        <tr key={sess.id} className="hover:bg-slate-900/40">
                          <td className="py-3 px-4 font-mono text-slate-300 tabular-nums">
                            {sess.studentNis}
                          </td>
                          <td className="py-3 px-4 font-medium text-white">{sess.studentName}</td>
                          <td className="py-3 px-4 text-slate-400">{sess.className}</td>
                          <td className="py-3 px-4">
                            {sess.status === 'locked' ? (
                              <span className="inline-flex items-center gap-1 text-rose-400 font-semibold">
                                <Lock className="h-3.5 w-3.5" /> Terkunci
                              </span>
                            ) : sess.status === 'submitted' ? (
                              <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                                <CheckCircle2 className="h-3.5 w-3.5" /> Selesai
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-cyan-300 font-semibold">
                                <Activity className="h-3.5 w-3.5" /> Mengerjakan
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() => setSelectedViolationSession(sess)}
                              className={`underline decoration-dotted ${
                                sess.violationCount > 0 ? 'text-amber-300 font-semibold' : 'text-slate-400'
                              }`}
                            >
                              {sess.violationCount}x
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-white tabular-nums">
                            {sess.percentage !== null ? sess.percentage.toFixed(1) : '-'}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-2">
                              {sess.status === 'locked' && (
                                <button
                                  type="button"
                                  onClick={() => handleResetSession(sess.id, 'unlock')}
                                  className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-300"
                                >
                                  <Unlock className="h-3 w-3" />
                                  Reset Peserta Terkunci
                                </button>
                              )}
                              {sess.status === 'submitted' && school && activeExam && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const st = students.find((s) => s.id === sess.studentId) ?? {
                                      nis: sess.studentNis,
                                      name: sess.studentName,
                                      className: sess.className,
                                      room: 'Ruang Ujian',
                                      seatNumber: '-',
                                      accessCode: '-',
                                    };
                                    exportStudentExamProofPdf(school, activeExam, st, sess, true);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20"
                                >
                                  <Download className="h-3 w-3" />
                                  Bukti PDF
                                </button>
                              )}
                              {sess.status === 'in_progress' && (
                                <button
                                  type="button"
                                  onClick={() => handleForceSubmit(sess.id)}
                                  className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white"
                                >
                                  Selesaikan
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleResetSession(sess.id, 'full_restart')}
                                title="Reset sesi ulang dari awal"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1.5 text-xs text-slate-400 hover:text-rose-300"
                              >
                                <RotateCcw className="h-3 w-3" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: BANK SOAL */}
        {activeTab === 'questions' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={questionSearch}
                  onChange={(e) => setQuestionSearch(e.target.value)}
                  placeholder="Cari pertanyaan atau mapel..."
                  className="rounded-xl border border-slate-700 bg-[#111827] px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none w-56"
                />
                <select
                  value={questionFilterType}
                  onChange={(e) => setQuestionFilterType(e.target.value)}
                  className="rounded-xl border border-slate-700 bg-[#111827] px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                >
                  <option value="all">Semua Tipe Soal (5)</option>
                  <option value="multiple_choice">Pilihan Berganda</option>
                  <option value="complex_mc">PG Kompleks</option>
                  <option value="true_false">Benar / Salah</option>
                  <option value="matching">Menjodohkan</option>
                  <option value="short_answer">Uraian Singkat</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowQuestionImporter(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#111827] px-4 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600"
                >
                  <Upload className="h-3.5 w-3.5 text-cyan-400" />
                  Impor Excel / Word
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingQuestion(null);
                    setShowQuestionEditor(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tambah Soal
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {filteredQuestions.map((q) => (
                <div
                  key={q.id}
                  className="rounded-2xl border border-slate-800 bg-[#111827] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-slate-800 pb-3">
                    <div className="flex items-center gap-2 text-slate-400">
                      <span className="font-mono font-bold text-cyan-300 tabular-nums">
                        No. {q.orderIndex}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-white">
                        {QUESTION_TYPE_NAME[q.type]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{q.subject}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Bobot {q.points}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingQuestion(q);
                          setShowQuestionEditor(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
                      >
                        <Edit3 className="h-3 w-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={deletingQuestionId === q.id}
                        title="Hapus Soal"
                        onClick={() => void handleDeleteQuestion(q.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-rose-400 hover:border-rose-500/40 disabled:opacity-50"
                      >
                        <Trash2 className="h-3 w-3" />
                        {deletingQuestionId === q.id ? 'Menghapus...' : 'Hapus'}
                      </button>
                    </div>
                  </div>

                  {q.stimulusImageUrl && (
                    <img
                      src={q.stimulusImageUrl}
                      alt={`Ilustrasi soal ${q.orderIndex}`}
                      referrerPolicy="no-referrer"
                      className="h-32 w-auto rounded-lg border border-slate-800 object-contain bg-[#090D16]"
                    />
                  )}

                  <div className="text-sm text-slate-100">
                    <KatexRenderer content={q.prompt} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: PESERTA & CETAK KARTU PESERTA */}
        {activeTab === 'students' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Tambah Peserta & Impor Excel */}
              <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-5">
                <h3 className="text-base font-bold text-white">Tambah & Impor Peserta</h3>
                <form onSubmit={handleAddStudent} className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">NIS</label>
                      <input
                        type="text"
                        required
                        value={newStudent.nis}
                        onChange={(e) => setNewStudent({ ...newStudent, nis: e.target.value })}
                        placeholder="2026006"
                        className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Kelas</label>
                      <input
                        type="text"
                        value={newStudent.className}
                        onChange={(e) =>
                          setNewStudent({ ...newStudent, className: e.target.value })
                        }
                        className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Nama Lengkap</label>
                    <input
                      type="text"
                      required
                      value={newStudent.name}
                      onChange={(e) => setNewStudent({ ...newStudent, name: e.target.value })}
                      placeholder="Nama peserta..."
                      className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">Ruang Ujian</label>
                      <input
                        type="text"
                        value={newStudent.room}
                        onChange={(e) => setNewStudent({ ...newStudent, room: e.target.value })}
                        className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-400 mb-1">No. Kursi</label>
                      <input
                        type="text"
                        value={newStudent.seatNumber}
                        onChange={(e) =>
                          setNewStudent({ ...newStudent, seatNumber: e.target.value })
                        }
                        className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                  >
                    Tambah Peserta
                  </button>
                </form>

                <div className="border-t border-slate-800 pt-4 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-300">Impor Massal Excel (.xlsx)</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={downloadStudentExcelTemplate}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-slate-200"
                    >
                      <Download className="h-3.5 w-3.5 text-cyan-400" />
                      Template Excel
                    </button>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-300">
                      <Upload className="h-3.5 w-3.5" />
                      Unggah Excel Peserta
                      <input
                        type="file"
                        accept=".xlsx,.xls"
                        onChange={handleStudentExcelUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Tabel Peserta + Filter & Cetak Kartu QR */}
              <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-[#111827] overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-base font-bold text-white tabular-nums">
                      Daftar Peserta ({filteredStudents.length}
                      {filteredStudents.length !== students.length ? ` / ${students.length}` : ''})
                    </h3>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={filteredStudents.length === 0}
                        onClick={() => setShowCardPreview(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600 disabled:opacity-40"
                      >
                        <Printer className="h-3.5 w-3.5 text-cyan-400" />
                        Pratinjau & Cetak ({filteredStudents.length})
                      </button>
                      {school && activeExam && (
                        <button
                          type="button"
                          disabled={filteredStudents.length === 0}
                          onClick={() =>
                            void exportStudentCardsPdf(
                              school,
                              activeExam,
                              filteredStudents,
                              studentCardFilterSuffix
                            )
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Unduh Kartu PDF ({filteredStudents.length})
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Filter Kelas & Ruangan */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <select
                      aria-label="Filter Kelas Peserta"
                      value={studentFilterClass}
                      onChange={(e) => setStudentFilterClass(e.target.value)}
                      className="rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    >
                      <option value="all">Semua Kelas</option>
                      {classOptions.map((cls) => (
                        <option key={cls} value={cls}>
                          Kelas: {cls}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Filter Ruangan Peserta"
                      value={studentFilterRoom}
                      onChange={(e) => setStudentFilterRoom(e.target.value)}
                      className="rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    >
                      <option value="all">Semua Ruangan</option>
                      {roomOptions.map((rm) => (
                        <option key={rm} value={rm}>
                          Ruang: {rm}
                        </option>
                      ))}
                    </select>

                    {(studentFilterClass !== 'all' || studentFilterRoom !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setStudentFilterClass('all');
                          setStudentFilterRoom('all');
                        }}
                        className="text-xs text-cyan-400 hover:text-cyan-300 px-2"
                      >
                        Reset Filter
                      </button>
                    )}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-slate-800 bg-[#0B111E] text-slate-400">
                        <th className="py-3 px-4 font-medium">NIS</th>
                        <th className="py-3 px-4 font-medium">Nama</th>
                        <th className="py-3 px-4 font-medium">Kelas</th>
                        <th className="py-3 px-4 font-medium">Ruang / Kursi</th>
                        <th className="py-3 px-4 font-medium">Kode Kartu</th>
                        <th className="py-3 px-4 font-medium text-right">Hapus</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {filteredStudents.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-slate-400">
                            Tidak ada peserta yang sesuai filter kelas/ruangan.
                          </td>
                        </tr>
                      ) : (
                        filteredStudents.map((s) => (
                          <tr key={s.id} className="hover:bg-slate-900/40">
                            <td className="py-3 px-4 font-mono text-cyan-300 tabular-nums">{s.nis}</td>
                            <td className="py-3 px-4 font-medium text-white">{s.name}</td>
                            <td className="py-3 px-4 text-slate-300">{s.className}</td>
                            <td className="py-3 px-4 text-slate-400 tabular-nums">
                              {s.room} / {s.seatNumber}
                            </td>
                            <td className="py-3 px-4 font-mono text-slate-300">{s.accessCode}</td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleDeleteStudent(s.id)}
                                className="text-slate-500 hover:text-rose-400 p-1"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: JADWAL & TOKEN */}
        {activeTab === 'exams' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreateExam}
              className="lg:col-span-4 rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4 h-fit"
            >
              <h3 className="text-base font-bold text-white">Buat Jadwal Ujian Baru</h3>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Judul Asesmen</label>
                <input
                  type="text"
                  required
                  value={newExamForm.title}
                  onChange={(e) => setNewExamForm({ ...newExamForm, title: e.target.value })}
                  placeholder="Asesmen Tengah Semester..."
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Mata Pelajaran</label>
                <input
                  type="text"
                  required
                  value={newExamForm.subject}
                  onChange={(e) => setNewExamForm({ ...newExamForm, subject: e.target.value })}
                  placeholder="Matematika Wajib"
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Durasi (Menit)</label>
                  <input
                    type="number"
                    min={5}
                    value={newExamForm.durationMinutes}
                    onChange={(e) =>
                      setNewExamForm({ ...newExamForm, durationMinutes: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Batas Pelanggaran</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={newExamForm.maxViolations}
                    onChange={(e) =>
                      setNewExamForm({ ...newExamForm, maxViolations: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
              >
                Simpan & Aktifkan Jadwal
              </button>
            </form>

            <div className="lg:col-span-8 space-y-4">
              {exams.map((ex) => (
                <div
                  key={ex.id}
                  className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
                    <div>
                      <p className="text-xs text-cyan-400 font-medium">{ex.subject}</p>
                      <h4 className="text-base font-bold text-white mt-0.5">{ex.title}</h4>
                      <p className="text-xs text-slate-400 mt-1 tabular-nums">
                        Durasi {ex.durationMinutes} menit · Maksimal pelanggaran {ex.maxViolations}x
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-xl border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 font-mono text-sm font-bold text-cyan-300">
                        {ex.token}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRotateToken(ex.id)}
                        className="rounded-xl border border-slate-700 bg-[#090D16] px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-slate-600"
                      >
                        Putar Token
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ex.showResultToStudent}
                          onChange={(e) =>
                            handleToggleExamField(ex, { showResultToStudent: e.target.checked })
                          }
                          className="accent-cyan-400"
                        />
                        Tampilkan Nilai ke Siswa
                      </label>
                      <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={ex.showReviewToStudent}
                          onChange={(e) =>
                            handleToggleExamField(ex, { showReviewToStudent: e.target.checked })
                          }
                          className="accent-cyan-400"
                        />
                        Tampilkan Reviu & Kunci Jawaban
                      </label>
                    </div>

                    <select
                      value={ex.status}
                      onChange={(e) =>
                        handleToggleExamField(ex, {
                          status: e.target.value as ExamSchedule['status'],
                        })
                      }
                      className="rounded-lg border border-slate-700 bg-[#090D16] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <option value="active">Status: Aktif</option>
                      <option value="draft">Status: Draft</option>
                      <option value="closed">Status: Ditutup</option>
                    </select>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 5: REKAP NILAI & EKSPOR */}
        {activeTab === 'recap' && school && activeExam && (
          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-white">{activeExam.title}</h3>
                  <p className="text-xs text-slate-400 mt-1 tabular-nums">
                    KKM {school.kkm} · Ditampilkan {recapStats.total} peserta · Rata-rata{' '}
                    {recapStats.avg.toFixed(1)} · Tertinggi {recapStats.highest.toFixed(1)} ·
                    Terendah {recapStats.lowest.toFixed(1)}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={filteredRecapSessions.length === 0}
                    onClick={() =>
                      exportScoresToExcel(
                        school,
                        activeExam,
                        filteredRecapSessions,
                        recapFilterLabel
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    Export Excel (.xlsx)
                  </button>
                  <button
                    type="button"
                    disabled={filteredRecapSessions.length === 0}
                    onClick={() =>
                      exportScoresToPdf(
                        school,
                        activeExam,
                        filteredRecapSessions,
                        recapFilterLabel
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                  >
                    <FileText className="h-4 w-4" />
                    Cetak Rekap PDF ({filteredRecapSessions.length})
                  </button>
                </div>
              </div>

              {/* Filter Rekap: Kelas, Mata Pelajaran, Skor Tertinggi */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-slate-800">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Filter Kelas</label>
                  <select
                    value={recapFilterClass}
                    onChange={(e) => setRecapFilterClass(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  >
                    <option value="all">Semua Kelas</option>
                    {classOptions.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Filter Mata Pelajaran
                  </label>
                  <select
                    value={recapFilterSubject}
                    onChange={(e) => setRecapFilterSubject(e.target.value)}
                    className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  >
                    <option value="all">Semua Mata Pelajaran</option>
                    {subjectOptions.map((sub) => (
                      <option key={sub} value={sub}>
                        {sub}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    Urutan & Filter Skor
                  </label>
                  <select
                    value={recapScoreMode}
                    onChange={(e) =>
                      setRecapScoreMode(
                        e.target.value as
                          | 'highest_desc'
                          | 'top_3'
                          | 'top_5'
                          | 'passed'
                          | 'not_passed'
                          | 'default'
                      )
                    }
                    className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                  >
                    <option value="highest_desc">Skor Tertinggi ke Terendah</option>
                    <option value="top_3">Skor Tertinggi (Top 3)</option>
                    <option value="top_5">Skor Tertinggi (Top 5)</option>
                    <option value="passed">Lulus KKM (&ge; {school.kkm})</option>
                    <option value="not_passed">Belum Mencapai KKM</option>
                    <option value="default">Urutan Default</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#111827] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 bg-[#0B111E] text-slate-400">
                      <th className="py-3 px-4 font-medium">Peringkat</th>
                      <th className="py-3 px-4 font-medium">NIS</th>
                      <th className="py-3 px-4 font-medium">Nama Peserta</th>
                      <th className="py-3 px-4 font-medium">Kelas</th>
                      <th className="py-3 px-4 font-medium text-right">Skor</th>
                      <th className="py-3 px-4 font-medium text-right">Nilai Akhir</th>
                      <th className="py-3 px-4 font-medium">Keterangan KKM</th>
                      <th className="py-3 px-4 font-medium text-right">Pelanggaran</th>
                      <th className="py-3 px-4 font-medium text-right">Bukti Administrasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {filteredRecapSessions.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-slate-400">
                          Tidak ada data rekap nilai yang sesuai filter terpilih.
                        </td>
                      </tr>
                    ) : (
                      filteredRecapSessions.map((s, idx) => (
                        <tr key={s.id} className="hover:bg-slate-900/40">
                          <td className="py-3 px-4 font-mono text-slate-400 tabular-nums">
                            #{idx + 1}
                          </td>
                          <td className="py-3 px-4 font-mono text-slate-300 tabular-nums">
                            {s.studentNis}
                          </td>
                          <td className="py-3 px-4 font-medium text-white">{s.studentName}</td>
                          <td className="py-3 px-4 text-slate-400">{s.className}</td>
                          <td className="py-3 px-4 text-right font-mono text-slate-300 tabular-nums">
                            {s.score !== null ? `${s.score} / ${s.maxScore}` : '-'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold text-white tabular-nums">
                            {s.percentage !== null ? s.percentage.toFixed(1) : '-'}
                          </td>
                          <td className="py-3 px-4">
                            {s.status !== 'submitted' ? (
                              <span className="text-slate-400">Belum Selesai</span>
                            ) : s.passed ? (
                              <span className="text-emerald-400 font-semibold">Lulus KKM</span>
                            ) : (
                              <span className="text-amber-400 font-semibold">
                                Belum Mencapai KKM
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-slate-300 tabular-nums">
                            {s.violationCount}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {s.status === 'submitted' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const st = students.find((stu) => stu.id === s.studentId) ?? {
                                    nis: s.studentNis,
                                    name: s.studentName,
                                    className: s.className,
                                    room: 'Ruang Ujian',
                                    seatNumber: '-',
                                    accessCode: '-',
                                  };
                                  exportStudentExamProofPdf(school, activeExam, st, s, true);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20"
                              >
                                <Download className="h-3 w-3" />
                                Cetak PDF
                              </button>
                            ) : (
                              <span className="text-slate-600">-</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: PROFIL LEMBAGA */}
        {activeTab === 'school' && schoolForm && (
          <form
            onSubmit={handleSaveSchool}
            className="max-w-2xl rounded-2xl border border-slate-800 bg-[#111827] p-6 sm:p-8 space-y-5"
          >
            <h3 className="text-base font-bold text-white">Profil Satuan Pendidikan</h3>

            {/* Upload Logo Lembaga */}
            <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-800 bg-[#090D16] p-4">
              <div className="h-16 w-16 rounded-xl border border-slate-700 bg-[#111827] flex items-center justify-center overflow-hidden shrink-0">
                {schoolForm.logoUrl ? (
                  <img
                    src={schoolForm.logoUrl}
                    alt={`Logo ${schoolForm.name}`}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-contain bg-white p-1"
                  />
                ) : (
                  <School className="h-7 w-7 text-slate-500" />
                )}
              </div>
              <div className="flex-1 min-w-[200px] space-y-2">
                <div>
                  <p className="text-xs font-semibold text-white">Logo Sekolah / Madrasah</p>
                  <p className="text-xs text-slate-400">
                    Format PNG, JPG, atau WebP (maks. 2 MB). Tampil di portal & kartu peserta.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-xl bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 transition-colors">
                    <ImagePlus className="h-3.5 w-3.5" />
                    Upload Logo Lembaga
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleLogoUpload}
                      className="hidden"
                    />
                  </label>
                  {schoolForm.logoUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setSchoolForm((prev) => (prev ? { ...prev, logoUrl: '' } : prev))
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-700 px-3 py-2 text-xs font-medium text-rose-300 hover:border-rose-500/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Hapus Logo
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Jenis Lembaga</label>
                <select
                  value={schoolForm.institutionType}
                  onChange={(e) =>
                    setSchoolForm({
                      ...schoolForm,
                      institutionType: e.target.value as 'Sekolah' | 'Madrasah',
                    })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                >
                  <option value="Sekolah">Sekolah (SD/SMP/SMA/SMK)</option>
                  <option value="Madrasah">Madrasah (MI/MTs/MA)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">NPSN</label>
                <input
                  type="text"
                  value={schoolForm.npsn}
                  onChange={(e) => setSchoolForm({ ...schoolForm, npsn: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2.5 text-xs font-mono text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Nama Sekolah / Madrasah</label>
              <input
                type="text"
                required
                value={schoolForm.name}
                onChange={(e) => setSchoolForm({ ...schoolForm, name: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-sm text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Tahun Ajaran</label>
                <input
                  type="text"
                  value={schoolForm.academicYear}
                  onChange={(e) => setSchoolForm({ ...schoolForm, academicYear: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2.5 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Semester</label>
                <select
                  value={schoolForm.semester}
                  onChange={(e) =>
                    setSchoolForm({
                      ...schoolForm,
                      semester: e.target.value as 'Ganjil' | 'Genap',
                    })
                  }
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2.5 text-xs text-white"
                >
                  <option value="Ganjil">Ganjil</option>
                  <option value="Genap">Genap</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">KKM (0–100)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={schoolForm.kkm}
                  onChange={(e) => setSchoolForm({ ...schoolForm, kkm: Number(e.target.value) })}
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2.5 text-xs font-mono text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Kepala Sekolah / Madrasah</label>
              <input
                type="text"
                value={schoolForm.headmasterName}
                onChange={(e) => setSchoolForm({ ...schoolForm, headmasterName: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Alamat Lembaga</label>
              <input
                type="text"
                value={schoolForm.address}
                onChange={(e) => setSchoolForm({ ...schoolForm, address: e.target.value })}
                className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-xs text-white"
              />
            </div>

            <button
              type="submit"
              className="rounded-xl bg-cyan-500 px-5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
            >
              Simpan Perubahan Profil
            </button>
          </form>
        )}

        {/* TAB 7: SETTING KONEKSI & MIGRASI GOOGLE SHEET */}
        {activeTab === 'sheets' && (
          <GoogleSheetsIntegrationPanel
            authFetch={authFetch}
            onToast={showToast}
            school={school}
            students={students}
            exams={exams}
            questions={questions}
            sessions={sessions}
          />
        )}

        {/* TAB 8: SETTING KONEKSI API SUPABASE, PANDUAN & SKEMA SQL */}
        {activeTab === 'architecture' && (
          <SupabaseIntegrationPanel authFetch={authFetch} onToast={showToast} />
        )}
      </main>

      {/* Modals */}
      {showQuestionEditor && activeExam && (
        <QuestionEditorModal
          examId={activeExam.id}
          initialQuestion={editingQuestion}
          onClose={() => setShowQuestionEditor(false)}
          onSave={handleSaveQuestion}
        />
      )}

      {showQuestionImporter && activeExam && (
        <QuestionImporterModal
          examId={activeExam.id}
          onClose={() => setShowQuestionImporter(false)}
          onImportConfirm={handleBulkImportQuestions}
        />
      )}

      {/* Modal Detail Log Pelanggaran */}
      {selectedViolationSession && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-amber-400">
                <ShieldAlert className="h-5 w-5" />
                <h3 className="text-base font-bold text-white">
                  Log Pelanggaran: {selectedViolationSession.studentName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedViolationSession(null)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-2">
              {selectedViolationSession.violationLogs.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">
                  Tidak ada pelanggaran tercatat pada sesi ini.
                </p>
              ) : (
                selectedViolationSession.violationLogs.map((v) => (
                  <div
                    key={v.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-slate-800 bg-[#090D16] p-3 text-xs"
                  >
                    <div className="flex items-start gap-2 text-slate-200">
                      <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                      <span>{v.message}</span>
                    </div>
                    <span className="font-mono text-slate-500 shrink-0 tabular-nums">
                      {new Date(v.timestamp).toLocaleTimeString('id-ID')}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Print-Ready Kartu Peserta Modal */}
      {showCardPreview && school && activeExam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 overflow-y-auto">
          <div className="w-full max-w-4xl rounded-2xl border border-slate-800 bg-white text-slate-900 p-6 sm:p-8 space-y-6 max-h-[92vh] overflow-y-auto">
            <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Pratinjau Cetak Kartu Peserta ({filteredStudents.length} Kartu)
                </h3>
                <p className="text-xs text-slate-500">
                  {studentCardFilterSuffix
                    ? `Filter aktif: ${studentCardFilterSuffix.replace(/_/g, ' · ')}`
                    : 'Menampilkan seluruh peserta terdaftar'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    void exportStudentCardsPdf(
                      school,
                      activeExam,
                      filteredStudents,
                      studentCardFilterSuffix
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  Unduh PDF
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
                >
                  <Printer className="h-3.5 w-3.5" />
                  Cetak Sekarang
                </button>
                <button
                  type="button"
                  onClick={() => setShowCardPreview(false)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
                >
                  Tutup
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredStudents.map((st) => {
                const qrPayload = `DTSHOOL|NIS:${st.nis}|KODE:${st.accessCode}|KELAS:${st.className}|RUANG:${st.room}|TOKEN:${activeExam.token}`;
                return (
                  <div
                    key={st.id}
                    className="rounded-xl border border-slate-300 overflow-hidden bg-white"
                  >
                    <div className="bg-slate-900 text-white px-4 py-2.5 flex items-center gap-3">
                      {school.logoUrl && (
                        <img
                          src={school.logoUrl}
                          alt={`Logo ${school.name}`}
                          referrerPolicy="no-referrer"
                          className="h-8 w-8 rounded-md object-contain bg-white p-0.5 shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold tracking-wide">
                          KARTU PESERTA ASESMEN DTShool
                        </p>
                        <p className="text-[11px] text-slate-300 truncate">
                          {school.name} · TA {school.academicYear}
                        </p>
                      </div>
                    </div>
                    <div className="p-4 flex items-center justify-between gap-3">
                      <div className="flex-1 min-w-0 text-xs space-y-1.5">
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Nama</span>
                          <span className="font-bold text-slate-900 truncate">{st.name}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">NIS / ID</span>
                          <span className="font-mono font-bold text-slate-900">{st.nis}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Kelas</span>
                          <span className="text-slate-800">{st.className}</span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-500">Ruang / Kursi</span>
                          <span className="text-slate-800 truncate">
                            {st.room} / No. {st.seatNumber}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2 border-t border-slate-200 pt-1.5 mt-1.5">
                          <span className="text-slate-500">Kode · Token</span>
                          <span className="font-mono font-bold text-slate-900">
                            {st.accessCode} · {activeExam.token}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-col items-center shrink-0">
                        <StudentCardQr payload={qrPayload} />
                        <span className="text-[10px] text-slate-400 mt-1">QR Verifikasi</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  FileSpreadsheet,
  FolderSearch,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  Table2,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  createDtshoolSpreadsheet,
  extractSpreadsheetId,
  fetchSpreadsheetMetadata,
  listUserSpreadsheets,
  migrateAllToGoogleSheets,
  readSheetPreview,
  type DriveSpreadsheetItem,
  type SheetMigrationReport,
  type SpreadsheetMetadata,
} from '../lib/google/sheetsSync';
import {
  getCurrentGoogleWorkspaceUser,
  getGoogleWorkspaceAccessToken,
  initGoogleWorkspaceAuth,
  logoutGoogleWorkspace,
  signInGoogleWorkspace,
} from '../lib/google/workspaceAuth';
import type {
  ExamSchedule,
  ExamSession,
  GoogleSheetsIntegrationConfig,
  GoogleSheetsTabMapping,
  Question,
  SchoolProfile,
  Student,
} from '../types/cbt';

interface GoogleSheetsIntegrationPanelProps {
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onToast: (msg: string) => void;
  school: SchoolProfile | null;
  students: Student[];
  exams: ExamSchedule[];
  questions: Question[];
  sessions: ExamSession[];
}

const DEFAULT_TABS: GoogleSheetsTabMapping = {
  schoolTab: 'Profil_Lembaga',
  studentsTab: 'Peserta',
  questionsTab: 'Bank_Soal',
  examsTab: 'Jadwal_Ujian',
  recapTab: 'Rekap_Nilai',
};

const MIGRATION_STEPS = [
  {
    step: 'Tahap 1',
    title: 'Login Akun Google Pengelola (Admin)',
    detail:
      'Klik tombol "Sign in with Google" pada panel integrasi ini dan pilih akun Google Workspace / Gmail sekolah atau madrasah yang memiliki akses ke Google Drive dan Google Sheets.',
  },
  {
    step: 'Tahap 2',
    title: 'Siapkan atau Pilih Spreadsheet Tujuan',
    detail:
      'Anda dapat langsung klik "Buat Spreadsheet Baru DTShool" untuk membuat file database otomatis dengan 5 tab terstruktur, atau pilih file spreadsheet yang sudah ada dari Google Drive / tempel URL Google Sheet Anda.',
  },
  {
    step: 'Tahap 3',
    title: 'Sesuaikan Pemetaan Nama Tab Sheet',
    detail:
      'Klik "Uji Koneksi & Baca Tab" untuk membaca daftar tab aktual di spreadsheet. Atur nama tab untuk Profil Lembaga, Peserta, Bank Soal, Jadwal Ujian, dan Rekap Nilai bila diperlukan, lalu klik "Simpan Pengaturan Koneksi".',
  },
  {
    step: 'Tahap 4',
    title: 'Migrasi & Sinkronkan Data Awal',
    detail:
      'Klik "Migrasi & Sinkronkan ke Google Sheet", tinjau rincian jumlah baris dan tab tujuan pada dialog konfirmasi, lalu konfirmasi untuk menulis seluruh data DTShool langsung ke Google Sheets.',
  },
  {
    step: 'Tahap 5',
    title: 'Verifikasi Live Isi Database di Tab Pratinjau',
    detail:
      'Gunakan fitur "Pratinjau Isi Tab Google Sheet" di bawah untuk membaca baris data secara langsung dari spreadsheet, atau klik tautan "Buka di Google Sheets" untuk mengecek hasil migrasi.',
  },
  {
    step: 'Tahap 6',
    title: 'Pembaruan Berkala Setelah Ujian Berjalan',
    detail:
      'Setiap kali ada penambahan soal/peserta baru atau setelah siswa menyelesaikan ujian, cukup buka menu ini dan klik "Migrasi & Sinkronkan ke Google Sheet" untuk memperbarui rekap nilai terbaru.',
  },
];

type PendingConfirmAction =
  | { type: 'create_spreadsheet' }
  | { type: 'migrate_all'; targetSpreadsheetId: string; targetTitle: string }
  | { type: 'disconnect' };

export const GoogleSheetsIntegrationPanel: React.FC<GoogleSheetsIntegrationPanelProps> = ({
  authFetch,
  onToast,
  school,
  students,
  exams,
  questions,
  sessions,
}) => {
  const [googleUser, setGoogleUser] = useState<User | null>(() => getCurrentGoogleWorkspaceUser());
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    getGoogleWorkspaceAccessToken()
  );
  const [needsAuth, setNeedsAuth] = useState<boolean>(() => !getGoogleWorkspaceAccessToken());
  const [signingIn, setSigningIn] = useState(false);

  const [config, setConfig] = useState<GoogleSheetsIntegrationConfig | null>(null);
  const [sheetInput, setSheetInput] = useState('');
  const [tabs, setTabs] = useState<GoogleSheetsTabMapping>(DEFAULT_TABS);

  const [driveFiles, setDriveFiles] = useState<DriveSpreadsheetItem[]>([]);
  const [loadingDrive, setLoadingDrive] = useState(false);
  const [metadata, setMetadata] = useState<SpreadsheetMetadata | null>(null);
  const [testingConn, setTestingConn] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [creatingSheet, setCreatingSheet] = useState(false);

  const [previewTab, setPreviewTab] = useState('');
  const [previewRows, setPreviewRows] = useState<string[][]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [migrationReport, setMigrationReport] = useState<SheetMigrationReport | null>(null);
  const [confirmAction, setConfirmAction] = useState<PendingConfirmAction | null>(null);

  useEffect(() => {
    const unsubscribe = initGoogleWorkspaceAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
        setNeedsAuth(false);
      },
      () => {
        setGoogleUser(null);
        setAccessToken(null);
        setNeedsAuth(true);
      }
    );
    return unsubscribe;
  }, []);

  const loadSavedConfig = useCallback(async () => {
    const res = await authFetch('/api/admin/google-sheets/config');
    if (res.ok) {
      const data = (await res.json()) as { config: GoogleSheetsIntegrationConfig };
      setConfig(data.config);
      if (data.config.spreadsheetUrl || data.config.spreadsheetId) {
        setSheetInput(data.config.spreadsheetUrl || data.config.spreadsheetId);
      }
      if (data.config.tabs) {
        setTabs(data.config.tabs);
      }
    }
  }, [authFetch]);

  useEffect(() => {
    void loadSavedConfig();
  }, [loadSavedConfig]);

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setSigningIn(true);
    try {
      const res = await signInGoogleWorkspace();
      setGoogleUser(res.user);
      setAccessToken(res.accessToken);
      setNeedsAuth(false);
      onToast(`Terhubung dengan akun Google ${res.user.email ?? ''}.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Gagal masuk dengan Google. Pastikan pop-up browser diizinkan.'
      );
    } finally {
      setSigningIn(false);
    }
  };

  const handleGoogleLogout = async () => {
    await logoutGoogleWorkspace();
    setGoogleUser(null);
    setAccessToken(null);
    setNeedsAuth(true);
    setDriveFiles([]);
    setMetadata(null);
    setPreviewRows([]);
    onToast('Sesi akun Google Sheets diputuskan.');
  };

  const handleLoadDriveFiles = async () => {
    if (!accessToken) {
      setNeedsAuth(true);
      setErrorMsg('Silakan login dengan akun Google terlebih dahulu.');
      return;
    }
    setErrorMsg(null);
    setLoadingDrive(true);
    try {
      const files = await listUserSpreadsheets(accessToken);
      setDriveFiles(files);
      if (files.length === 0) {
        onToast('Tidak ditemukan file Google Sheet di Google Drive Anda.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memuat daftar Google Sheets.');
    } finally {
      setLoadingDrive(false);
    }
  };

  const handleTestMetadata = async (idOverride?: string) => {
    if (!accessToken) {
      setNeedsAuth(true);
      setErrorMsg('Silakan login dengan akun Google terlebih dahulu.');
      return;
    }
    const targetId = idOverride ?? extractSpreadsheetId(sheetInput);
    if (!targetId) {
      setErrorMsg('Masukkan URL Google Sheet atau Spreadsheet ID yang valid.');
      return;
    }
    setErrorMsg(null);
    setTestingConn(true);
    try {
      const meta = await fetchSpreadsheetMetadata(accessToken, targetId);
      setMetadata(meta);
      setSheetInput(meta.spreadsheetUrl);
      if (!previewTab && meta.sheets.length > 0) {
        setPreviewTab(meta.sheets[0].title);
      }
      onToast(`Terhubung ke spreadsheet "${meta.title}" (${meta.sheets.length} tab ditemukan).`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Gagal membaca metadata spreadsheet Google Sheet.'
      );
    } finally {
      setTestingConn(false);
    }
  };

  const persistConfigToServer = async (
    spreadsheetId: string,
    spreadsheetTitle: string,
    spreadsheetUrl: string,
    lastSyncedAt?: string | null
  ) => {
    const res = await authFetch('/api/admin/google-sheets/config', {
      method: 'PUT',
      body: JSON.stringify({
        spreadsheetId,
        spreadsheetTitle,
        spreadsheetUrl,
        tabs,
        lastSyncedAt,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Gagal menyimpan pengaturan Google Sheets di server.');
    }
    setConfig(data.config);
    return data.config as GoogleSheetsIntegrationConfig;
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const id = extractSpreadsheetId(sheetInput);
    if (!id) {
      setErrorMsg('Masukkan URL Google Sheet atau Spreadsheet ID yang valid sebelum menyimpan.');
      return;
    }
    setSavingConfig(true);
    try {
      let title = metadata?.spreadsheetId === id ? metadata.title : config?.spreadsheetTitle || '';
      let url =
        metadata?.spreadsheetId === id
          ? metadata.spreadsheetUrl
          : `https://docs.google.com/spreadsheets/d/${id}/edit`;

      if (accessToken && (!title || metadata?.spreadsheetId !== id)) {
        const meta = await fetchSpreadsheetMetadata(accessToken, id);
        setMetadata(meta);
        title = meta.title;
        url = meta.spreadsheetUrl;
      }

      await persistConfigToServer(id, title || `Spreadsheet (${id.slice(0, 8)}...)`, url);
      onToast('Pengaturan koneksi Google Sheet berhasil disimpan.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSavingConfig(false);
    }
  };

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    const action = confirmAction;
    setConfirmAction(null);
    setErrorMsg(null);

    if (action.type === 'disconnect') {
      const res = await authFetch('/api/admin/google-sheets/config', { method: 'DELETE' });
      if (res.ok) {
        const data = (await res.json()) as { config: GoogleSheetsIntegrationConfig };
        setConfig(data.config);
        setSheetInput('');
        setMetadata(null);
        setMigrationReport(null);
        setPreviewRows([]);
        onToast('Konfigurasi koneksi Google Sheet telah diputuskan.');
      }
      return;
    }

    if (!accessToken) {
      setNeedsAuth(true);
      setErrorMsg('Sesi Google Anda belum aktif. Silakan klik "Sign in with Google" terlebih dahulu.');
      return;
    }

    if (action.type === 'create_spreadsheet') {
      setCreatingSheet(true);
      try {
        const created = await createDtshoolSpreadsheet(
          accessToken,
          school?.name ?? 'DTShool',
          tabs
        );
        setMetadata(created);
        setSheetInput(created.spreadsheetUrl);
        setPreviewTab(created.sheets[0]?.title ?? tabs.schoolTab);
        await persistConfigToServer(created.spreadsheetId, created.title, created.spreadsheetUrl);
        onToast(`Spreadsheet baru "${created.title}" berhasil dibuat & dihubungkan.`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Gagal membuat spreadsheet baru.');
      } finally {
        setCreatingSheet(false);
      }
      return;
    }

    if (action.type === 'migrate_all') {
      if (!school) {
        setErrorMsg('Data profil lembaga belum termuat.');
        return;
      }
      setMigrating(true);
      try {
        const report = await migrateAllToGoogleSheets(
          accessToken,
          action.targetSpreadsheetId,
          tabs,
          { school, students, exams, questions, sessions }
        );
        setMigrationReport(report);
        await persistConfigToServer(
          report.spreadsheetId,
          report.spreadsheetTitle,
          report.spreadsheetUrl,
          report.syncedAt
        );
        const refreshedMeta = await fetchSpreadsheetMetadata(accessToken, report.spreadsheetId);
        setMetadata(refreshedMeta);
        setPreviewTab(tabs.recapTab);
        onToast(`Migrasi data ke Google Sheet "${report.spreadsheetTitle}" berhasil.`);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Gagal melakukan migrasi data ke Google Sheet.'
        );
      } finally {
        setMigrating(false);
      }
    }
  };

  const handleLoadPreview = async () => {
    if (!accessToken) {
      setNeedsAuth(true);
      return;
    }
    const targetId = extractSpreadsheetId(sheetInput) ?? config?.spreadsheetId;
    if (!targetId || !previewTab) {
      setErrorMsg('Pilih spreadsheet dan nama tab terlebih dahulu untuk pratinjau.');
      return;
    }
    setErrorMsg(null);
    setLoadingPreview(true);
    try {
      const rows = await readSheetPreview(accessToken, targetId, previewTab);
      setPreviewRows(rows);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca isi tab Google Sheet.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const currentSpreadsheetId = extractSpreadsheetId(sheetInput) || config?.spreadsheetId || '';
  const safeExternalUrl =
    (metadata?.spreadsheetUrl || config?.spreadsheetUrl || '').startsWith(
      'https://docs.google.com/spreadsheets/'
    )
      ? metadata?.spreadsheetUrl || config?.spreadsheetUrl || ''
      : '';

  return (
    <div className="space-y-6">
      {/* 1. Autentikasi Akun Google & Pengaturan Koneksi Google Sheet */}
      <section className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-emerald-400" />
              <h3 className="text-base font-bold text-white">
                Setting Koneksi & Migrasi Database Google Sheets
              </h3>
            </div>
            <p className="text-xs text-slate-400">
              Hubungkan DTShool langsung ke Google Sheets untuk migrasi, sinkronisasi 5 tabel database, dan pemantauan spreadsheet real-time.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!needsAuth && accessToken && googleUser ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2 text-xs">
                <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold text-emerald-200 truncate max-w-[200px]">
                    {googleUser.email || googleUser.displayName || 'Akun Google Terhubung'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleGoogleLogout()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#090D16] px-2.5 py-1 text-[11px] text-slate-300 hover:text-white"
                >
                  <LogOut className="h-3 w-3" />
                  Keluar
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleGoogleLogin()}
                className="gsi-material-button inline-flex items-center gap-3 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 shadow-sm hover:bg-slate-50 transition-colors disabled:opacity-60"
              >
                <span className="h-4 w-4 shrink-0">
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    style={{ display: 'block' }}
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                </span>
                <span>{signingIn ? 'Menghubungkan...' : 'Sign in with Google'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Pilih atau Buat Spreadsheet */}
        <form onSubmit={handleSaveConfig} className="space-y-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-300">
                URL Google Sheet atau Spreadsheet ID Tujuan
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!accessToken || loadingDrive}
                  onClick={() => void handleLoadDriveFiles()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#090D16] px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-cyan-500/50 disabled:opacity-40"
                >
                  {loadingDrive ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <FolderSearch className="h-3 w-3 text-cyan-400" />
                  )}
                  Pilih dari Google Drive
                </button>
                <button
                  type="button"
                  disabled={!accessToken || creatingSheet}
                  onClick={() => setConfirmAction({ type: 'create_spreadsheet' })}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40"
                >
                  {creatingSheet ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Plus className="h-3 w-3" />
                  )}
                  Buat Spreadsheet Baru DTShool
                </button>
              </div>
            </div>

            <input
              type="text"
              value={sheetInput}
              onChange={(e) => setSheetInput(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit"
              className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-xs font-mono text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />

            {driveFiles.length > 0 && (
              <div className="rounded-xl border border-slate-800 bg-[#090D16] p-3 space-y-2">
                <p className="text-[11px] font-semibold text-slate-300">
                  Spreadsheet di Google Drive Anda ({driveFiles.length} terbaru):
                </p>
                <select
                  value={currentSpreadsheetId}
                  onChange={(e) => {
                    const selected = driveFiles.find((f) => f.id === e.target.value);
                    if (selected) {
                      setSheetInput(
                        selected.webViewLink ||
                          `https://docs.google.com/spreadsheets/d/${selected.id}/edit`
                      );
                      void handleTestMetadata(selected.id);
                    }
                  }}
                  className="w-full rounded-xl border border-slate-700 bg-[#111827] px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                >
                  <option value="">-- Pilih file Google Sheet --</option>
                  {driveFiles.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} ({f.id.slice(0, 10)}...)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Pemetaan Nama Tab Sheet */}
          <div className="space-y-2 pt-1">
            <p className="text-xs font-semibold text-slate-300">
              Pemetaan Nama Tab Worksheet (Otomatis dibuat jika belum ada saat migrasi)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Tab Profil Lembaga</label>
                <input
                  type="text"
                  value={tabs.schoolTab}
                  onChange={(e) => setTabs({ ...tabs, schoolTab: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Tab Data Peserta</label>
                <input
                  type="text"
                  value={tabs.studentsTab}
                  onChange={(e) => setTabs({ ...tabs, studentsTab: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Tab Bank Soal</label>
                <input
                  type="text"
                  value={tabs.questionsTab}
                  onChange={(e) => setTabs({ ...tabs, questionsTab: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Tab Jadwal Ujian</label>
                <input
                  type="text"
                  value={tabs.examsTab}
                  onChange={(e) => setTabs({ ...tabs, examsTab: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Tab Rekap Nilai</label>
                <input
                  type="text"
                  value={tabs.recapTab}
                  onChange={(e) => setTabs({ ...tabs, recapTab: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs font-mono text-white"
                />
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200">
              <XCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={savingConfig || !currentSpreadsheetId}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
            >
              {savingConfig ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <KeyRound className="h-3.5 w-3.5" />
              )}
              Simpan Pengaturan Koneksi
            </button>

            <button
              type="button"
              disabled={testingConn || !accessToken || !currentSpreadsheetId}
              onClick={() => void handleTestMetadata()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#090D16] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-cyan-500/50 hover:text-white disabled:opacity-40"
            >
              {testingConn ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 text-cyan-400" />
              )}
              Uji Koneksi & Baca Tab
            </button>

            <button
              type="button"
              disabled={migrating || !accessToken || !currentSpreadsheetId}
              onClick={() =>
                setConfirmAction({
                  type: 'migrate_all',
                  targetSpreadsheetId: currentSpreadsheetId,
                  targetTitle:
                    metadata?.title ||
                    config?.spreadsheetTitle ||
                    `Spreadsheet (${currentSpreadsheetId.slice(0, 8)}...)`,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
            >
              {migrating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CloudUpload className="h-3.5 w-3.5" />
              )}
              Migrasi & Sinkronkan ke Google Sheet
            </button>

            {safeExternalUrl && (
              <a
                href={safeExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-xs font-semibold text-cyan-300 hover:border-cyan-500/50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka Google Sheet
              </a>
            )}

            {config?.spreadsheetId && (
              <button
                type="button"
                onClick={() => setConfirmAction({ type: 'disconnect' })}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Putus Koneksi
              </button>
            )}
          </div>
        </form>

        {/* Status Koneksi Tersimpan & Daftar Tab Aktual */}
        {(config?.spreadsheetId || metadata) && (
          <div className="rounded-xl border border-slate-800 bg-[#090D16] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-emerald-400 shrink-0" />
                <p className="text-xs font-semibold text-white">
                  Terhubung ke: {metadata?.title || config?.spreadsheetTitle}
                </p>
              </div>
              {config?.lastSyncedAt && (
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  Terakhir migrasi: {new Date(config.lastSyncedAt).toLocaleString('id-ID')}
                </span>
              )}
            </div>

            {metadata && metadata.sheets.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] text-slate-400">
                  Tab terdeteksi di Google Sheet ({metadata.sheets.length} tab):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {metadata.sheets.map((sh) => (
                    <button
                      key={sh.sheetId}
                      type="button"
                      onClick={() => setPreviewTab(sh.title)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-mono transition-colors ${
                        previewTab === sh.title
                          ? 'border-cyan-400 bg-cyan-500/15 text-cyan-300 font-semibold'
                          : 'border-slate-700 bg-[#111827] text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {sh.title}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Laporan Migrasi Berhasil */}
        {migrationReport && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <p className="text-xs font-semibold">
                  Migrasi ke "{migrationReport.spreadsheetTitle}" selesai.
                </p>
              </div>
              <span className="text-[11px] font-mono text-emerald-200/80 tabular-nums">
                {new Date(migrationReport.syncedAt).toLocaleString('id-ID')}
              </span>
            </div>
            <p className="text-[11px] font-mono text-emerald-200/90 tabular-nums">
              Profil: {migrationReport.counts.schoolRows} baris · Peserta:{' '}
              {migrationReport.counts.studentRows} · Bank Soal:{' '}
              {migrationReport.counts.questionRows} · Jadwal: {migrationReport.counts.examRows} ·
              Rekap Nilai: {migrationReport.counts.recapRows}
            </p>
          </div>
        )}
      </section>

      {/* 2. Pratinjau Langsung Isi Tab Google Sheet */}
      {accessToken && currentSpreadsheetId && (
        <section className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Table2 className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-bold text-white">
                Pratinjau Live Isi Tab Google Sheet
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={previewTab}
                onChange={(e) => setPreviewTab(e.target.value)}
                className="rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs font-mono text-white"
              >
                <option value="">-- Pilih Tab --</option>
                {(metadata?.sheets ?? []).map((sh) => (
                  <option key={sh.sheetId} value={sh.title}>
                    {sh.title}
                  </option>
                ))}
                {!metadata &&
                  Object.values(tabs).map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                disabled={loadingPreview || !previewTab}
                onClick={() => void handleLoadPreview()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#090D16] px-3.5 py-2 text-xs font-semibold text-cyan-300 hover:border-cyan-500/50 disabled:opacity-40"
              >
                {loadingPreview ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5" />
                )}
                Baca Isi Tab
              </button>
            </div>
          </div>

          {previewRows.length > 0 ? (
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 bg-[#090D16] text-slate-300">
                    {previewRows[0].map((col, i) => (
                      <th key={i} className="py-2.5 px-3 font-semibold whitespace-nowrap">
                        {col || `Kolom ${i + 1}`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {previewRows.slice(1).map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-slate-900/40">
                      {previewRows[0].map((_, cIdx) => (
                        <td
                          key={cIdx}
                          className="py-2 px-3 text-slate-300 max-w-[220px] truncate"
                          title={row[cIdx] ?? ''}
                        >
                          {row[cIdx] ?? ''}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Pilih tab lalu klik &ldquo;Baca Isi Tab&rdquo; untuk memverifikasi isi data langsung dari Google Sheets.
            </p>
          )}
        </section>
      )}

      {/* 3. Panduan Lengkap Tahap Demi Tahap Migrasi & Koneksi Google Sheet */}
      <section className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4">
        <div>
          <h3 className="text-base font-bold text-white">
            Panduan Lengkap Migrasi Konfigurasi & Koneksi Langsung ke Google Sheets
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Ikuti 6 tahapan terstruktur berikut untuk menghubungkan akun Google sekolah/madrasah dan memigrasikan data asesmen ke Google Sheets.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {MIGRATION_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-slate-800 bg-[#090D16] p-4 space-y-1.5"
            >
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-mono font-bold text-emerald-300">
                  {item.step}
                </span>
                <h4 className="text-xs font-bold text-white">{item.title}</h4>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Dialog Konfirmasi Wajib Sebelum Mutasi/Menulis ke Google Sheets */}
      {confirmAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#111827] p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-bold text-white">
                  {confirmAction.type === 'create_spreadsheet'
                    ? 'Buat Spreadsheet Baru di Google Drive?'
                    : confirmAction.type === 'disconnect'
                      ? 'Putus Koneksi Google Sheet?'
                      : 'Konfirmasi Migrasi & Perbarui Google Sheet'}
                </h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {confirmAction.type === 'create_spreadsheet' &&
                    `Aplikasi akan membuat file Google Spreadsheet baru di Google Drive Anda dengan 5 tab (${tabs.schoolTab}, ${tabs.studentsTab}, ${tabs.questionsTab}, ${tabs.examsTab}, ${tabs.recapTab}).`}
                  {confirmAction.type === 'disconnect' &&
                    'Pengaturan tautan Spreadsheet ID pada server akan dihapus. File asli di Google Drive Anda tetap aman dan tidak dihapus.'}
                  {confirmAction.type === 'migrate_all' &&
                    `Operasi ini akan menghapus dan menimpa isi pada 5 tab di spreadsheet "${confirmAction.targetTitle}" dengan data terbaru DTShool: ${students.length} peserta, ${questions.length} butir soal, ${exams.length} jadwal ujian, dan ${sessions.length} baris rekap nilai.`}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedAction()}
                className={`rounded-xl px-4 py-2 text-xs font-semibold ${
                  confirmAction.type === 'disconnect'
                    ? 'bg-rose-500 text-white hover:bg-rose-400'
                    : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                }`}
              >
                {confirmAction.type === 'create_spreadsheet'
                  ? 'Ya, Buat Spreadsheet'
                  : confirmAction.type === 'disconnect'
                    ? 'Ya, Putus Koneksi'
                    : 'Ya, Migrasi & Perbarui Sheet'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

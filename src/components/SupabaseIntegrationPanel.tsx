import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Loader2,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { NEXTJS_FOLDER_TREE, SUPABASE_SQL_SCHEMA } from '../lib/supabase/blueprint';
import type {
  SupabaseConfigPublic,
  SupabaseSyncReport,
  SupabaseTestResult,
} from '../types/cbt';

interface SupabaseIntegrationPanelProps {
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onToast: (msg: string) => void;
}

const SETUP_STEPS = [
  {
    step: 'Tahap 1',
    title: 'Buat Project Baru di Supabase',
    detail:
      'Masuk ke supabase.com/dashboard, klik "New Project", pilih Organization, isi nama project (misalnya dtshool-cbt), buat Database Password yang kuat, lalu pilih region terdekat seperti Southeast Asia (Singapore).',
  },
  {
    step: 'Tahap 2',
    title: 'Eksekusi Skema SQL di SQL Editor',
    detail:
      'Buka menu SQL Editor -> New Query pada dashboard Supabase. Klik tombol "Salin SQL" di bawah, tempelkan seluruh script DDL, lalu klik Run untuk membuat 6 tabel inti, indeks konkurensi tinggi, kebijakan RLS, dan fungsi RPC sync_exam_progress.',
  },
  {
    step: 'Tahap 3',
    title: 'Siapkan Storage Bucket Aset Soal (Opsional)',
    detail:
      'Buka menu Storage -> New Bucket, beri nama "question-assets". Aktifkan Public Bucket apabila gambar ilustrasi soal atau logo sekolah akan diakses langsung oleh browser peserta ujian.',
  },
  {
    step: 'Tahap 4',
    title: 'Ambil Project URL dan API Keys',
    detail:
      'Buka Project Settings -> API (atau Data API & API Keys). Salin Project URL (https://xxxx.supabase.co), kunci Anon/Publishable, serta kunci Service Role/Secret (klik Reveal) untuk sinkronisasi server-side.',
  },
  {
    step: 'Tahap 5',
    title: 'Hubungkan via Form Admin atau Environment Secrets',
    detail:
      'Tempel kredensial pada Form Setting Koneksi API di atas untuk langsung menguji dan memakai koneksi. Untuk persistensi permanen pasca-restart server/deploy, simpan juga SUPABASE_URL, SUPABASE_ANON_KEY, dan SUPABASE_SERVICE_ROLE_KEY di menu Secrets / Environment Variables.',
  },
  {
    step: 'Tahap 6',
    title: 'Uji Koneksi & Sinkronisasi Awal Data',
    detail:
      'Klik "Uji Koneksi & Cek Tabel" sampai seluruh 6 tabel terdeteksi siap. Selanjutnya klik "Sinkronkan Data Sekarang" untuk mengunggah profil lembaga, peserta, bank soal, jadwal, dan sesi ujian ke PostgreSQL Supabase.',
  },
];

export const SupabaseIntegrationPanel: React.FC<SupabaseIntegrationPanelProps> = ({
  authFetch,
  onToast,
}) => {
  const [config, setConfig] = useState<SupabaseConfigPublic | null>(null);
  const [url, setUrl] = useState('');
  const [anonKey, setAnonKey] = useState('');
  const [serviceRoleKey, setServiceRoleKey] = useState('');
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);
  const [showAnon, setShowAnon] = useState(false);
  const [showServiceKey, setShowServiceKey] = useState(false);

  const [loadingConfig, setLoadingConfig] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<SupabaseTestResult | null>(null);
  const [syncReport, setSyncReport] = useState<SupabaseSyncReport | null>(null);

  const loadConfig = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const res = await authFetch('/api/admin/supabase/config');
      if (res.ok) {
        const data = (await res.json()) as { config: SupabaseConfigPublic };
        setConfig(data.config);
        setUrl(data.config.url || '');
        setAnonKey(data.config.anonKey || '');
        setAutoSyncEnabled(data.config.autoSyncEnabled);
        if (data.config.lastTestResult) {
          setTestResult(data.config.lastTestResult);
        }
      }
    } finally {
      setLoadingConfig(false);
    }
  }, [authFetch]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const res = await authFetch('/api/admin/supabase/config', {
        method: 'PUT',
        body: JSON.stringify({
          url,
          anonKey,
          serviceRoleKey: serviceRoleKey.trim() || undefined,
          autoSyncEnabled,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || 'Gagal menyimpan konfigurasi Supabase.');
        return;
      }
      setConfig(data.config);
      setServiceRoleKey('');
      onToast('Pengaturan koneksi API Supabase berhasil disimpan di server.');
    } catch {
      setErrorMsg('Gagal menghubungi server saat menyimpan pengaturan.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setErrorMsg(null);
    setTesting(true);
    try {
      const res = await authFetch('/api/admin/supabase/test', {
        method: 'POST',
        body: JSON.stringify({
          url: url.trim() || undefined,
          anonKey: anonKey.trim() || undefined,
          serviceRoleKey: serviceRoleKey.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        result?: SupabaseTestResult;
        config?: SupabaseConfigPublic;
        error?: string;
      };
      if (!res.ok || !data.result) {
        setErrorMsg(data.error || 'Gagal menguji koneksi Supabase.');
        return;
      }
      setTestResult(data.result);
      if (data.config) setConfig(data.config);
      onToast(
        data.result.ok
          ? 'Koneksi Supabase berhasil diverifikasi.'
          : 'Pengujian koneksi selesai dengan catatan.'
      );
    } catch {
      setErrorMsg('Gagal menghubungi server untuk uji koneksi.');
    } finally {
      setTesting(false);
    }
  };

  const handleSyncAll = async () => {
    setErrorMsg(null);
    setSyncing(true);
    try {
      const res = await authFetch('/api/admin/supabase/sync-all', {
        method: 'POST',
      });
      const data = (await res.json()) as {
        report?: SupabaseSyncReport;
        config?: SupabaseConfigPublic;
        error?: string;
      };
      if (!res.ok || !data.report) {
        setErrorMsg(data.error || 'Gagal menyinkronkan data ke Supabase.');
        return;
      }
      setSyncReport(data.report);
      if (data.config) setConfig(data.config);
      onToast('Seluruh data DTShool berhasil disinkronkan ke database Supabase.');
    } catch {
      setErrorMsg('Gagal menghubungi server saat menyinkronkan data.');
    } finally {
      setSyncing(false);
    }
  };

  const handleClearRuntime = async () => {
    setErrorMsg(null);
    const res = await authFetch('/api/admin/supabase/config', { method: 'DELETE' });
    if (res.ok) {
      const data = (await res.json()) as { config: SupabaseConfigPublic };
      setConfig(data.config);
      setUrl(data.config.url || '');
      setAnonKey(data.config.anonKey || '');
      setServiceRoleKey('');
      setTestResult(null);
      setSyncReport(null);
      onToast('Konfigurasi runtime Supabase dibersihkan.');
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Setting Koneksi API Supabase */}
      <section className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <PlugZap className="h-5 w-5 text-cyan-400" />
              <h3 className="text-base font-bold text-white">
                Setting Koneksi API Supabase (Integrasi Langsung)
              </h3>
            </div>
            <p className="text-xs text-slate-400">
              Hubungkan DTShool langsung ke PostgreSQL Supabase Anda untuk uji tabel, sinkronisasi data, dan auto-mirror real-time.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {loadingConfig ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#090D16] px-3 py-1.5 text-xs text-slate-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Memuat status...
              </span>
            ) : config?.source === 'env' ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                Aktif via Environment Secrets
              </span>
            ) : config?.source === 'runtime' ? (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-300">
                <Link2 className="h-3.5 w-3.5" />
                Terkonfigurasi (Memori Server Aktif)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300">
                <Database className="h-3.5 w-3.5" />
                Belum Terhubung ke Supabase
              </span>
            )}
          </div>
        </div>

        <form onSubmit={handleSaveConfig} className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="lg:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Supabase Project URL <span className="text-rose-400">*</span>
              </label>
              <input
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://nama-project-anda.supabase.co"
                className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-xs font-mono text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Anon / Publishable Key
              </label>
              <div className="relative">
                <input
                  type={showAnon ? 'text' : 'password'}
                  value={anonKey}
                  onChange={(e) => setAnonKey(e.target.value)}
                  placeholder="Tempel Anon / Publishable Key dari Project Settings"
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] pl-3.5 pr-10 py-2.5 text-xs font-mono text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowAnon((v) => !v)}
                  title={showAnon ? 'Sembunyikan' : 'Tampilkan'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  {showAnon ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Service Role / Secret Key{' '}
                <span className="text-slate-500 font-normal">(Disarankan untuk Auto Sync)</span>
              </label>
              <div className="relative">
                <input
                  type={showServiceKey ? 'text' : 'password'}
                  value={serviceRoleKey}
                  onChange={(e) => setServiceRoleKey(e.target.value)}
                  placeholder={
                    config?.hasServiceRoleKey
                      ? `Tersimpan (${config.serviceRoleKeyMask}) — isi untuk mengganti`
                      : 'Tempel Service Role / Secret Key dari Project Settings'
                  }
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] pl-3.5 pr-10 py-2.5 text-xs font-mono text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowServiceKey((v) => !v)}
                  title={showServiceKey ? 'Sembunyikan' : 'Tampilkan'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  {showServiceKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>

          <label className="flex items-start gap-3 rounded-xl border border-slate-800 bg-[#090D16] p-3.5 cursor-pointer">
            <input
              type="checkbox"
              checked={autoSyncEnabled}
              onChange={(e) => setAutoSyncEnabled(e.target.checked)}
              className="mt-0.5 rounded border-slate-600 accent-cyan-400"
            />
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-white">
                Aktifkan Auto-Mirror Real-Time ke Supabase PostgreSQL
              </p>
              <p className="text-xs text-slate-400">
                Setiap perubahan profil lembaga, peserta, bank soal, jadwal, dan jawaban/nilai peserta otomatis disinkronkan ke Supabase di latar belakang tanpa memperlambat ujian.
              </p>
            </div>
          </label>

          {config?.source === 'runtime' && (
            <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs text-cyan-200 leading-relaxed">
              Kunci rahasia <code className="font-mono text-cyan-100">Service Role Key</code> disimpan aman hanya di memori server sesi aktif (tidak pernah dikirim balik ke browser). Untuk koneksi otomatis permanen setelah restart server, masukkan juga variabel <code className="font-mono">SUPABASE_URL</code>, <code className="font-mono">SUPABASE_ANON_KEY</code>, dan <code className="font-mono">SUPABASE_SERVICE_ROLE_KEY</code> pada panel Secrets.
            </div>
          )}

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200">
              <XCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <KeyRound className="h-3.5 w-3.5" />}
              Simpan Konfigurasi API
            </button>

            <button
              type="button"
              disabled={testing}
              onClick={() => void handleTestConnection()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#090D16] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-cyan-500/50 hover:text-white disabled:opacity-50"
            >
              {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" /> : <RefreshCw className="h-3.5 w-3.5 text-cyan-400" />}
              Uji Koneksi & Cek Tabel
            </button>

            <button
              type="button"
              disabled={syncing || !config?.hasServiceRoleKey}
              onClick={() => void handleSyncAll()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
            >
              {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CloudUpload className="h-3.5 w-3.5" />}
              Sinkronkan Data Sekarang
            </button>

            {config?.source === 'runtime' && (
              <button
                type="button"
                onClick={() => void handleClearRuntime()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Putus Koneksi
              </button>
            )}
          </div>
        </form>

        {/* Hasil Uji Koneksi & Status 6 Tabel */}
        {testResult && (
          <div className="rounded-xl border border-slate-800 bg-[#090D16] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {testResult.ok ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                ) : (
                  <XCircle className="h-4 w-4 text-amber-400 shrink-0" />
                )}
                <p className="text-xs font-semibold text-white">{testResult.message}</p>
              </div>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                Latensi {testResult.latencyMs} ms · {new Date(testResult.testedAt).toLocaleTimeString('id-ID')}
              </span>
            </div>

            {testResult.tables.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {testResult.tables.map((t) => (
                  <div
                    key={t.table}
                    className={`rounded-xl border px-3 py-2.5 text-xs flex items-center justify-between gap-2 ${
                      t.exists
                        ? 'border-emerald-500/30 bg-emerald-500/5'
                        : 'border-rose-500/30 bg-rose-500/5'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-semibold text-slate-200 truncate">{t.table}</p>
                      <p className="text-[11px] text-slate-400 truncate">
                        {t.exists ? (t.error ? t.error : 'Tabel siap') : t.error || 'Belum dibuat'}
                      </p>
                    </div>
                    <span
                      className={`font-mono text-[11px] font-semibold shrink-0 tabular-nums ${
                        t.exists ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {t.exists ? `${t.rowCount ?? 0} baris` : 'Hilang'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Laporan Sinkronisasi */}
        {syncReport && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <p className="text-xs font-semibold">{syncReport.message}</p>
              </div>
              <span className="text-[11px] font-mono text-emerald-200/80 tabular-nums">
                {new Date(syncReport.syncedAt).toLocaleString('id-ID')}
              </span>
            </div>
            <p className="text-[11px] font-mono text-emerald-200/90 tabular-nums">
              Profil: {syncReport.counts.schoolProfiles} · Peserta: {syncReport.counts.students} · Jadwal: {syncReport.counts.exams} · Soal: {syncReport.counts.questions} · Sesi: {syncReport.counts.sessions} · Log Pelanggaran: {syncReport.counts.violationLogs}
            </p>
          </div>
        )}
      </section>

      {/* 2. Panduan Tahap Demi Tahap Konfigurasi & Koneksi Supabase */}
      <section className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4">
        <div>
          <h3 className="text-base font-bold text-white">
            Panduan Lengkap Konfigurasi & Koneksi Langsung ke Supabase
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Ikuti 6 tahapan berikut secara berurutan untuk menyiapkan database cloud Supabase hingga terhubung penuh dengan DTShool.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {SETUP_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-slate-800 bg-[#090D16] p-4 space-y-1.5"
            >
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-cyan-500/15 border border-cyan-500/30 px-2 py-0.5 text-[11px] font-mono font-bold text-cyan-300">
                  {item.step}
                </span>
                <h4 className="text-xs font-bold text-white">{item.title}</h4>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Skema SQL Supabase PostgreSQL */}
      <section className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white">
              Skema Database Supabase PostgreSQL (DDL + RLS + Atomic Sync RPC)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Salin dan jalankan di menu SQL Editor Supabase pada Tahap 2 (dioptimalkan untuk 100+ peserta serentak).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(SUPABASE_SQL_SCHEMA);
                onToast('Skema SQL disalin ke papan klip.');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#090D16] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-500/50"
            >
              <Copy className="h-3.5 w-3.5 text-cyan-400" />
              Salin SQL
            </button>
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([SUPABASE_SQL_SCHEMA], { type: 'text/sql' });
                const urlBlob = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = urlBlob;
                a.download = 'dtshool_supabase_schema.sql';
                a.click();
                URL.revokeObjectURL(urlBlob);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
            >
              <Download className="h-3.5 w-3.5" />
              Unduh .sql
            </button>
          </div>
        </div>
        <pre className="rounded-xl border border-slate-800 bg-[#090D16] p-4 text-xs font-mono text-slate-300 overflow-x-auto max-h-96">
          {SUPABASE_SQL_SCHEMA}
        </pre>
      </section>

      {/* 4. Referensi Struktur Modular Next.js 15 */}
      <section className="rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-3">
        <h3 className="text-base font-bold text-white">Struktur Proyek Modular Next.js 15</h3>
        <pre className="rounded-xl border border-slate-800 bg-[#090D16] p-4 text-xs font-mono text-cyan-200 overflow-x-auto">
          {NEXTJS_FOLDER_TREE}
        </pre>
      </section>
    </div>
  );
};

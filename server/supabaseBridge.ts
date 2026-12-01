import crypto from 'node:crypto';
import net from 'node:net';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  SupabaseConfigPublic,
  SupabaseSyncReport,
  SupabaseTableCheck,
  SupabaseTestResult,
} from '../src/types/cbt.ts';
import { store } from './store.ts';

const CORE_TABLES = [
  'school_profiles',
  'students',
  'exam_schedules',
  'questions',
  'exam_sessions',
  'violation_logs',
] as const;

const SCHOOL_PROFILE_UUID = '00000000-0000-4000-8000-000000000001';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface RuntimeSupabaseSettings {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
  autoSyncEnabled: boolean;
}

const runtimeSettings: RuntimeSupabaseSettings = {
  url: '',
  anonKey: '',
  serviceRoleKey: '',
  autoSyncEnabled: true,
};

let lastTestedAt: string | null = null;
let lastTestResult: SupabaseTestResult | null = null;
let lastSyncedAt: string | null = null;
let syncQueue: Promise<unknown> = Promise.resolve();

function enqueueSupabaseOp<T>(task: () => Promise<T>): Promise<T> {
  const next = syncQueue.then(task, task);
  syncQueue = next.catch(() => undefined);
  return next;
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.localhost')
  ) {
    return true;
  }

  if (net.isIP(lower)) {
    return true;
  }

  // Block explicit IPv4 octal/hex or dotted forms
  if (/^\d+\.\d+\.\d+\.\d+$/.test(lower)) {
    return true;
  }

  return false;
}

export function validateSupabaseUrl(raw: string): { valid: true; normalized: string } | { valid: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Supabase Project URL wajib diisi.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: 'Format Supabase Project URL tidak valid.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, error: 'Supabase Project URL wajib menggunakan protokol HTTPS.' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, error: 'URL tidak boleh menyertakan kredensial user/password.' };
  }
  if (!parsed.hostname || !parsed.hostname.includes('.') || isPrivateOrLocalHostname(parsed.hostname)) {
    return { valid: false, error: 'Host Supabase URL harus berupa domain publik yang valid (contoh: https://xxxx.supabase.co).' };
  }
  return { valid: true, normalized: `https://${parsed.host}` };
}

function maskSecret(secret: string): string {
  if (!secret) return '';
  if (secret.length <= 8) return '••••••••';
  return `${secret.slice(0, 4)}••••••••${secret.slice(-4)}`;
}

function toDeterministicUuid(namespace: string, rawId: string): string {
  if (UUID_RE.test(rawId)) return rawId.toLowerCase();
  const hash = crypto.createHash('sha256').update(`dtshool:${namespace}:${rawId}`).digest('hex');
  const part1 = hash.slice(0, 8);
  const part2 = hash.slice(8, 12);
  const part3 = `4${hash.slice(13, 16)}`;
  const variantNibble = ['8', '9', 'a', 'b'][parseInt(hash[16], 16) % 4];
  const part4 = `${variantNibble}${hash.slice(17, 20)}`;
  const part5 = hash.slice(20, 32);
  return `${part1}-${part2}-${part3}-${part4}-${part5}`;
}

export function resolveActiveConfig(): {
  url: string;
  anonKey: string;
  serviceRoleKey: string;
  autoSyncEnabled: boolean;
  source: 'env' | 'runtime' | 'unconfigured';
} {
  const envUrl = process.env.SUPABASE_URL?.trim() ?? '';
  const envAnon = process.env.SUPABASE_ANON_KEY?.trim() ?? '';
  const envService = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';

  if (envUrl && (envService || envAnon)) {
    return {
      url: envUrl.replace(/\/+$/, ''),
      anonKey: envAnon,
      serviceRoleKey: envService,
      autoSyncEnabled: runtimeSettings.autoSyncEnabled || Boolean(envService),
      source: 'env',
    };
  }

  if (runtimeSettings.url && (runtimeSettings.serviceRoleKey || runtimeSettings.anonKey)) {
    return {
      ...runtimeSettings,
      source: 'runtime',
    };
  }

  return {
    url: runtimeSettings.url || envUrl,
    anonKey: runtimeSettings.anonKey || envAnon,
    serviceRoleKey: '',
    autoSyncEnabled: runtimeSettings.autoSyncEnabled,
    source: 'unconfigured',
  };
}

export function getPublicSupabaseConfig(): SupabaseConfigPublic {
  const cfg = resolveActiveConfig();
  return {
    url: cfg.url,
    anonKey: cfg.anonKey,
    hasServiceRoleKey: Boolean(cfg.serviceRoleKey),
    serviceRoleKeyMask: maskSecret(cfg.serviceRoleKey),
    autoSyncEnabled: cfg.autoSyncEnabled,
    source: cfg.source,
    lastTestedAt,
    lastTestResult,
    lastSyncedAt,
  };
}

export function saveRuntimeSupabaseConfig(input: {
  url: string;
  anonKey?: string;
  serviceRoleKey?: string;
  autoSyncEnabled?: boolean;
}): { ok: true; config: SupabaseConfigPublic } | { ok: false; error: string } {
  const checkedUrl = validateSupabaseUrl(input.url);
  if (!checkedUrl.valid) {
    return { ok: false, error: checkedUrl.error };
  }

  const nextAnon = typeof input.anonKey === 'string' ? input.anonKey.trim() : runtimeSettings.anonKey;
  const nextService =
    typeof input.serviceRoleKey === 'string' && input.serviceRoleKey.trim().length > 0
      ? input.serviceRoleKey.trim()
      : runtimeSettings.serviceRoleKey;

  if (!nextAnon && !nextService) {
    return {
      ok: false,
      error: 'Masukkan minimal Anon Key atau Service Role Key Supabase.',
    };
  }

  runtimeSettings.url = checkedUrl.normalized;
  runtimeSettings.anonKey = nextAnon;
  runtimeSettings.serviceRoleKey = nextService;
  if (typeof input.autoSyncEnabled === 'boolean') {
    runtimeSettings.autoSyncEnabled = input.autoSyncEnabled;
  }

  return { ok: true, config: getPublicSupabaseConfig() };
}

export function clearRuntimeSupabaseConfig(): SupabaseConfigPublic {
  runtimeSettings.url = '';
  runtimeSettings.anonKey = '';
  runtimeSettings.serviceRoleKey = '';
  runtimeSettings.autoSyncEnabled = true;
  lastTestedAt = null;
  lastTestResult = null;
  return getPublicSupabaseConfig();
}

function createServerClient(url: string, key: string): SupabaseClient {
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

export async function testSupabaseConnection(overrides?: {
  url?: string;
  anonKey?: string;
  serviceRoleKey?: string;
}): Promise<SupabaseTestResult> {
  const active = resolveActiveConfig();
  const targetUrlRaw = overrides?.url?.trim() || active.url;
  const targetServiceKey = overrides?.serviceRoleKey?.trim() || active.serviceRoleKey;
  const targetAnonKey = overrides?.anonKey?.trim() || active.anonKey;
  const apiKey = targetServiceKey || targetAnonKey;

  const testedAt = new Date().toISOString();
  const urlCheck = validateSupabaseUrl(targetUrlRaw);
  if (!urlCheck.valid) {
    const fail: SupabaseTestResult = {
      ok: false,
      latencyMs: 0,
      message: urlCheck.error,
      tables: [],
      testedAt,
    };
    lastTestedAt = testedAt;
    lastTestResult = fail;
    return fail;
  }

  if (!apiKey) {
    const fail: SupabaseTestResult = {
      ok: false,
      latencyMs: 0,
      message: 'API Key Supabase (Anon Key / Service Role Key) belum diisi.',
      tables: [],
      testedAt,
    };
    lastTestedAt = testedAt;
    lastTestResult = fail;
    return fail;
  }

  const started = Date.now();
  const client = createServerClient(urlCheck.normalized, apiKey);
  const tables: SupabaseTableCheck[] = [];
  let fatalAuthError: string | null = null;

  for (const table of CORE_TABLES) {
    try {
      const { count, error } = await client
        .from(table)
        .select('id', { count: 'exact', head: true });

      if (error) {
        const msg = error.message || 'Gagal mengakses tabel';
        if (/invalid api key|jwt|unauthorized|apikey/i.test(msg)) {
          fatalAuthError = `Kredensial API ditolak Supabase: ${msg}`;
          tables.push({ table, exists: false, rowCount: null, error: msg });
        } else if (
          error.code === '42P01' ||
          error.code === 'PGRST205' ||
          /does not exist|schema cache|could not find the table/i.test(msg)
        ) {
          tables.push({
            table,
            exists: false,
            rowCount: null,
            error: 'Tabel belum dibuat di SQL Editor Supabase',
          });
        } else {
          // RLS or permission warning when using anon key
          tables.push({
            table,
            exists: true,
            rowCount: count ?? null,
            error: msg,
          });
        }
      } else {
        tables.push({
          table,
          exists: true,
          rowCount: count ?? 0,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Koneksi jaringan ke Supabase gagal';
      fatalAuthError = msg;
      tables.push({ table, exists: false, rowCount: null, error: msg });
      break;
    }
  }

  const latencyMs = Date.now() - started;
  const allTablesExist = tables.length === CORE_TABLES.length && tables.every((t) => t.exists);

  const result: SupabaseTestResult = {
    ok: !fatalAuthError && allTablesExist,
    latencyMs,
    message: fatalAuthError
      ? fatalAuthError
      : allTablesExist
        ? targetServiceKey
          ? `Terhubung penuh ke Supabase PostgreSQL (${latencyMs} ms). Semua 6 tabel inti siap.`
          : `Terhubung ke Supabase (${latencyMs} ms). Tambahkan Service Role Key untuk sinkronisasi tulis otomatis dari server.`
        : `Koneksi API berhasil (${latencyMs} ms), namun beberapa tabel belum ditemukan. Jalankan Skema SQL di SQL Editor Supabase.`,
    tables,
    testedAt,
  };

  lastTestedAt = testedAt;
  lastTestResult = result;
  return result;
}

async function pruneStaleRows(
  client: SupabaseClient,
  table: string,
  activeIds: Set<string>
): Promise<number> {
  const { data, error } = await client.from(table).select('id');
  if (error) {
    throw new Error(`Gagal memeriksa data lama pada tabel ${table}: ${error.message}`);
  }
  const staleIds = (data ?? [])
    .map((row) => String((row as { id: string }).id))
    .filter((id) => !activeIds.has(id));

  if (staleIds.length === 0) return 0;

  const { error: delError } = await client.from(table).delete().in('id', staleIds);
  if (delError) {
    throw new Error(`Gagal menghapus data lama pada tabel ${table}: ${delError.message}`);
  }
  return staleIds.length;
}

export async function deleteQuestionFromSupabase(question: {
  id: string;
  examId: string;
  orderIndex: number;
  prompt: string;
}): Promise<{ deleted: boolean; skipped?: boolean }> {
  return enqueueSupabaseOp(async () => {
    const cfg = resolveActiveConfig();
    if (!cfg.url || !cfg.serviceRoleKey || !cfg.autoSyncEnabled) {
      return { deleted: false, skipped: true };
    }
    const urlCheck = validateSupabaseUrl(cfg.url);
    if (!urlCheck.valid) {
      throw new Error(urlCheck.error);
    }

    const client = createServerClient(urlCheck.normalized, cfg.serviceRoleKey);
    const questionUuid = toDeterministicUuid('question', question.id);

    const { data: deletedById, error: delErr } = await client
      .from('questions')
      .delete()
      .eq('id', questionUuid)
      .select('id');

    if (delErr) {
      throw new Error(`Gagal menghapus soal di Supabase: ${delErr.message}`);
    }

    let deletedCount = deletedById?.length ?? 0;

    if (deletedCount === 0) {
      const examUuid = toDeterministicUuid('exam', question.examId);
      const { data: deletedFallback, error: fallbackErr } = await client
        .from('questions')
        .delete()
        .eq('exam_id', examUuid)
        .eq('order_index', question.orderIndex)
        .eq('prompt', question.prompt)
        .select('id');

      if (fallbackErr) {
        throw new Error(`Gagal menghapus soal di Supabase: ${fallbackErr.message}`);
      }
      deletedCount = deletedFallback?.length ?? 0;
    }

    lastSyncedAt = new Date().toISOString();
    return { deleted: deletedCount > 0 };
  });
}

export async function deleteStudentFromSupabase(student: {
  id: string;
  nis: string;
}): Promise<{ deleted: boolean; skipped?: boolean }> {
  return enqueueSupabaseOp(async () => {
    const cfg = resolveActiveConfig();
    if (!cfg.url || !cfg.serviceRoleKey || !cfg.autoSyncEnabled) {
      return { deleted: false, skipped: true };
    }
    const urlCheck = validateSupabaseUrl(cfg.url);
    if (!urlCheck.valid) {
      throw new Error(urlCheck.error);
    }

    const client = createServerClient(urlCheck.normalized, cfg.serviceRoleKey);
    const studentUuid = toDeterministicUuid('student', student.id);

    const { data: deletedById, error: delErr } = await client
      .from('students')
      .delete()
      .eq('id', studentUuid)
      .select('id');

    if (delErr) {
      throw new Error(`Gagal menghapus peserta di Supabase: ${delErr.message}`);
    }

    let deletedCount = deletedById?.length ?? 0;
    if (deletedCount === 0) {
      const { data: deletedByNis, error: nisErr } = await client
        .from('students')
        .delete()
        .eq('nis', student.nis)
        .select('id');

      if (nisErr) {
        throw new Error(`Gagal menghapus peserta di Supabase: ${nisErr.message}`);
      }
      deletedCount = deletedByNis?.length ?? 0;
    }

    lastSyncedAt = new Date().toISOString();
    return { deleted: deletedCount > 0 };
  });
}

export async function syncAllToSupabase(): Promise<SupabaseSyncReport> {
  return enqueueSupabaseOp(async () => {
    const cfg = resolveActiveConfig();
    const urlCheck = validateSupabaseUrl(cfg.url);
    if (!urlCheck.valid) {
      throw new Error(urlCheck.error);
    }
    if (!cfg.serviceRoleKey) {
      throw new Error(
        'Service Role Key diperlukan untuk menyinkronkan data langsung dari server ke tabel Supabase (melewati RLS).'
      );
    }

    const client = createServerClient(urlCheck.normalized, cfg.serviceRoleKey);
    const { school, students, exams, questions, sessions, proctorPinHash } = store.state;

    // 1. School profile
    const { error: schoolErr } = await client.from('school_profiles').upsert(
      {
        id: SCHOOL_PROFILE_UUID,
        name: school.name,
        institution_type: school.institutionType,
        npsn: school.npsn,
        academic_year: school.academicYear,
        semester: school.semester,
        kkm: school.kkm,
        headmaster_name: school.headmasterName,
        address: school.address,
        logo_url: school.logoUrl || null,
        proctor_pin_hash: proctorPinHash || 'managed_by_server',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    if (schoolErr) {
      throw new Error(`Gagal sinkron profil lembaga (school_profiles): ${schoolErr.message}`);
    }

    // 2. Students
    if (students.length > 0) {
      const studentRows = students.map((s) => ({
        id: toDeterministicUuid('student', s.id),
        nis: s.nis,
        name: s.name,
        class_name: s.className,
        room: s.room,
        seat_number: s.seatNumber,
        access_code: s.accessCode,
      }));
      const { error: stuErr } = await client
        .from('students')
        .upsert(studentRows, { onConflict: 'nis' });
      if (stuErr) {
        throw new Error(`Gagal sinkron data peserta (students): ${stuErr.message}`);
      }
    }

    // Map existing student NIS -> actual DB UUID in case NIS already existed with another UUID
    const studentUuidByLocalId = new Map<string, string>();
    if (students.length > 0) {
      const { data: remoteStudents } = await client
        .from('students')
        .select('id, nis')
        .in(
          'nis',
          students.map((s) => s.nis)
        );
      const remoteByNis = new Map((remoteStudents ?? []).map((r) => [r.nis, r.id as string]));
      for (const s of students) {
        studentUuidByLocalId.set(s.id, remoteByNis.get(s.nis) ?? toDeterministicUuid('student', s.id));
      }
    }

    // 3. Exam schedules
    const activeExamIds = new Set(exams.map((e) => toDeterministicUuid('exam', e.id)));
    if (exams.length > 0) {
      const examRows = exams.map((e) => ({
        id: toDeterministicUuid('exam', e.id),
        title: e.title,
        subject: e.subject,
        token: e.token,
        duration_minutes: e.durationMinutes,
        start_time: e.startTime,
        end_time: e.endTime,
        status: e.status,
        max_violations: e.maxViolations,
        show_result_to_student: e.showResultToStudent,
        show_review_to_student: e.showReviewToStudent,
        randomize_questions: e.randomizeQuestions,
      }));
      const { error: examErr } = await client
        .from('exam_schedules')
        .upsert(examRows, { onConflict: 'id' });
      if (examErr) {
        throw new Error(`Gagal sinkron jadwal ujian (exam_schedules): ${examErr.message}`);
      }
    }

    // 4. Questions
    const activeQuestionIds = new Set(questions.map((q) => toDeterministicUuid('question', q.id)));
    if (questions.length > 0) {
      const questionRows = questions.map((q) => ({
        id: toDeterministicUuid('question', q.id),
        exam_id: toDeterministicUuid('exam', q.examId),
        order_index: q.orderIndex,
        type: q.type,
        subject: q.subject,
        stimulus: q.stimulus ?? null,
        stimulus_image_url: q.stimulusImageUrl ?? null,
        prompt: q.prompt,
        points: q.points,
        explanation: q.explanation ?? null,
        payload: {
          options: q.options ?? null,
          statements: q.statements?.map((st) => ({ id: st.id, text: st.text })) ?? null,
          leftItems: q.leftItems ?? null,
          rightItems: q.rightItems ?? null,
          isNumeric: q.isNumeric ?? false,
        },
        answer_key: {
          correctOptionId: q.correctOptionId ?? null,
          correctOptionIds: q.correctOptionIds ?? null,
          statements: q.statements ?? null,
          correctPairs: q.correctPairs ?? null,
          acceptedAnswers: q.acceptedAnswers ?? null,
        },
      }));
      const { error: qErr } = await client
        .from('questions')
        .upsert(questionRows, { onConflict: 'id' });
      if (qErr) {
        throw new Error(`Gagal sinkron bank soal (questions): ${qErr.message}`);
      }
    }

    // 5. Exam sessions & 6. Violation logs
    let syncedSessions = 0;
    let syncedViolations = 0;
    const activeSessionIds = new Set<string>();
    const activeViolationIds = new Set<string>();

    if (sessions.length > 0) {
      const validSessionRows = sessions
        .filter((sess) => studentUuidByLocalId.has(sess.studentId))
        .map((sess) => ({
          id: toDeterministicUuid('session', sess.id),
          exam_id: toDeterministicUuid('exam', sess.examId),
          student_id: studentUuidByLocalId.get(sess.studentId)!,
          status: sess.status,
          started_at: sess.startedAt,
          submitted_at: sess.submittedAt,
          last_synced_at: sess.lastSyncedAt,
          answers: sess.answers,
          doubtful_question_ids: sess.doubtfulQuestionIds,
          violation_count: sess.violationCount,
          score: sess.score,
          max_score: sess.maxScore,
          percentage: sess.percentage,
          passed: sess.passed,
          grading_breakdown: sess.gradingBreakdown,
        }));

      if (validSessionRows.length > 0) {
        const { error: sessErr } = await client
          .from('exam_sessions')
          .upsert(validSessionRows, { onConflict: 'exam_id,student_id' });
        if (sessErr) {
          throw new Error(`Gagal sinkron sesi ujian (exam_sessions): ${sessErr.message}`);
        }
        syncedSessions = validSessionRows.length;

        const { data: remoteSessions } = await client
          .from('exam_sessions')
          .select('id, exam_id, student_id');
        const sessionIdByPair = new Map(
          (remoteSessions ?? []).map((rs) => [`${rs.exam_id}:${rs.student_id}`, rs.id as string])
        );

        const violationRows: Array<{
          id: string;
          session_id: string;
          violation_type: string;
          message: string;
          occurred_at: string;
        }> = [];

        for (const sess of sessions) {
          const stuUuid = studentUuidByLocalId.get(sess.studentId);
          if (!stuUuid) continue;
          const examUuid = toDeterministicUuid('exam', sess.examId);
          const sessionUuid =
            sessionIdByPair.get(`${examUuid}:${stuUuid}`) ?? toDeterministicUuid('session', sess.id);
          activeSessionIds.add(sessionUuid);

          for (const v of sess.violationLogs) {
            const vUuid = toDeterministicUuid('violation', `${sess.id}:${v.id}`);
            activeViolationIds.add(vUuid);
            violationRows.push({
              id: vUuid,
              session_id: sessionUuid,
              violation_type: v.type,
              message: v.message,
              occurred_at: v.timestamp,
            });
          }
        }

        if (violationRows.length > 0) {
          const { error: vErr } = await client
            .from('violation_logs')
            .upsert(violationRows, { onConflict: 'id' });
          if (vErr) {
            throw new Error(`Gagal sinkron log pelanggaran (violation_logs): ${vErr.message}`);
          }
          syncedViolations = violationRows.length;
        }
      }
    }

    // Prune stale rows deleted locally (reverse FK order)
    const activeStudentIds = new Set(studentUuidByLocalId.values());
    await pruneStaleRows(client, 'violation_logs', activeViolationIds);
    await pruneStaleRows(client, 'exam_sessions', activeSessionIds);
    await pruneStaleRows(client, 'questions', activeQuestionIds);
    await pruneStaleRows(client, 'students', activeStudentIds);
    await pruneStaleRows(client, 'exam_schedules', activeExamIds);

    const syncedAt = new Date().toISOString();
    lastSyncedAt = syncedAt;

    return {
      ok: true,
      syncedAt,
      counts: {
        schoolProfiles: 1,
        students: students.length,
        exams: exams.length,
        questions: questions.length,
        sessions: syncedSessions,
        violationLogs: syncedViolations,
      },
      message: `Sinkronisasi berhasil: ${students.length} peserta, ${exams.length} jadwal, ${questions.length} soal, dan ${syncedSessions} sesi ujian tersinkron penuh di Supabase.`,
    };
  });
}

let mirrorDebounceTimer: NodeJS.Timeout | null = null;

export function scheduleSupabaseMirror(): void {
  const cfg = resolveActiveConfig();
  if (!cfg.autoSyncEnabled || !cfg.url || !cfg.serviceRoleKey) return;

  if (mirrorDebounceTimer) {
    clearTimeout(mirrorDebounceTimer);
  }
  mirrorDebounceTimer = setTimeout(() => {
    mirrorDebounceTimer = null;
    void syncAllToSupabase().catch((err) => {
      console.warn(
        '[Supabase Mirror] Gagal menyinkronkan otomatis:',
        err instanceof Error ? err.message : err
      );
    });
  }, 800);
}

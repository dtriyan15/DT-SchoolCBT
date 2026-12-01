export const SUPABASE_SQL_SCHEMA = `-- ============================================================================
-- DTSHOOL — SKEMA SUPABASE POSTGRESQL (DDL) UNTUK 100+ PENGGUNA SERENTAK
-- Mencakup: Tabel Inti, Indeks Konkurensi Tinggi, RLS, dan Fungsi RPC Atomic
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Profil Satuan Pendidikan (Sekolah / Madrasah)
CREATE TABLE IF NOT EXISTS public.school_profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  institution_type TEXT NOT NULL CHECK (institution_type IN ('Sekolah', 'Madrasah')),
  npsn TEXT NOT NULL,
  academic_year TEXT NOT NULL,
  semester TEXT NOT NULL CHECK (semester IN ('Ganjil', 'Genap')),
  kkm NUMERIC(5,2) NOT NULL DEFAULT 75.00 CHECK (kkm >= 0 AND kkm <= 100),
  headmaster_name TEXT,
  address TEXT,
  logo_url TEXT,
  proctor_pin_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.school_profiles ADD COLUMN IF NOT EXISTS logo_url TEXT;

-- 2. Data Peserta / Siswa
CREATE TABLE IF NOT EXISTS public.students (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nis TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  class_name TEXT NOT NULL,
  room TEXT NOT NULL DEFAULT 'Ruang 01',
  seat_number TEXT NOT NULL DEFAULT '01',
  access_code TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_students_nis ON public.students (nis);
CREATE INDEX IF NOT EXISTS idx_students_class ON public.students (class_name);

-- 3. Jadwal & Token Ujian
CREATE TABLE IF NOT EXISTS public.exam_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  subject TEXT NOT NULL,
  token TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 60 CHECK (duration_minutes > 0),
  start_time TIMESTAMPTZ NOT NULL,
  end_time TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'closed')),
  max_violations INTEGER NOT NULL DEFAULT 3 CHECK (max_violations >= 1),
  show_result_to_student BOOLEAN NOT NULL DEFAULT TRUE,
  show_review_to_student BOOLEAN NOT NULL DEFAULT TRUE,
  randomize_questions BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_exam_status_token ON public.exam_schedules (status, token);

-- 4. Bank Soal Multi-Tipe (KaTeX & Gambar via Supabase Storage)
CREATE TABLE IF NOT EXISTS public.questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.exam_schedules(id) ON DELETE CASCADE,
  order_index INTEGER NOT NULL DEFAULT 1,
  type TEXT NOT NULL CHECK (type IN ('multiple_choice', 'complex_mc', 'true_false', 'matching', 'short_answer')),
  subject TEXT NOT NULL DEFAULT 'Umum',
  stimulus TEXT,
  stimulus_image_url TEXT,
  prompt TEXT NOT NULL,
  points NUMERIC(6,2) NOT NULL DEFAULT 10.00,
  explanation TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,       -- options, statements, leftItems, rightItems
  answer_key JSONB NOT NULL DEFAULT '{}'::jsonb,    -- disimpan terpisah untuk keamanan RLS
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_questions_exam_order ON public.questions (exam_id, order_index);

-- 5. Sesi Ujian Peserta (Dioptimasi untuk Auto Sync 100+ peserta serentak)
CREATE TABLE IF NOT EXISTS public.exam_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id UUID NOT NULL REFERENCES public.exam_schedules(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'locked', 'submitted')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  submitted_at TIMESTAMPTZ,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  doubtful_question_ids TEXT[] NOT NULL DEFAULT '{}',
  violation_count INTEGER NOT NULL DEFAULT 0,
  score NUMERIC(6,2),
  max_score NUMERIC(6,2),
  percentage NUMERIC(5,2),
  passed BOOLEAN,
  grading_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  UNIQUE (exam_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_sessions_exam_status ON public.exam_sessions (exam_id, status);
CREATE INDEX IF NOT EXISTS idx_sessions_student ON public.exam_sessions (student_id);

-- 6. Log Pelanggaran Integritas
CREATE TABLE IF NOT EXISTS public.violation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  violation_type TEXT NOT NULL CHECK (violation_type IN ('fullscreen_exit', 'tab_switch', 'window_blur', 'shortcut_blocked')),
  message TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_violation_session ON public.violation_logs (session_id, occurred_at DESC);

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) & KEBIJAKAN KEAMANAN
-- ============================================================================
ALTER TABLE public.school_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.violation_logs ENABLE ROW LEVEL SECURITY;

-- Admin / Proktor (role = 'proctor' pada JWT claim) memiliki akses penuh
CREATE POLICY "proctor_full_access_sessions" ON public.exam_sessions
  FOR ALL USING (auth.jwt() ->> 'role' = 'proctor');

-- Siswa hanya dapat membaca dan memperbarui sesi miliknya sendiri yang belum terkunci
CREATE POLICY "student_own_session_select" ON public.exam_sessions
  FOR SELECT USING (student_id::text = auth.jwt() ->> 'student_id');

CREATE POLICY "student_own_session_update" ON public.exam_sessions
  FOR UPDATE USING (
    student_id::text = auth.jwt() ->> 'student_id'
    AND status = 'in_progress'
  );

-- RPC Atomic Upsert untuk Auto Sync berlatar belakang (anti race-condition)
CREATE OR REPLACE FUNCTION public.sync_exam_progress(
  p_session_id UUID,
  p_answers JSONB,
  p_doubtful TEXT[],
  p_new_violations INTEGER
) RETURNS TABLE (server_status TEXT, synced_at TIMESTAMPTZ)
LANGUAGE plpgsql SECURITY DEFINER AS $$
DECLARE
  v_max_violations INTEGER;
  v_next_violations INTEGER;
  v_status TEXT;
BEGIN
  SELECT e.max_violations, s.status, GREATEST(s.violation_count, p_new_violations)
  INTO v_max_violations, v_status, v_next_violations
  FROM public.exam_sessions s
  JOIN public.exam_schedules e ON e.id = s.exam_id
  WHERE s.id = p_session_id
  FOR UPDATE;

  IF v_status = 'submitted' THEN
    RETURN QUERY SELECT v_status, NOW();
    RETURN;
  END IF;

  IF v_next_violations >= v_max_violations THEN
    v_status := 'locked';
  END IF;

  UPDATE public.exam_sessions
  SET answers = COALESCE(answers, '{}'::jsonb) || COALESCE(p_answers, '{}'::jsonb),
      doubtful_question_ids = COALESCE(p_doubtful, '{}'),
      violation_count = v_next_violations,
      status = v_status,
      last_synced_at = NOW()
  WHERE id = p_session_id;

  RETURN QUERY SELECT v_status, NOW();
END;
$$;
`;

export const NEXTJS_FOLDER_TREE = `dtshool/
├── app/
│   ├── layout.tsx                      # Root layout + KaTeX CSS + tema Cyber-Modern
│   ├── page.tsx                        # Portal Masuk (Siswa & Proktor)
│   ├── exam/
│   │   ├── page.tsx                    # Konfirmasi Tes + Ruang Ujian + Hasil & Reviu
│   │   └── [sessionId]/page.tsx
│   ├── admin/
│   │   ├── layout.tsx                  # Sidebar Proktor + Tindakan Cepat Pengawas
│   │   ├── page.tsx                    # Ringkasan Metrik & Monitoring Pelanggaran Real-Time
│   │   ├── bank-soal/page.tsx          # CRUD 5 Tipe Soal + KaTeX Live Preview + Impor Excel/Word
│   │   ├── peserta/page.tsx            # Manajemen Peserta + Impor Excel + Cetak Kartu Peserta
│   │   ├── jadwal/page.tsx             # Jadwal, Durasi & Rotasi Token Ujian
│   │   ├── rekap/page.tsx              # Rekap Nilai KKM + Ekspor Excel (.xlsx) & PDF
│   │   └── pengaturan/page.tsx         # Profil Sekolah/Madrasah & PIN Proktor
│   └── api/
│       ├── student/login/route.ts
│       ├── student/sync/route.ts       # Endpoint idempoten Auto Sync 100+ user
│       ├── student/submit/route.ts     # Final Sync + Automatic Grading Server-Side
│       └── admin/sessions/[id]/reset/route.ts
├── components/
│   ├── KatexRenderer.tsx               # Render formula inline ($...$) & blok ($$...$$)
│   ├── ExamSecurityGuard.tsx           # Fullscreen API, deteksi blur/tab, blok copy-paste
│   ├── QuestionRenderer.tsx            # UI 5 tipe soal + skala font A A A + split-pane
│   ├── QuestionImporterModal.tsx       # Parser & pratinjau validasi Excel (.xlsx) & Word (.docx)
│   └── StudentCardsPrint.tsx           # Generator PDF & layout cetak Kartu Peserta
├── lib/
│   ├── supabase/
│   │   ├── client.ts                   # Supabase Browser & Server Client
│   │   └── schema.sql                  # DDL PostgreSQL + Indeks + RLS + RPC
│   ├── local-first/
│   │   └── db.ts                       # IndexedDB + fallback localStorage + AutoSyncEngine
│   ├── grading/
│   │   └── engine.ts                   # Mesin Penilaian Otomatis 5 tipe soal & KKM
│   ├── importers/
│   │   ├── questionImporter.ts         # SheetJS (.xlsx) & Mammoth (.docx) parser
│   │   └── studentImporter.ts          # Impor massal peserta (.xlsx)
│   └── export/
│       └── exporters.ts                # Generator Excel (.xlsx) & PDF (jsPDF-AutoTable)
└── types/
    └── cbt.ts                          # Definisi tipe TypeScript terpadu`;

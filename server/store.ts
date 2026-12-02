import fs from 'node:fs';
import path from 'node:path';
import type {
  ExamSchedule,
  ExamSession,
  GoogleSheetsIntegrationConfig,
  Question,
  SanitizedQuestion,
  SchoolProfile,
  Student,
} from '../src/types/cbt.ts';

export interface PersistentDatabase {
  proctorPinHash: string | null;
  school: SchoolProfile;
  students: Student[];
  exams: ExamSchedule[];
  questions: Question[];
  sessions: ExamSession[];
  googleSheets?: GoogleSheetsIntegrationConfig | null;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'cbt-store.json');

function createInitialSeed(): PersistentDatabase {
  const now = new Date();
  const start = new Date(now.getTime() - 15 * 60 * 1000).toISOString();
  const end = new Date(now.getTime() + 4 * 60 * 60 * 1000).toISOString();

  const examId = 'exam-asas-2026';

  return {
    proctorPinHash: null,
    school: {
      name: 'MA Negeri 1 Cendekia Nusantara',
      institutionType: 'Madrasah',
      npsn: '20261408',
      academicYear: '2026/2027',
      semester: 'Ganjil',
      kkm: 75,
      headmasterName: 'Dr. H. Ahmad Fauzi, M.Pd.',
      address: 'Jl. Pendidikan No. 45, Kota Cendekia',
    },
    students: [
      {
        id: 'stu-01',
        nis: '2026001',
        name: 'Aulia Rahmawati',
        className: 'XII IPA 1',
        room: 'Lab Komputer 01',
        seatNumber: '01',
        accessCode: 'AUL-9102',
      },
      {
        id: 'stu-02',
        nis: '2026002',
        name: 'Bagas Pratama Wijaya',
        className: 'XII IPA 1',
        room: 'Lab Komputer 01',
        seatNumber: '02',
        accessCode: 'BAG-4821',
      },
      {
        id: 'stu-03',
        nis: '2026003',
        name: 'Citra Dewi Lestari',
        className: 'XII IPA 2',
        room: 'Lab Komputer 02',
        seatNumber: '03',
        accessCode: 'CIT-7734',
      },
      {
        id: 'stu-04',
        nis: '2026004',
        name: 'Dimas Arya Saputra',
        className: 'XII IPA 2',
        room: 'Lab Komputer 02',
        seatNumber: '04',
        accessCode: 'DIM-5520',
      },
      {
        id: 'stu-05',
        nis: '2026005',
        name: 'Fathiya Nurul Huda',
        className: 'XII IPA 1',
        room: 'Lab Komputer 01',
        seatNumber: '05',
        accessCode: 'FAT-3391',
      },
    ],
    exams: [
      {
        id: examId,
        title: 'Asesmen Sumatif Akhir Semester — Sains & Matematika Terpadu',
        subject: 'Matematika, Fisika & Biologi',
        token: 'CENDEKIA26',
        durationMinutes: 60,
        startTime: start,
        endTime: end,
        status: 'active',
        maxViolations: 3,
        showResultToStudent: true,
        showReviewToStudent: true,
        randomizeQuestions: false,
      },
    ],
    questions: [
      {
        id: 'q-01',
        examId,
        orderIndex: 1,
        type: 'multiple_choice',
        subject: 'Fisika',
        stimulus:
          'Perhatikan diagram lintasan gerak parabola sebuah proyektil yang ditembakkan dari permukaan tanah ($y = 0$) dengan kecepatan awal $v_0 = 20\\text{ m/s}$ dan sudut elevasi $\\theta = 30^\\circ$ ($g = 10\\text{ m/s}^2$).',
        stimulusImageUrl: '/src/assets/images/diagram_physics_projectile_1796151172319.jpg',
        prompt:
          'Berapakah tinggi maksimum $H_{\\max} = \\frac{v_0^2 \\sin^2\\theta}{2g}$ yang dicapai proyektil tersebut?',
        points: 20,
        explanation:
          'Dengan $v_0 = 20\\text{ m/s}$, $\\sin 30^\\circ = 0{,}5$, dan $g = 10\\text{ m/s}^2$, maka $H_{\\max} = \\frac{20^2 \\cdot (0{,}5)^2}{2 \\cdot 10} = \\frac{400 \\cdot 0{,}25}{20} = 5\\text{ meter}$.',
        options: [
          { id: 'opt-1a', label: 'A', text: '$2{,}5\\text{ meter}$' },
          { id: 'opt-1b', label: 'B', text: '$5{,}0\\text{ meter}$' },
          { id: 'opt-1c', label: 'C', text: '$10{,}0\\text{ meter}$' },
          { id: 'opt-1d', label: 'D', text: '$15{,}0\\text{ meter}$' },
          { id: 'opt-1e', label: 'E', text: '$20{,}0\\text{ meter}$' },
        ],
        correctOptionId: 'opt-1b',
      },
      {
        id: 'q-02',
        examId,
        orderIndex: 2,
        type: 'complex_mc',
        subject: 'Matematika',
        stimulus:
          'Diberikan fungsi kuadrat $f(x) = x^2 - 6x + 8$ pada himpunan bilangan real $\\mathbb{R}$.',
        prompt:
          'Pilih **semua** pernyataan yang bernilai benar mengenai grafik fungsi $f(x)$ di atas (lebih dari satu jawaban benar):',
        points: 20,
        explanation:
          'Faktorisasi $f(x) = (x-2)(x-4)$ menghasilkan titik potong sumbu-$X$ di $(2,0)$ dan $(4,0)$. Sumbu simetri $x = -\\frac{b}{2a} = 3$, nilai minimum $f(3) = -1$, dan karena $a = 1 > 0$ kurva terbuka ke atas.',
        options: [
          { id: 'opt-2a', label: 'A', text: 'Memotong sumbu-$X$ di titik $(2, 0)$ dan $(4, 0)$' },
          { id: 'opt-2b', label: 'B', text: 'Memiliki nilai minimum $y_{\\min} = -1$ saat $x = 3$' },
          { id: 'opt-2c', label: 'C', text: 'Grafik parabola terbuka ke bawah karena $b < 0$' },
          { id: 'opt-2d', label: 'D', text: 'Memotong sumbu-$Y$ di titik $(0, -8)$' },
        ],
        correctOptionIds: ['opt-2a', 'opt-2b'],
      },
      {
        id: 'q-03',
        examId,
        orderIndex: 3,
        type: 'true_false',
        subject: 'Biologi',
        stimulus:
          'Amati diagram struktur sel tumbuhan eukariotik berikut ini untuk menganalisis fungsi setiap organel utama sel.',
        stimulusImageUrl: '/src/assets/images/diagram_biology_cell_1796151172138.jpg',
        prompt:
          'Tentukan apakah masing-masing pernyataan mengenai organel sel tumbuhan pada tabel berikut **Benar** atau **Salah**:',
        points: 20,
        explanation:
          'Kloroplas adalah tempat berlangsungnya fotosintesis, mitokondria berperan menghasilkan ATP melalui respirasi seluler, sedangkan dinding sel tersusun terutama dari selulosa (bukan kitin).',
        statements: [
          {
            id: 'tf-1',
            text: 'Kloroplas mengandung tilakoid dan grana sebagai tempat berlangsungnya reaksi terang fotosintesis.',
            isTrue: true,
          },
          {
            id: 'tf-2',
            text: 'Dinding sel tumbuhan tersusun atas polimer kitin yang sama dengan dinding sel fungi.',
            isTrue: false,
          },
          {
            id: 'tf-3',
            text: 'Vakuola sentral berperan menjaga tekanan turgor sel serta menyimpan air dan cadangan zat.',
            isTrue: true,
          },
        ],
      },
      {
        id: 'q-04',
        examId,
        orderIndex: 4,
        type: 'matching',
        subject: 'Kimia',
        stimulus:
          'Dalam stoikiometri dan larutan asam-basa, setiap besaran kimia memiliki rumus perhitungan yang khas.',
        prompt:
          'Pasangkan besaran kimia pada kolom kiri dengan persamaan matematis yang tepat pada kolom kanan:',
        points: 20,
        explanation:
          'Molaritas $M = \\frac{n}{V}$, derajat keasaman $\\text{pH} = -\\log[H^+]$, dan Hukum Gas Ideal dinyatakan sebagai $PV = nRT$.',
        leftItems: [
          { id: 'm-l1', text: 'Molaritas Larutan ($M$)' },
          { id: 'm-l2', text: 'Derajat Keasaman ($\\text{pH}$)' },
          { id: 'm-l3', text: 'Persamaan Gas Ideal' },
        ],
        rightItems: [
          { id: 'm-r1', text: '$PV = nRT$' },
          { id: 'm-r2', text: '$\\frac{n}{V}$ (mol per liter)' },
          { id: 'm-r3', text: '$-\\log[H^+]$' },
          { id: 'm-r4', text: '$E = mc^2$' },
        ],
        correctPairs: {
          'm-l1': 'm-r2',
          'm-l2': 'm-r3',
          'm-l3': 'm-r1',
        },
      },
      {
        id: 'q-05',
        examId,
        orderIndex: 5,
        type: 'short_answer',
        subject: 'Matematika',
        stimulus:
          'Sebuah deret aritmetika memiliki suku pertama $a = 5$ dan beda $b = 3$. Rumus suku ke-$n$ adalah $U_n = a + (n-1)b$.',
        prompt:
          'Hitunglah nilai suku ke-10 ($U_{10}$) dari deret aritmetika tersebut! (Tuliskan angka saja)',
        points: 20,
        explanation:
          '$U_{10} = 5 + (10 - 1) \\times 3 = 5 + 27 = 32$.',
        acceptedAnswers: ['32', '32.0'],
        isNumeric: true,
      },
    ],
    sessions: [
      {
        id: 'sess-sample-locked',
        examId,
        studentId: 'stu-04',
        studentNis: '2026004',
        studentName: 'Dimas Arya Saputra',
        className: 'XII IPA 2',
        status: 'locked',
        startedAt: new Date(now.getTime() - 25 * 60 * 1000).toISOString(),
        submittedAt: null,
        lastSyncedAt: new Date(now.getTime() - 8 * 60 * 1000).toISOString(),
        answers: {
          'q-01': { type: 'multiple_choice', optionId: 'opt-1b' },
        },
        doubtfulQuestionIds: ['q-02'],
        violationCount: 3,
        violationLogs: [
          {
            id: 'v-1',
            type: 'fullscreen_exit',
            message: 'Keluar dari mode layar penuh (1/3)',
            timestamp: new Date(now.getTime() - 18 * 60 * 1000).toISOString(),
          },
          {
            id: 'v-2',
            type: 'tab_switch',
            message: 'Berpindah tab atau aplikasi lain (2/3)',
            timestamp: new Date(now.getTime() - 12 * 60 * 1000).toISOString(),
          },
          {
            id: 'v-3',
            type: 'window_blur',
            message: 'Jendela ujian kehilangan fokus (3/3) — Sesi dikunci otomatis',
            timestamp: new Date(now.getTime() - 8 * 60 * 1000).toISOString(),
          },
        ],
        score: null,
        maxScore: null,
        percentage: null,
        passed: null,
        correctCount: 0,
        wrongCount: 0,
        unansweredCount: 0,
        gradingBreakdown: [],
      },
      {
        id: 'sess-sample-submitted',
        examId,
        studentId: 'stu-05',
        studentNis: '2026005',
        studentName: 'Fathiya Nurul Huda',
        className: 'XII IPA 1',
        status: 'submitted',
        startedAt: new Date(now.getTime() - 40 * 60 * 1000).toISOString(),
        submittedAt: new Date(now.getTime() - 10 * 60 * 1000).toISOString(),
        lastSyncedAt: new Date(now.getTime() - 10 * 60 * 1000).toISOString(),
        answers: {
          'q-01': { type: 'multiple_choice', optionId: 'opt-1b' },
          'q-02': { type: 'complex_mc', optionIds: ['opt-2a', 'opt-2b'] },
          'q-03': { type: 'true_false', values: { 'tf-1': true, 'tf-2': false, 'tf-3': true } },
          'q-04': { type: 'matching', pairs: { 'm-l1': 'm-r2', 'm-l2': 'm-r3', 'm-l3': 'm-r1' } },
          'q-05': { type: 'short_answer', text: '32' },
        },
        doubtfulQuestionIds: [],
        violationCount: 0,
        violationLogs: [],
        score: 100,
        maxScore: 100,
        percentage: 100,
        passed: true,
        correctCount: 5,
        wrongCount: 0,
        unansweredCount: 0,
        gradingBreakdown: [],
      },
    ],
  };
}

class StoreManager {
  private db: PersistentDatabase;
  private flushTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.db = this.loadFromDisk();
  }

  private loadFromDisk(): PersistentDatabase {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as PersistentDatabase;
        if (parsed && parsed.school && Array.isArray(parsed.questions)) {
          return parsed;
        }
      }
    } catch {
      // Fallback to fresh seed if corrupted
    }
    const seed = createInitialSeed();
    this.persistSync(seed);
    return seed;
  }

  private persistSync(target: PersistentDatabase) {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tempFile = `${DB_FILE}.tmp`;
      fs.writeFileSync(tempFile, JSON.stringify(target, null, 2), 'utf-8');
      fs.renameSync(tempFile, DB_FILE);
    } catch {
      // Ignore write failures in read-only environments
    }
  }

  public scheduleSave() {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
    }
    this.flushTimer = setTimeout(() => {
      this.persistSync(this.db);
      this.flushTimer = null;
    }, 250);
  }

  public get state(): PersistentDatabase {
    return this.db;
  }

  public sanitizeQuestion(q: Question): SanitizedQuestion {
    return {
      id: q.id,
      examId: q.examId,
      orderIndex: q.orderIndex,
      type: q.type,
      subject: q.subject,
      stimulus: q.stimulus,
      stimulusImageUrl: q.stimulusImageUrl,
      prompt: q.prompt,
      points: q.points,
      options: q.options,
      statements: q.statements?.map((s) => ({ id: s.id, text: s.text })),
      leftItems: q.leftItems,
      rightItems: q.rightItems,
      isNumeric: q.isNumeric,
    };
  }
}

export const store = new StoreManager();

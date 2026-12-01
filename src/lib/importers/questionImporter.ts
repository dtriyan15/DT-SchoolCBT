import * as XLSX from 'xlsx';
import mammoth from 'mammoth';
import type {
  MatchingItem,
  Question,
  QuestionOption,
  QuestionType,
  TrueFalseStatement,
} from '../../types/cbt';

export interface ImportedQuestionPreview {
  valid: boolean;
  errors: string[];
  question: Partial<Question>;
  rowLabel: string;
}

function mapTypeLabel(raw: string): QuestionType | null {
  const norm = raw.trim().toLowerCase();
  if (norm === 'pg' || norm === 'pilihan berganda' || norm === 'multiple_choice') {
    return 'multiple_choice';
  }
  if (
    norm === 'pgk' ||
    norm === 'pilihan berganda kompleks' ||
    norm === 'kompleks' ||
    norm === 'complex_mc'
  ) {
    return 'complex_mc';
  }
  if (norm === 'bs' || norm === 'benar salah' || norm === 'benar/salah' || norm === 'true_false') {
    return 'true_false';
  }
  if (norm === 'jodoh' || norm === 'menjodohkan' || norm === 'matching') {
    return 'matching';
  }
  if (norm === 'isian' || norm === 'uraian singkat' || norm === 'short_answer') {
    return 'short_answer';
  }
  return null;
}

export function downloadQuestionExcelTemplate() {
  const rows = [
    {
      Tipe: 'PG',
      Mapel: 'Matematika',
      Stimulus: 'Diketahui persamaan kuadrat $x^2 - 5x + 6 = 0$.',
      Pertanyaan: 'Akar-akar persamaan kuadrat tersebut adalah...',
      OpsiA: '$x = 1$ dan $x = 6$',
      OpsiB: '$x = 2$ dan $x = 3$',
      OpsiC: '$x = -2$ dan $x = -3$',
      OpsiD: '$x = 1$ dan $x = -6$',
      OpsiE: '$x = 3$ dan $x = 4$',
      Kunci: 'B',
      Bobot: 20,
      Pembahasan: 'Faktorkan menjadi $(x-2)(x-3)=0$, sehingga $x=2$ atau $x=3$.',
    },
    {
      Tipe: 'PGK',
      Mapel: 'Fisika',
      Stimulus: 'Hukum Newton tentang gerak berlaku pada kerangka acuan inersial.',
      Pertanyaan: 'Pilih dua pernyataan yang benar mengenai Hukum II Newton ($F = m \\cdot a$):',
      OpsiA: 'Percepatan berbanding lurus dengan gaya total',
      OpsiB: 'Percepatan berbanding terbalik dengan massa benda',
      OpsiC: 'Satuan gaya dalam SI adalah Joule',
      OpsiD: 'Jika gaya total nol maka kecepatan selalu nol',
      OpsiE: '',
      Kunci: 'A,B',
      Bobot: 20,
      Pembahasan: 'Dari $a = \\frac{F}{m}$, $a \\propto F$ dan $a \\propto \\frac{1}{m}$.',
    },
    {
      Tipe: 'BS',
      Mapel: 'Kimia',
      Stimulus: 'Perhatikan sifat larutan asam dan basa pada suhu $25^\\circ\\text{C}$.',
      Pertanyaan: 'Tentukan Benar (B) atau Salah (S) untuk setiap pernyataan (pisahkan dengan |):',
      OpsiA: 'Larutan dengan $\\text{pH} = 3$ bersifat asam',
      OpsiB: 'Air murni memiliki $\\text{pH} = 7$',
      OpsiC: 'Larutan basa memiliki $\\text{pH} < 7$',
      OpsiD: '',
      OpsiE: '',
      Kunci: 'B,B,S',
      Bobot: 20,
      Pembahasan: 'Asam $\\text{pH} < 7$, netral $\\text{pH} = 7$, basa $\\text{pH} > 7$.',
    },
    {
      Tipe: 'JODOH',
      Mapel: 'Biologi',
      Stimulus: 'Organel sel eukariotik memiliki fungsi spesifik.',
      Pertanyaan: 'Pasangkan organel dengan fungsinya (Kiri di OpsiA-C format Kiri=Kanan):',
      OpsiA: 'Mitokondria=Respirasi seluler penghasil ATP',
      OpsiB: 'Kloroplas=Tempat berlangsungnya fotosintesis',
      OpsiC: 'Ribosom=Sintesis protein sel',
      OpsiD: '',
      OpsiE: '',
      Kunci: 'AUTO',
      Bobot: 20,
      Pembahasan: 'Setiap organel menjalankan metabolisme khas.',
    },
    {
      Tipe: 'ISIAN',
      Mapel: 'Matematika',
      Stimulus: 'Diketahui $\\log_{10}(1000) = n$.',
      Pertanyaan: 'Berapakah nilai $n$?',
      OpsiA: '',
      OpsiB: '',
      OpsiC: '',
      OpsiD: '',
      OpsiE: '',
      Kunci: '3|3.0',
      Bobot: 20,
      Pembahasan: '$10^3 = 1000$, maka $n = 3$.',
    },
  ];

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template_Bank_Soal');
  XLSX.writeFile(wb, 'Template_Import_Bank_Soal_CBT.xlsx');
}

export async function parseQuestionsFromExcel(
  file: File,
  examId: string
): Promise<ImportedQuestionPreview[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });

  return rows.map((row, index) => {
    const rowLabel = `Baris ${index + 2}`;
    const errors: string[] = [];
    const rawType = String(row['Tipe'] ?? row['tipe'] ?? '');
    const type = mapTypeLabel(rawType);
    if (!type) {
      errors.push(`Tipe soal "${rawType}" tidak dikenali (gunakan PG, PGK, BS, JODOH, atau ISIAN).`);
    }

    const prompt = String(row['Pertanyaan'] ?? row['pertanyaan'] ?? '').trim();
    if (!prompt) errors.push('Kolom Pertanyaan wajib diisi.');

    const subject = String(row['Mapel'] ?? row['mapel'] ?? 'Umum').trim() || 'Umum';
    const stimulus = String(row['Stimulus'] ?? row['stimulus'] ?? '').trim() || undefined;
    const explanation = String(row['Pembahasan'] ?? row['pembahasan'] ?? '').trim() || undefined;
    const pointsNum = Number(row['Bobot'] ?? row['bobot'] ?? 10);
    const points = Number.isFinite(pointsNum) && pointsNum > 0 ? pointsNum : 10;
    const kunci = String(row['Kunci'] ?? row['kunci'] ?? '').trim();

    const optValues = [
      { label: 'A', text: String(row['OpsiA'] ?? '').trim() },
      { label: 'B', text: String(row['OpsiB'] ?? '').trim() },
      { label: 'C', text: String(row['OpsiC'] ?? '').trim() },
      { label: 'D', text: String(row['OpsiD'] ?? '').trim() },
      { label: 'E', text: String(row['OpsiE'] ?? '').trim() },
    ].filter((o) => o.text.length > 0);

    const question: Partial<Question> = {
      examId,
      type: type ?? 'multiple_choice',
      subject,
      stimulus,
      prompt,
      points,
      explanation,
    };

    if (type === 'multiple_choice') {
      const options: QuestionOption[] = optValues.map((o, i) => ({
        id: `imp-${index}-opt-${i}`,
        label: o.label,
        text: o.text,
      }));
      if (options.length < 2) errors.push('PG minimal memiliki 2 opsi jawaban.');
      const matched = options.find((o) => o.label.toUpperCase() === kunci.toUpperCase());
      if (!matched) errors.push(`Kunci PG "${kunci}" tidak ditemukan pada opsi.`);
      question.options = options;
      question.correctOptionId = matched?.id;
    } else if (type === 'complex_mc') {
      const options: QuestionOption[] = optValues.map((o, i) => ({
        id: `imp-${index}-opt-${i}`,
        label: o.label,
        text: o.text,
      }));
      const keys = kunci
        .split(/[,;|]/)
        .map((k) => k.trim().toUpperCase())
        .filter(Boolean);
      const correctOptionIds = options
        .filter((o) => keys.includes(o.label.toUpperCase()))
        .map((o) => o.id);
      if (correctOptionIds.length === 0) errors.push('Kunci PGK harus merujuk ke huruf opsi (misal: A,B).');
      question.options = options;
      question.correctOptionIds = correctOptionIds;
    } else if (type === 'true_false') {
      const keyFlags = kunci
        .split(/[,;|]/)
        .map((k) => k.trim().toUpperCase())
        .filter(Boolean);
      const statements: TrueFalseStatement[] = optValues.map((o, i) => ({
        id: `imp-${index}-tf-${i}`,
        text: o.text,
        isTrue: keyFlags[i] === 'B' || keyFlags[i] === 'BENAR' || keyFlags[i] === 'TRUE',
      }));
      if (statements.length === 0) errors.push('BS minimal memiliki 1 pernyataan di OpsiA.');
      if (keyFlags.length < statements.length) {
        errors.push('Jumlah kunci B/S tidak sesuai dengan jumlah pernyataan.');
      }
      question.statements = statements;
    } else if (type === 'matching') {
      const leftItems: MatchingItem[] = [];
      const rightItems: MatchingItem[] = [];
      const correctPairs: Record<string, string> = {};
      optValues.forEach((o, i) => {
        const [leftText, rightText] = o.text.split('=').map((s) => s.trim());
        if (leftText && rightText) {
          const lid = `imp-${index}-l-${i}`;
          const rid = `imp-${index}-r-${i}`;
          leftItems.push({ id: lid, text: leftText });
          rightItems.push({ id: rid, text: rightText });
          correctPairs[lid] = rid;
        }
      });
      if (leftItems.length < 2) {
        errors.push('Menjodohkan minimal memiliki 2 pasangan format "Kiri=Kanan" pada OpsiA, OpsiB.');
      }
      question.leftItems = leftItems;
      question.rightItems = rightItems;
      question.correctPairs = correctPairs;
    } else if (type === 'short_answer') {
      const acceptedAnswers = kunci
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      if (acceptedAnswers.length === 0) {
        errors.push('Isian singkat wajib memiliki Kunci jawaban.');
      }
      question.acceptedAnswers = acceptedAnswers;
      question.isNumeric = acceptedAnswers.every((a) => !Number.isNaN(Number(a.replace(',', '.'))));
    }

    return {
      valid: errors.length === 0,
      errors,
      question,
      rowLabel,
    };
  });
}

export async function parseQuestionsFromWord(
  file: File,
  examId: string
): Promise<ImportedQuestionPreview[]> {
  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });
  const rawText = result.value ?? '';

  // Split blocks by === or numbered [TIPE: ...]
  const blocks = rawText
    .split(/(?:^|\n)={3,}(?:\n|$)|(?=\[TIPE:)/gi)
    .map((b) => b.trim())
    .filter((b) => b.length > 0 && /\[TIPE:/i.test(b));

  if (blocks.length === 0) {
    return [
      {
        valid: false,
        errors: [
          'Tidak ditemukan blok soal berformat [TIPE: PG|PGK|BS|JODOH|ISIAN]. Unduh panduan format Word untuk contoh struktur.',
        ],
        question: {},
        rowLabel: 'Dokumen Word',
      },
    ];
  }

  return blocks.map((block, index) => {
    const errors: string[] = [];
    const lines = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const tipeMatch = block.match(/\[TIPE:\s*([^\]]+)\]/i);
    const mapelMatch = block.match(/\[MAPEL:\s*([^\]]+)\]/i);
    const bobotMatch = block.match(/\[BOBOT:\s*(\d+)\]/i);
    const stimulusMatch = block.match(/\[STIMULUS:\s*([^\]]+)\]/i);
    const kunciMatch = block.match(/\[KUNCI:\s*([^\]]+)\]/i);
    const bahasMatch = block.match(/\[PEMBAHASAN:\s*([^\]]+)\]/i);
    const soalMatch = block.match(/\[SOAL:\s*([\s\S]*?)\](?=\s*(?:\n|[A-E]\.|\[|$))/i);

    const type = mapTypeLabel(tipeMatch?.[1] ?? '');
    if (!type) errors.push('Tag [TIPE: ...] tidak valid.');

    const prompt =
      soalMatch?.[1]?.trim() ||
      lines.find((l) => !l.startsWith('[') && !/^[A-E]\./i.test(l)) ||
      '';
    if (!prompt) errors.push('Teks pertanyaan [SOAL: ...] tidak ditemukan.');

    const optionLines = lines
      .map((l) => {
        const m = l.match(/^([A-E])\.\s*(.+)$/i);
        return m ? { label: m[1].toUpperCase(), text: m[2].trim() } : null;
      })
      .filter((x): x is { label: string; text: string } => x !== null);

    const kunci = kunciMatch?.[1]?.trim() ?? '';
    const question: Partial<Question> = {
      examId,
      type: type ?? 'multiple_choice',
      subject: mapelMatch?.[1]?.trim() || 'Umum',
      stimulus: stimulusMatch?.[1]?.trim(),
      prompt,
      points: bobotMatch ? Number(bobotMatch[1]) : 10,
      explanation: bahasMatch?.[1]?.trim(),
    };

    if (type === 'multiple_choice') {
      const options = optionLines.map((o, i) => ({
        id: `doc-${index}-opt-${i}`,
        label: o.label,
        text: o.text,
      }));
      const matched = options.find((o) => o.label === kunci.toUpperCase());
      if (options.length < 2) errors.push('PG minimal butuh 2 opsi (A., B.).');
      if (!matched) errors.push(`Kunci "${kunci}" tidak cocok dengan opsi.`);
      question.options = options;
      question.correctOptionId = matched?.id;
    } else if (type === 'complex_mc') {
      const options = optionLines.map((o, i) => ({
        id: `doc-${index}-opt-${i}`,
        label: o.label,
        text: o.text,
      }));
      const keys = kunci.split(/[,;|]/).map((k) => k.trim().toUpperCase());
      question.options = options;
      question.correctOptionIds = options.filter((o) => keys.includes(o.label)).map((o) => o.id);
      if ((question.correctOptionIds?.length ?? 0) === 0) {
        errors.push('Kunci PGK minimal memilih 1 huruf opsi.');
      }
    } else if (type === 'true_false') {
      const flags = kunci.split(/[,;|]/).map((k) => k.trim().toUpperCase());
      question.statements = optionLines.map((o, i) => ({
        id: `doc-${index}-tf-${i}`,
        text: o.text,
        isTrue: flags[i] === 'B' || flags[i] === 'BENAR',
      }));
      if ((question.statements?.length ?? 0) === 0) {
        errors.push('BS butuh minimal 1 pernyataan diawali huruf A., B., dst.');
      }
    } else if (type === 'matching') {
      const leftItems: MatchingItem[] = [];
      const rightItems: MatchingItem[] = [];
      const correctPairs: Record<string, string> = {};
      optionLines.forEach((o, i) => {
        const [l, r] = o.text.split('=').map((s) => s.trim());
        if (l && r) {
          const lid = `doc-${index}-l-${i}`;
          const rid = `doc-${index}-r-${i}`;
          leftItems.push({ id: lid, text: l });
          rightItems.push({ id: rid, text: r });
          correctPairs[lid] = rid;
        }
      });
      if (leftItems.length < 2) errors.push('JODOH butuh minimal 2 baris format "A. Kiri = Kanan".');
      question.leftItems = leftItems;
      question.rightItems = rightItems;
      question.correctPairs = correctPairs;
    } else if (type === 'short_answer') {
      const acc = kunci.split('|').map((s) => s.trim()).filter(Boolean);
      if (acc.length === 0) errors.push('ISIAN butuh [KUNCI: jawaban].');
      question.acceptedAnswers = acc;
      question.isNumeric = acc.every((a) => !Number.isNaN(Number(a.replace(',', '.'))));
    }

    return {
      valid: errors.length === 0,
      errors,
      question,
      rowLabel: `Blok Soal #${index + 1}`,
    };
  });
}

export function downloadWordFormatGuide() {
  const content = `PANDUAN FORMAT IMPORT SOAL WORD (.DOCX) - DTSHOOL
Simpan dokumen berisi blok-blok di bawah ini sebagai file .docx di Microsoft Word / LibreOffice Writer:

[TIPE: PG]
[MAPEL: Fisika]
[BOBOT: 20]
[STIMULUS: Sebuah benda bermassa $m = 2\\text{ kg}$ bergerak dengan kecepatan $v = 10\\text{ m/s}$.]
[SOAL: Berapakah energi kinetik $E_k = \\frac{1}{2}mv^2$ benda tersebut?]
A. $50\\text{ Joule}$
B. $100\\text{ Joule}$
C. $150\\text{ Joule}$
D. $200\\text{ Joule}$
[KUNCI: B]
[PEMBAHASAN: $E_k = \\frac{1}{2}(2)(10)^2 = 100\\text{ J}$.]

===

[TIPE: ISIAN]
[MAPEL: Matematika]
[BOBOT: 20]
[SOAL: Hitung hasil dari $\\sqrt{144} + 2^3$!]
[KUNCI: 20]
[PEMBAHASAN: $12 + 8 = 20$.]
`;
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'Panduan_Format_Soal_Word_CBT.txt';
  a.click();
  URL.revokeObjectURL(url);
}

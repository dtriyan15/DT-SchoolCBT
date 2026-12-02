import type {
  ExamSchedule,
  ExamSession,
  GoogleSheetsTabMapping,
  Question,
  SchoolProfile,
  Student,
} from '../../types/cbt';

export interface DriveSpreadsheetItem {
  id: string;
  name: string;
  webViewLink?: string;
  modifiedTime?: string;
}

export interface SheetTabInfo {
  sheetId: number;
  title: string;
  index: number;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl: string;
  sheets: SheetTabInfo[];
}

export interface SheetMigrationReport {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  syncedAt: string;
  createdTabs: string[];
  counts: {
    schoolRows: number;
    studentRows: number;
    questionRows: number;
    examRows: number;
    recapRows: number;
  };
}

export function extractSpreadsheetId(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,120})/);
  if (urlMatch?.[1]) return urlMatch[1];
  if (/^[a-zA-Z0-9_-]{10,120}$/.test(trimmed)) return trimmed;
  return null;
}

async function googleApiJson<T>(url: string, accessToken: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      (data as { error?: { message?: string } })?.error?.message ||
      `Permintaan Google API gagal (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export async function listUserSpreadsheets(accessToken: string): Promise<DriveSpreadsheetItem[]> {
  const query = encodeURIComponent(
    "mimeType='application/vnd.google-apps.spreadsheet' and trashed=false"
  );
  const fields = encodeURIComponent('files(id,name,webViewLink,modifiedTime)');
  const url = `https://www.googleapis.com/drive/v3/files?q=${query}&fields=${fields}&pageSize=25&orderBy=modifiedTime%20desc`;
  const data = await googleApiJson<{ files?: DriveSpreadsheetItem[] }>(url, accessToken);
  return data.files ?? [];
}

export async function fetchSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string
): Promise<SpreadsheetMetadata> {
  const fields = encodeURIComponent(
    'spreadsheetId,properties.title,spreadsheetUrl,sheets.properties(sheetId,title,index)'
  );
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=${fields}`;
  const data = await googleApiJson<{
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{ properties?: SheetTabInfo }>;
  }>(url, accessToken);

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Google Spreadsheet',
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheets: (data.sheets ?? [])
      .map((s) => s.properties)
      .filter((p): p is SheetTabInfo => Boolean(p && p.title)),
  };
}

export async function readSheetPreview(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string
): Promise<string[][]> {
  const range = encodeURIComponent(`'${sheetTitle.replace(/'/g, "''")}'!A1:M25`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${range}`;
  const data = await googleApiJson<{ values?: string[][] }>(url, accessToken);
  return data.values ?? [];
}

export async function createDtshoolSpreadsheet(
  accessToken: string,
  schoolName: string,
  tabs: GoogleSheetsTabMapping
): Promise<SpreadsheetMetadata> {
  const uniqueTabs = Array.from(
    new Set([tabs.schoolTab, tabs.studentsTab, tabs.questionsTab, tabs.examsTab, tabs.recapTab])
  );
  const title = `Database_DTShool_${schoolName.replace(/[^\w\s-]/g, '').trim() || 'CBT'}`.slice(0, 80);

  const data = await googleApiJson<{
    spreadsheetId: string;
    properties?: { title?: string };
    spreadsheetUrl?: string;
    sheets?: Array<{ properties?: SheetTabInfo }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: uniqueTabs.map((t, idx) => ({
        properties: { title: t, index: idx },
      })),
    }),
  });

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || title,
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
    sheets: (data.sheets ?? [])
      .map((s) => s.properties)
      .filter((p): p is SheetTabInfo => Boolean(p && p.title)),
  };
}

function escapeSheetRange(tabName: string, rangeA1: string): string {
  return `'${tabName.replace(/'/g, "''")}'!${rangeA1}`;
}

export async function migrateAllToGoogleSheets(
  accessToken: string,
  spreadsheetId: string,
  tabs: GoogleSheetsTabMapping,
  payload: {
    school: SchoolProfile;
    students: Student[];
    exams: ExamSchedule[];
    questions: Question[];
    sessions: ExamSession[];
  }
): Promise<SheetMigrationReport> {
  const meta = await fetchSpreadsheetMetadata(accessToken, spreadsheetId);
  const existingTitles = new Set(meta.sheets.map((s) => s.title));
  const targetTabs = Array.from(
    new Set([tabs.schoolTab, tabs.studentsTab, tabs.questionsTab, tabs.examsTab, tabs.recapTab])
  );
  const missingTabs = targetTabs.filter((t) => !existingTitles.has(t));

  if (missingTabs.length > 0) {
    await googleApiJson(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map((t) => ({
            addSheet: { properties: { title: t } },
          })),
        }),
      }
    );
  }

  // Clear existing data in the 5 target tabs before writing clean tables
  await googleApiJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: targetTabs.map((t) => escapeSheetRange(t, 'A1:Z5000')),
      }),
    }
  );

  const schoolValues: (string | number | boolean)[][] = [
    ['Parameter', 'Nilai'],
    ['Nama Lembaga', payload.school.name],
    ['Jenis Satuan Pendidikan', payload.school.institutionType],
    ['NPSN', payload.school.npsn],
    ['Tahun Ajaran', payload.school.academicYear],
    ['Semester', payload.school.semester],
    ['KKM', payload.school.kkm],
    ['Kepala Lembaga', payload.school.headmasterName],
    ['Alamat', payload.school.address],
    ['Terakhir Sinkron', new Date().toLocaleString('id-ID')],
  ];

  const studentValues: (string | number | boolean)[][] = [
    ['ID', 'NIS', 'Nama_Peserta', 'Kelas', 'Ruang', 'No_Kursi', 'Kode_Kartu'],
    ...payload.students.map((s) => [
      s.id,
      s.nis,
      s.name,
      s.className,
      s.room,
      s.seatNumber,
      s.accessCode,
    ]),
  ];

  const questionValues: (string | number | boolean)[][] = [
    [
      'ID',
      'ID_Jadwal',
      'No_Urut',
      'Tipe_Soal',
      'Mata_Pelajaran',
      'Stimulus',
      'URL_Gambar',
      'Pertanyaan',
      'Bobot',
      'Opsi_Atau_Pernyataan_JSON',
      'Kunci_Jawaban_JSON',
      'Pembahasan',
    ],
    ...payload.questions.map((q) => [
      q.id,
      q.examId,
      q.orderIndex,
      q.type,
      q.subject,
      q.stimulus ?? '',
      q.stimulusImageUrl && !q.stimulusImageUrl.startsWith('data:') ? q.stimulusImageUrl : '',
      q.prompt,
      q.points,
      JSON.stringify({
        options: q.options ?? null,
        statements: q.statements ?? null,
        leftItems: q.leftItems ?? null,
        rightItems: q.rightItems ?? null,
        isNumeric: q.isNumeric ?? false,
      }),
      JSON.stringify({
        correctOptionId: q.correctOptionId ?? null,
        correctOptionIds: q.correctOptionIds ?? null,
        correctPairs: q.correctPairs ?? null,
        acceptedAnswers: q.acceptedAnswers ?? null,
      }),
      q.explanation ?? '',
    ]),
  ];

  const examValues: (string | number | boolean)[][] = [
    [
      'ID',
      'Judul_Asesmen',
      'Mata_Pelajaran',
      'Token',
      'Durasi_Menit',
      'Status',
      'Maks_Pelanggaran',
      'Tampil_Nilai',
      'Tampil_Reviu',
      'Acak_Soal',
    ],
    ...payload.exams.map((e) => [
      e.id,
      e.title,
      e.subject,
      e.token,
      e.durationMinutes,
      e.status,
      e.maxViolations,
      e.showResultToStudent ? 'YA' : 'TIDAK',
      e.showReviewToStudent ? 'YA' : 'TIDAK',
      e.randomizeQuestions ? 'YA' : 'TIDAK',
    ]),
  ];

  const recapValues: (string | number | boolean)[][] = [
    [
      'ID_Sesi',
      'NIS',
      'Nama_Peserta',
      'Kelas',
      'Status_Sesi',
      'Skor',
      'Skor_Maksimal',
      'Nilai_Akhir',
      'Keterangan_KKM',
      'Benar',
      'Salah',
      'Kosong',
      'Pelanggaran',
      'Waktu_Submit',
    ],
    ...payload.sessions.map((s) => [
      s.id,
      s.studentNis,
      s.studentName,
      s.className,
      s.status === 'submitted' ? 'Selesai' : s.status === 'locked' ? 'Terkunci' : 'Mengerjakan',
      s.score ?? 0,
      s.maxScore ?? 100,
      s.percentage ?? 0,
      s.status === 'submitted' ? (s.passed ? 'LULUS' : 'BELUM LULUS') : '-',
      s.correctCount,
      s.wrongCount,
      s.unansweredCount,
      s.violationCount,
      s.submittedAt ? new Date(s.submittedAt).toLocaleString('id-ID') : '-',
    ]),
  ];

  await googleApiJson(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: escapeSheetRange(tabs.schoolTab, 'A1'), values: schoolValues },
          { range: escapeSheetRange(tabs.studentsTab, 'A1'), values: studentValues },
          { range: escapeSheetRange(tabs.questionsTab, 'A1'), values: questionValues },
          { range: escapeSheetRange(tabs.examsTab, 'A1'), values: examValues },
          { range: escapeSheetRange(tabs.recapTab, 'A1'), values: recapValues },
        ],
      }),
    }
  );

  return {
    spreadsheetId: meta.spreadsheetId,
    spreadsheetTitle: meta.title,
    spreadsheetUrl: meta.spreadsheetUrl,
    syncedAt: new Date().toISOString(),
    createdTabs: missingTabs,
    counts: {
      schoolRows: schoolValues.length - 1,
      studentRows: payload.students.length,
      questionRows: payload.questions.length,
      examRows: payload.exams.length,
      recapRows: payload.sessions.length,
    },
  };
}

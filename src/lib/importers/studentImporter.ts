import * as XLSX from 'xlsx';

export interface ImportedStudentPreview {
  valid: boolean;
  error?: string;
  nis: string;
  name: string;
  className: string;
  room: string;
  seatNumber: string;
}

export function downloadStudentExcelTemplate() {
  const rows = [
    {
      NIS: '2026010',
      Nama: 'Rafi Pratama Putra',
      Kelas: 'XII IPA 1',
      Ruang: 'Lab Komputer 01',
      NoKursi: '10',
    },
    {
      NIS: '2026011',
      Nama: 'Nabila Zahra Aulia',
      Kelas: 'XII IPA 2',
      Ruang: 'Lab Komputer 02',
      NoKursi: '11',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Template_Peserta');
  XLSX.writeFile(wb, 'Template_Import_Peserta_CBT.xlsx');
}

export async function parseStudentsFromExcel(file: File): Promise<ImportedStudentPreview[]> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName], {
    defval: '',
  });

  return rows.map((row) => {
    const nis = String(row['NIS'] ?? row['nis'] ?? '').trim();
    const name = String(row['Nama'] ?? row['nama'] ?? '').trim();
    const className = String(row['Kelas'] ?? row['kelas'] ?? 'XII').trim() || 'XII';
    const room = String(row['Ruang'] ?? row['ruang'] ?? 'Ruang 01').trim() || 'Ruang 01';
    const seatNumber = String(row['NoKursi'] ?? row['Kursi'] ?? '01').trim() || '01';

    const valid = nis.length > 0 && name.length > 0;
    return {
      valid,
      error: valid ? undefined : 'NIS dan Nama wajib diisi.',
      nis,
      name,
      className,
      room,
      seatNumber,
    };
  });
}

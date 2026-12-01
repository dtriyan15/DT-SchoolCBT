import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import type { ExamSchedule, ExamSession, SchoolProfile, Student } from '../../types/cbt';

export function exportScoresToExcel(
  school: SchoolProfile,
  exam: ExamSchedule,
  sessions: ExamSession[],
  filterLabel?: string
) {
  const recapRows = sessions.map((s, idx) => ({
    No: idx + 1,
    NIS: s.studentNis,
    Nama_Peserta: s.studentName,
    Kelas: s.className,
    Status_Sesi:
      s.status === 'submitted'
        ? 'Selesai'
        : s.status === 'locked'
          ? 'Terkunci'
          : 'Sedang Mengerjakan',
    Skor_Diperoleh: s.score ?? 0,
    Skor_Maksimal: s.maxScore ?? 100,
    Nilai_Akhir: s.percentage ?? 0,
    KKM: school.kkm,
    Keterangan_KKM:
      s.status === 'submitted' ? (s.passed ? 'LULUS' : 'BELUM LULUS') : '-',
    Benar: s.correctCount,
    Salah_Parsial: s.wrongCount,
    Kosong: s.unansweredCount,
    Jumlah_Pelanggaran: s.violationCount,
    Waktu_Submit: s.submittedAt ? new Date(s.submittedAt).toLocaleString('id-ID') : '-',
  }));

  const submitted = sessions.filter((s) => s.status === 'submitted' && s.percentage !== null);
  const scores = submitted.map((s) => s.percentage ?? 0);
  const avg = scores.length > 0 ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100 : 0;
  const maxVal = scores.length > 0 ? Math.max(...scores) : 0;
  const minVal = scores.length > 0 ? Math.min(...scores) : 0;

  const summaryRows = [
    { Keterangan: 'Nama Lembaga', Nilai: school.name },
    { Keterangan: 'Tahun Ajaran / Semester', Nilai: `${school.academicYear} (${school.semester})` },
    { Keterangan: 'Nama Asesmen', Nilai: exam.title },
    { Keterangan: 'Mata Pelajaran', Nilai: exam.subject },
    { Keterangan: 'Filter Aktif', Nilai: filterLabel || 'Semua Data' },
    { Keterangan: 'KKM', Nilai: school.kkm },
    { Keterangan: 'Peserta Ditampilkan', Nilai: sessions.length },
    { Keterangan: 'Sudah Submit', Nilai: submitted.length },
    { Keterangan: 'Rata-Rata Nilai', Nilai: avg },
    { Keterangan: 'Nilai Tertinggi', Nilai: maxVal },
    { Keterangan: 'Nilai Terendah', Nilai: minVal },
  ];

  const wb = XLSX.utils.book_new();
  const wsRecap = XLSX.utils.json_to_sheet(recapRows);
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsRecap, 'Rekap_Nilai');
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Statistik_Asesmen');

  const safeTitle = exam.subject.replace(/[^a-z0-9]/gi, '_').slice(0, 24);
  XLSX.writeFile(wb, `Rekap_Nilai_${safeTitle}.xlsx`);
}

export function exportScoresToPdf(
  school: SchoolProfile,
  exam: ExamSchedule,
  sessions: ExamSession[],
  filterLabel?: string
) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });

  let textStartX = 14;
  if (school.logoUrl) {
    const fmt = detectImageFormat(school.logoUrl);
    if (fmt) {
      try {
        doc.addImage(school.logoUrl, fmt, 14, 10, 16, 16);
        textStartX = 34;
      } catch {
        // skip logo
      }
    }
  }

  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(school.name.toUpperCase(), textStartX, 16);

  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `NPSN: ${school.npsn} · Tahun Ajaran ${school.academicYear} (${school.semester}) · KKM: ${school.kkm}`,
    textStartX,
    21.5
  );
  doc.text(`Rekap Hasil: ${exam.title} (${exam.subject})`, textStartX, 26.5);
  if (filterLabel) {
    doc.setFontSize(8.5);
    doc.setTextColor(8, 145, 178);
    doc.text(`Filter: ${filterLabel}`, 14, 32);
    doc.setTextColor(15, 23, 42);
  }

  const body = sessions.map((s, idx) => [
    String(idx + 1),
    s.studentNis,
    s.studentName,
    s.className,
    s.status === 'submitted' ? 'Selesai' : s.status === 'locked' ? 'Terkunci' : 'Aktif',
    s.percentage !== null ? `${s.percentage.toFixed(1)}` : '-',
    s.status === 'submitted' ? (s.passed ? 'Lulus' : 'Belum Lulus') : '-',
    `${s.correctCount}/${s.wrongCount}/${s.unansweredCount}`,
    String(s.violationCount),
  ]);

  autoTable(doc, {
    startY: filterLabel ? 36 : 32,
    head: [['No', 'NIS', 'Nama Peserta', 'Kelas', 'Status', 'Nilai', 'Ket. KKM', 'B/S/K', 'Pelanggaran']],
    body,
    styles: { fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  const finalY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 150;
  doc.setFontSize(9);
  doc.text(`Kepala ${school.institutionType}: ${school.headmasterName}`, 14, finalY + 14);
  doc.text(`Dicetak pada: ${new Date().toLocaleString('id-ID')}`, 210, finalY + 14);

  const safeTitle = exam.subject.replace(/[^a-z0-9]/gi, '_').slice(0, 24);
  doc.save(`Laporan_Nilai_${safeTitle}.pdf`);
}

export async function exportStudentCardsPdf(
  school: SchoolProfile,
  exam: ExamSchedule,
  students: Student[],
  filterSuffix?: string
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const cardWidth = 90;
  const cardHeight = 60;
  const marginX = 12;
  const marginY = 12;
  const gapX = 6;
  const gapY = 6;

  for (let idx = 0; idx < students.length; idx++) {
    const student = students[idx];
    const pageIdx = idx % 8;
    if (idx > 0 && pageIdx === 0) {
      doc.addPage();
    }
    const col = pageIdx % 2;
    const row = Math.floor(pageIdx / 2);
    const x = marginX + col * (cardWidth + gapX);
    const y = marginY + row * (cardHeight + gapY);

    doc.setDrawColor(51, 65, 85);
    doc.setLineWidth(0.35);
    doc.roundedRect(x, y, cardWidth, cardHeight, 2, 2);

    // Header band
    doc.setFillColor(15, 23, 42);
    doc.rect(x, y, cardWidth, 13, 'F');

    let headerTextX = x + 3.5;
    if (school.logoUrl) {
      const fmt = detectImageFormat(school.logoUrl);
      if (fmt) {
        try {
          doc.addImage(school.logoUrl, fmt, x + 3, y + 2, 9, 9);
          headerTextX = x + 14;
        } catch {
          // ignore
        }
      }
    }

    doc.setTextColor(255, 255, 255);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.text('KARTU PESERTA ASESMEN DTShool', headerTextX, y + 5.5);
    doc.setFontSize(6.8);
    doc.setFont('helvetica', 'normal');
    doc.text(`${school.name.slice(0, 34)} · TA ${school.academicYear}`, headerTextX, y + 10);

    // Left details
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(7.5);
    const rows: [string, string][] = [
      ['Nama', student.name],
      ['NIS / ID', student.nis],
      ['Kelas', student.className],
      ['Ruang / Kursi', `${student.room} / ${student.seatNumber}`],
      ['Kode Kartu', student.accessCode],
      ['Token Aktif', exam.token],
    ];
    let curY = y + 19;
    rows.forEach(([k, v]) => {
      doc.setFont('helvetica', 'normal');
      doc.text(k, x + 3.5, curY);
      doc.setFont('helvetica', 'bold');
      doc.text(`: ${v.slice(0, 22)}`, x + 21, curY);
      curY += 6.2;
    });

    // Right QR Code
    const qrPayload = `DTSHOOL|NIS:${student.nis}|KODE:${student.accessCode}|KELAS:${student.className}|RUANG:${student.room}|TOKEN:${exam.token}`;
    try {
      const qrDataUrl = await QRCode.toDataURL(qrPayload, {
        width: 180,
        margin: 1,
        errorCorrectionLevel: 'M',
      });
      doc.addImage(qrDataUrl, 'PNG', x + cardWidth - 25, y + 17, 22, 22);
      doc.setFontSize(5.8);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100, 116, 139);
      doc.text('QR Verifikasi', x + cardWidth - 14, y + 42, { align: 'center' });
    } catch {
      // ignore QR fallback
    }
  }

  const safeSuffix = filterSuffix
    ? filterSuffix.replace(/[^a-z0-9]/gi, '_').slice(0, 30)
    : school.npsn;
  doc.save(`Kartu_Peserta_${safeSuffix}.pdf`);
}

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' | null {
  if (/^data:image\/png;base64,/i.test(dataUrl)) return 'PNG';
  if (/^data:image\/(jpeg|jpg);base64,/i.test(dataUrl)) return 'JPEG';
  if (/^data:image\/webp;base64,/i.test(dataUrl)) return 'WEBP';
  return null;
}

export function exportStudentExamProofPdf(
  school: SchoolProfile,
  exam: ExamSchedule,
  student: Pick<Student, 'nis' | 'name' | 'className' | 'room' | 'seatNumber' | 'accessCode'>,
  session: ExamSession,
  forceShowScore = false
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Kop Lembaga
  let textStartX = 14;
  if (school.logoUrl) {
    const fmt = detectImageFormat(school.logoUrl);
    if (fmt) {
      try {
        doc.addImage(school.logoUrl, fmt, 14, 12, 18, 18);
        textStartX = 36;
      } catch {
        // Skip logo if unsupported in browser canvas
      }
    }
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(school.name.toUpperCase(), textStartX, 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `NPSN: ${school.npsn} · Tahun Ajaran ${school.academicYear} (Semester ${school.semester})`,
    textStartX,
    22
  );
  if (school.address) {
    doc.text(school.address, textStartX, 26.5);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(8, 145, 178);
  doc.text('DTShool CBT', pageWidth - 14, 17, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text('Bukti Administrasi', pageWidth - 14, 22, { align: 'right' });

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.6);
  doc.line(14, 33, pageWidth - 14, 33);
  doc.setLineWidth(0.2);
  doc.line(14, 34.2, pageWidth - 14, 34.2);

  // Judul Dokumen
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text(
    'SURAT BUKTI PELAKSANAAN & HASIL ASESMEN BERBASIS KOMPUTER',
    pageWidth / 2,
    43,
    { align: 'center' }
  );

  const startedText = session.startedAt
    ? new Date(session.startedAt).toLocaleString('id-ID')
    : '-';
  const submittedText = session.submittedAt
    ? new Date(session.submittedAt).toLocaleString('id-ID')
    : '-';

  // Identitas Peserta & Sesi Ujian
  autoTable(doc, {
    startY: 49,
    theme: 'grid',
    styles: { fontSize: 9, cellPadding: 2.5, textColor: [15, 23, 42] },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 46, fillColor: [248, 250, 252] },
      1: { cellWidth: 'auto' },
    },
    body: [
      ['Nama Peserta', student.name],
      ['NIS / ID Peserta', student.nis],
      ['Kelas', student.className],
      ['Ruang / No. Kursi', `${student.room} / No. ${student.seatNumber}`],
      ['Nama Asesmen', exam.title],
      ['Mata Pelajaran', exam.subject],
      ['Waktu Mulai', startedText],
      ['Waktu Selesai', submittedText],
      ['Status Pelaksanaan', 'SELESAI & TERSINKRONISASI'],
      ['Pelanggaran Integritas', `${session.violationCount} kali tercatat`],
      ['Kode Verifikasi Sesi', session.id.toUpperCase()],
    ],
  });

  const afterInfoY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 130;

  const canShowScore = forceShowScore || exam.showResultToStudent;

  // Kotak Ringkasan Nilai
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(14, afterInfoY + 6, pageWidth - 28, 28, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text('RINGKASAN HASIL PENILAIAN OTOMATIS', 18, afterInfoY + 13);

  if (canShowScore) {
    const nilai = (session.percentage ?? 0).toFixed(1);
    const kkmStatus = session.passed ? 'LULUS KKM' : 'BELUM MENCAPAI KKM';
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(
      `Nilai Akhir: ${nilai} (Skor ${session.score ?? 0} / ${session.maxScore ?? 100})   ·   KKM: ${school.kkm}   ·   Status: ${kkmStatus}`,
      18,
      afterInfoY + 21
    );
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(
      `Rincian Butir: Benar ${session.correctCount}   ·   Salah/Parsial ${session.wrongCount}   ·   Tidak Dijawab ${session.unansweredCount}`,
      18,
      afterInfoY + 28
    );
  } else {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text(
      'Pelaksanaan ujian telah terekam sah. Nilai resmi diumumkan oleh Panitia Ujian / Wali Kelas.',
      18,
      afterInfoY + 22
    );
  }

  let currentY = afterInfoY + 40;

  // Tabel Rincian Jawaban (bila diaktifkan dan tersedia)
  if (
    (forceShowScore || exam.showReviewToStudent) &&
    session.gradingBreakdown &&
    session.gradingBreakdown.length > 0
  ) {
    const typeLabel: Record<string, string> = {
      multiple_choice: 'Pilihan Berganda',
      complex_mc: 'PG Kompleks',
      true_false: 'Benar/Salah',
      matching: 'Menjodohkan',
      short_answer: 'Uraian Singkat',
    };
    const statusLabel: Record<string, string> = {
      correct: 'Benar',
      partial: 'Benar Sebagian',
      wrong: 'Kurang Tepat',
      unanswered: 'Kosong',
    };

    autoTable(doc, {
      startY: currentY,
      head: [['No', 'Tipe Soal', 'Status', 'Poin']],
      body: session.gradingBreakdown.map((item) => [
        String(item.orderIndex),
        typeLabel[item.type] ?? item.type,
        statusLabel[item.status] ?? item.status,
        `${item.earnedPoints} / ${item.maxPoints}`,
      ]),
      styles: { fontSize: 8.5, cellPadding: 2 },
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
    });

    currentY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ??
        currentY) + 10;
  }

  // Pengesahan Administrasi Sekolah
  if (currentY > 250) {
    doc.addPage();
    currentY = 24;
  }

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Dicetak pada: ${new Date().toLocaleString('id-ID')}`, 14, currentY + 4);
  doc.text(`Mengetahui,`, pageWidth - 72, currentY + 4);
  doc.text(`Kepala ${school.institutionType} / Proktor`, pageWidth - 72, currentY + 9);

  doc.setFont('helvetica', 'bold');
  doc.text(school.headmasterName || 'Panitia Pelaksana Asesmen', pageWidth - 72, currentY + 26);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Dokumen ini dicetak otomatis oleh sistem DTShool sebagai bukti sah administrasi sekolah (ID Sesi: ${session.id}).`,
    14,
    285
  );

  const safeNis = student.nis.replace(/[^a-z0-9]/gi, '_');
  const safeName = student.name.replace(/[^a-z0-9]/gi, '_').slice(0, 24);
  doc.save(`Bukti_Hasil_Ujian_${safeNis}_${safeName}.pdf`);
}


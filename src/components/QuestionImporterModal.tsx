import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, FileText, Upload, X } from 'lucide-react';
import {
  downloadQuestionExcelTemplate,
  downloadWordFormatGuide,
  parseQuestionsFromExcel,
  parseQuestionsFromWord,
  type ImportedQuestionPreview,
} from '../lib/importers/questionImporter';
import type { Question } from '../types/cbt';
import { KatexRenderer } from './KatexRenderer';

interface QuestionImporterModalProps {
  examId: string;
  onClose: () => void;
  onImportConfirm: (questions: Partial<Question>[]) => Promise<void>;
}

export const QuestionImporterModal: React.FC<QuestionImporterModalProps> = ({
  examId,
  onClose,
  onImportConfirm,
}) => {
  const [sourceTab, setSourceTab] = useState<'excel' | 'word'>('excel');
  const [previews, setPreviews] = useState<ImportedQuestionPreview[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setParsing(true);
    try {
      const result =
        sourceTab === 'excel'
          ? await parseQuestionsFromExcel(file, examId)
          : await parseQuestionsFromWord(file, examId);
      setPreviews(result);
    } finally {
      setParsing(false);
    }
  };

  const validQuestions = previews.filter((p) => p.valid).map((p) => p.question);

  const handleCommitImport = async () => {
    if (validQuestions.length === 0) return;
    setImporting(true);
    try {
      await onImportConfirm(validQuestions);
      onClose();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
      <div className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl border border-slate-800 bg-[#0F172A] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-5">
          <div>
            <h2 className="text-lg font-bold text-white">Impor Bank Soal (Excel & Word)</h2>
            <p className="text-xs text-slate-400">
              Mendukung 5 tipe soal dan rumus KaTeX dengan pratinjau validasi sebelum masuk bank soal.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="flex items-center gap-2 p-1 rounded-xl bg-[#090D16] border border-slate-800 w-fit mb-5">
          <button
            type="button"
            onClick={() => {
              setSourceTab('excel');
              setPreviews([]);
              setFileName(null);
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              sourceTab === 'excel' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            <FileSpreadsheet className="h-4 w-4" />
            Impor Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => {
              setSourceTab('word');
              setPreviews([]);
              setFileName(null);
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
              sourceTab === 'word' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            <FileText className="h-4 w-4" />
            Impor Word (.docx)
          </button>
        </div>

        {/* Upload & Template Controls */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed border-slate-700 bg-[#090D16] p-5 mb-5">
          <div className="space-y-1">
            <p className="text-sm font-medium text-white">
              {sourceTab === 'excel'
                ? 'Unggah berkas spreadsheet (.xlsx / .xls)'
                : 'Unggah dokumen Microsoft Word (.docx)'}
            </p>
            <p className="text-xs text-slate-400">
              {fileName ? `Berkas dipilih: ${fileName}` : 'Belum ada berkas yang dipilih'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={
                sourceTab === 'excel' ? downloadQuestionExcelTemplate : downloadWordFormatGuide
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-[#111827] px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-slate-600"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              {sourceTab === 'excel' ? 'Unduh Template Excel' : 'Unduh Panduan Word'}
            </button>

            <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-xl bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400">
              <Upload className="h-3.5 w-3.5" />
              {parsing ? 'Memproses...' : 'Pilih Berkas'}
              <input
                type="file"
                accept={sourceTab === 'excel' ? '.xlsx,.xls' : '.docx'}
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {/* Pratinjau Validasi */}
        <div className="flex-1 overflow-y-auto space-y-3 pr-1">
          {previews.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#090D16] p-8 text-center text-xs text-slate-400">
              Pilih berkas untuk melihat pratinjau validasi soal & render rumus KaTeX sebelum disimpan.
            </div>
          ) : (
            previews.map((item, idx) => (
              <div
                key={idx}
                className={`rounded-xl border p-4 space-y-2 ${
                  item.valid
                    ? 'border-emerald-500/30 bg-emerald-500/5'
                    : 'border-rose-500/30 bg-rose-500/5'
                }`}
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">
                    {item.rowLabel} · {item.question.type ?? '-'} · {item.question.subject ?? '-'}
                  </span>
                  {item.valid ? (
                    <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Valid (Bobot {item.question.points})
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-rose-400 font-medium">
                      <AlertTriangle className="h-3.5 w-3.5" /> Perlu Perbaikan
                    </span>
                  )}
                </div>

                {item.question.prompt && (
                  <div className="text-xs text-slate-200">
                    <KatexRenderer content={item.question.prompt} />
                  </div>
                )}

                {item.errors.length > 0 && (
                  <ul className="text-xs text-rose-300 list-disc pl-4 space-y-0.5">
                    {item.errors.map((err, eIdx) => (
                      <li key={eIdx}>{err}</li>
                    ))}
                  </ul>
                )}
              </div>
            ))
          )}
        </div>

        <div className="border-t border-slate-800 pt-4 mt-4 flex items-center justify-between">
          <span className="text-xs text-slate-400 tabular-nums">
            {validQuestions.length} dari {previews.length} soal siap diimpor
          </span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300"
            >
              Tutup
            </button>
            <button
              type="button"
              disabled={validQuestions.length === 0 || importing}
              onClick={handleCommitImport}
              className="rounded-xl bg-emerald-500 px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
            >
              {importing ? 'Mengimpor...' : `Impor ${validQuestions.length} Soal Valid`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

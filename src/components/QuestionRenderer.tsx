import React, { useState } from 'react';
import { Check, CheckSquare, ImageOff, Square } from 'lucide-react';
import type { SanitizedQuestion, StudentAnswerValue } from '../types/cbt';
import { KatexRenderer } from './KatexRenderer';

interface QuestionRendererProps {
  question: SanitizedQuestion;
  answer: StudentAnswerValue | undefined;
  fontSize: 'sm' | 'base' | 'lg';
  onAnswerChange: (value: StudentAnswerValue) => void;
}

const QUESTION_TYPE_LABEL: Record<SanitizedQuestion['type'], string> = {
  multiple_choice: 'Pilihan Berganda',
  complex_mc: 'Pilihan Berganda Kompleks',
  true_false: 'Benar / Salah',
  matching: 'Menjodohkan',
  short_answer: 'Uraian Singkat',
};

export const QuestionRenderer: React.FC<QuestionRendererProps> = ({
  question,
  answer,
  fontSize,
  onAnswerChange,
}) => {
  const [imgError, setImgError] = useState(false);
  const hasStimulus = Boolean(question.stimulus?.trim() || question.stimulusImageUrl);

  const textSizeClass =
    fontSize === 'sm' ? 'text-sm' : fontSize === 'lg' ? 'text-lg' : 'text-[15.5px]';

  return (
    <div
      className={`grid gap-6 ${
        hasStimulus ? 'grid-cols-1 lg:grid-cols-12 items-start' : 'grid-cols-1 max-w-4xl mx-auto'
      }`}
    >
      {/* Left Pane: Stimulus / Bacaan / Gambar Soal */}
      {hasStimulus && (
        <section className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#111827] p-6 space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-400 border-b border-slate-800 pb-3">
            <span className="font-medium text-slate-300">Stimulus & Bahan Bacaan</span>
            <span>{question.subject}</span>
          </div>

          {question.stimulusImageUrl && (
            <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#090D16]">
              {!imgError ? (
                <img
                  src={question.stimulusImageUrl}
                  alt={`Ilustrasi soal ${question.orderIndex}`}
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-auto max-h-80 object-contain mx-auto"
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-2 py-10 px-4 text-slate-400">
                  <ImageOff className="h-7 w-7 text-slate-500" />
                  <span className="text-xs">Gambar ilustrasi tidak dapat dimuat</span>
                </div>
              )}
            </div>
          )}

          {question.stimulus && (
            <div className={`text-slate-200 leading-relaxed ${textSizeClass}`}>
              <KatexRenderer content={question.stimulus} />
            </div>
          )}
        </section>
      )}

      {/* Right Pane: Pertanyaan & Area Jawaban 5 Tipe Soal */}
      <section
        className={`${
          hasStimulus ? 'lg:col-span-7' : ''
        } rounded-2xl border border-slate-800 bg-[#111827] p-6 sm:p-7 space-y-6`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <span className="font-mono font-semibold text-cyan-300 tabular-nums">
              Soal No. {question.orderIndex}
            </span>
            <span aria-hidden="true">·</span>
            <span>{QUESTION_TYPE_LABEL[question.type]}</span>
            <span aria-hidden="true">·</span>
            <span>{question.subject}</span>
          </div>
          <span className="font-mono text-slate-300 tabular-nums">Bobot {question.points}</span>
        </div>

        <div className={`text-slate-100 font-medium leading-relaxed ${textSizeClass}`}>
          <KatexRenderer content={question.prompt} />
        </div>

        {/* 1. Pilihan Berganda */}
        {question.type === 'multiple_choice' && (
          <div className="space-y-3" role="radiogroup" aria-label="Pilihan jawaban">
            {(question.options ?? []).map((opt) => {
              const selected = answer?.type === 'multiple_choice' && answer.optionId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => onAnswerChange({ type: 'multiple_choice', optionId: opt.id })}
                  className={`w-full text-left flex items-start gap-3.5 rounded-xl border p-4 transition-colors ${
                    selected
                      ? 'border-cyan-400 bg-cyan-500/10 text-white'
                      : 'border-slate-800 bg-[#0B111E] text-slate-200 hover:border-slate-700 hover:bg-slate-900'
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold border ${
                      selected
                        ? 'border-cyan-400 bg-cyan-400 text-slate-950'
                        : 'border-slate-700 bg-slate-900 text-slate-300'
                    }`}
                  >
                    {opt.label}
                  </span>
                  <div className={`flex-1 pt-0.5 ${textSizeClass}`}>
                    <KatexRenderer content={opt.text} />
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* 2. Pilihan Berganda Kompleks */}
        {question.type === 'complex_mc' && (
          <div className="space-y-3">
            <p className="text-xs text-cyan-300">
              Petunjuk: Anda dapat memilih lebih dari satu jawaban yang benar.
            </p>
            {(question.options ?? []).map((opt) => {
              const selectedIds = answer?.type === 'complex_mc' ? answer.optionIds : [];
              const checked = selectedIds.includes(opt.id);
              const toggle = () => {
                const next = checked
                  ? selectedIds.filter((id) => id !== opt.id)
                  : [...selectedIds, opt.id];
                onAnswerChange({ type: 'complex_mc', optionIds: next });
              };
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  onClick={toggle}
                  className={`w-full text-left flex items-start gap-3.5 rounded-xl border p-4 transition-colors ${
                    checked
                      ? 'border-cyan-400 bg-cyan-500/10 text-white'
                      : 'border-slate-800 bg-[#0B111E] text-slate-200 hover:border-slate-700 hover:bg-slate-900'
                  }`}
                >
                  <span className="pt-0.5 text-cyan-400 shrink-0">
                    {checked ? (
                      <CheckSquare className="h-5 w-5" />
                    ) : (
                      <Square className="h-5 w-5 text-slate-500" />
                    )}
                  </span>
                  <span className="font-mono text-xs font-semibold text-slate-400 pt-1 shrink-0">
                    {opt.label}.
                  </span>
                  <div className={`flex-1 ${textSizeClass}`}>
                    <KatexRenderer content={opt.text} />
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* 3. Benar / Salah (Tabel Pernyataan) */}
        {question.type === 'true_false' && (
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-800 bg-[#0B111E] text-xs text-slate-400">
                  <th className="py-3 px-4 font-medium">Pernyataan</th>
                  <th className="py-3 px-3 text-center font-medium w-24">Benar</th>
                  <th className="py-3 px-3 text-center font-medium w-24">Salah</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {(question.statements ?? []).map((st, idx) => {
                  const values = answer?.type === 'true_false' ? answer.values : {};
                  const currentVal = values[st.id];
                  const setChoice = (val: boolean) => {
                    onAnswerChange({
                      type: 'true_false',
                      values: { ...values, [st.id]: val },
                    });
                  };
                  return (
                    <tr key={st.id} className="hover:bg-slate-900/40">
                      <td className={`py-3.5 px-4 text-slate-200 ${textSizeClass}`}>
                        <span className="font-mono text-xs text-slate-500 mr-2">
                          {idx + 1}.
                        </span>
                        <KatexRenderer content={st.text} />
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => setChoice(true)}
                          className={`inline-flex items-center justify-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                            currentVal === true
                              ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300'
                              : 'border-slate-700 bg-[#0B111E] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {currentVal === true && <Check className="h-3.5 w-3.5" />}
                          Benar
                        </button>
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => setChoice(false)}
                          className={`inline-flex items-center justify-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                            currentVal === false
                              ? 'border-rose-400 bg-rose-500/20 text-rose-300'
                              : 'border-slate-700 bg-[#0B111E] text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {currentVal === false && <Check className="h-3.5 w-3.5" />}
                          Salah
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* 4. Menjodohkan */}
        {question.type === 'matching' && (
          <div className="space-y-4">
            <p className="text-xs text-cyan-300">
              Pilih pasangan yang sesuai dari kolom kanan untuk setiap item di sebelah kiri.
            </p>
            <div className="grid grid-cols-1 gap-3">
              {(question.leftItems ?? []).map((left, idx) => {
                const pairs = answer?.type === 'matching' ? answer.pairs : {};
                const selectedRightId = pairs[left.id] ?? '';
                return (
                  <div
                    key={left.id}
                    className="grid grid-cols-1 md:grid-cols-12 items-center gap-3 rounded-xl border border-slate-800 bg-[#0B111E] p-4"
                  >
                    <div className={`md:col-span-6 text-slate-200 ${textSizeClass}`}>
                      <span className="font-mono text-xs text-slate-500 mr-2">{idx + 1}.</span>
                      <KatexRenderer content={left.text} />
                    </div>
                    <div className="md:col-span-6">
                      <select
                        value={selectedRightId}
                        onChange={(e) =>
                          onAnswerChange({
                            type: 'matching',
                            pairs: { ...pairs, [left.id]: e.target.value },
                          })
                        }
                        className="w-full rounded-lg border border-slate-700 bg-[#111827] px-3 py-2.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none"
                      >
                        <option value="">— Pilih Pasangan —</option>
                        {(question.rightItems ?? []).map((right) => (
                          <option key={right.id} value={right.id}>
                            {right.text.replace(/\$/g, '')}
                          </option>
                        ))}
                      </select>
                      {selectedRightId && (
                        <div className="mt-2 text-xs text-cyan-300">
                          Terpilih:{' '}
                          <KatexRenderer
                            content={
                              question.rightItems?.find((r) => r.id === selectedRightId)?.text ?? ''
                            }
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 5. Uraian Singkat */}
        {question.type === 'short_answer' && (
          <div className="space-y-2.5">
            <label className="block text-xs font-medium text-slate-400">
              Ketikkan jawaban singkat Anda {question.isNumeric ? '(format angka/desimal)' : ''}:
            </label>
            <input
              type="text"
              value={answer?.type === 'short_answer' ? answer.text : ''}
              onChange={(e) => onAnswerChange({ type: 'short_answer', text: e.target.value })}
              placeholder={question.isNumeric ? 'Contoh: 32' : 'Tuliskan jawaban singkat Anda...'}
              className={`w-full rounded-xl border border-slate-700 bg-[#0B111E] px-4 py-3.5 text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none ${
                question.isNumeric ? 'font-mono tabular-nums' : ''
              } ${textSizeClass}`}
            />
          </div>
        )}
      </section>
    </div>
  );
};

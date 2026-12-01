import React, { useState } from 'react';
import { ImagePlus, Plus, Trash2, X } from 'lucide-react';
import type {
  MatchingItem,
  Question,
  QuestionOption,
  QuestionType,
  TrueFalseStatement,
} from '../types/cbt';
import { KatexRenderer } from './KatexRenderer';

interface QuestionEditorModalProps {
  examId: string;
  initialQuestion?: Question | null;
  onClose: () => void;
  onSave: (payload: Partial<Question>, existingId?: string) => Promise<void>;
}

const TYPE_OPTIONS: { value: QuestionType; label: string }[] = [
  { value: 'multiple_choice', label: 'Pilihan Berganda' },
  { value: 'complex_mc', label: 'Pilihan Berganda Kompleks' },
  { value: 'true_false', label: 'Benar / Salah (Tabel)' },
  { value: 'matching', label: 'Menjodohkan' },
  { value: 'short_answer', label: 'Uraian Singkat' },
];

export const QuestionEditorModal: React.FC<QuestionEditorModalProps> = ({
  examId,
  initialQuestion,
  onClose,
  onSave,
}) => {
  const [type, setType] = useState<QuestionType>(initialQuestion?.type ?? 'multiple_choice');
  const [subject, setSubject] = useState(initialQuestion?.subject ?? 'Matematika');
  const [points, setPoints] = useState(initialQuestion?.points ?? 20);
  const [stimulus, setStimulus] = useState(initialQuestion?.stimulus ?? '');
  const [stimulusImageUrl, setStimulusImageUrl] = useState(initialQuestion?.stimulusImageUrl ?? '');
  const [prompt, setPrompt] = useState(initialQuestion?.prompt ?? '');
  const [explanation, setExplanation] = useState(initialQuestion?.explanation ?? '');

  // PG & PGK
  const [options, setOptions] = useState<QuestionOption[]>(
    initialQuestion?.options ?? [
      { id: 'opt-a', label: 'A', text: '' },
      { id: 'opt-b', label: 'B', text: '' },
      { id: 'opt-c', label: 'C', text: '' },
      { id: 'opt-d', label: 'D', text: '' },
    ]
  );
  const [correctOptionId, setCorrectOptionId] = useState(
    initialQuestion?.correctOptionId ?? 'opt-a'
  );
  const [correctOptionIds, setCorrectOptionIds] = useState<string[]>(
    initialQuestion?.correctOptionIds ?? ['opt-a']
  );

  // True / False
  const [statements, setStatements] = useState<TrueFalseStatement[]>(
    initialQuestion?.statements ?? [
      { id: 'st-1', text: '', isTrue: true },
      { id: 'st-2', text: '', isTrue: false },
    ]
  );

  // Matching
  const [leftItems, setLeftItems] = useState<MatchingItem[]>(
    initialQuestion?.leftItems ?? [
      { id: 'l-1', text: '' },
      { id: 'l-2', text: '' },
    ]
  );
  const [rightItems, setRightItems] = useState<MatchingItem[]>(
    initialQuestion?.rightItems ?? [
      { id: 'r-1', text: '' },
      { id: 'r-2', text: '' },
    ]
  );
  const [correctPairs, setCorrectPairs] = useState<Record<string, string>>(
    initialQuestion?.correctPairs ?? { 'l-1': 'r-1', 'l-2': 'r-2' }
  );

  // Short answer
  const [acceptedText, setAcceptedText] = useState(
    (initialQuestion?.acceptedAnswers ?? []).join(' | ')
  );
  const [isNumeric, setIsNumeric] = useState(Boolean(initialQuestion?.isNumeric ?? false));

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleImageFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Ukuran gambar maksimal 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setStimulusImageUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!prompt.trim()) {
      setError('Pertanyaan utama wajib diisi.');
      return;
    }

    const payload: Partial<Question> = {
      examId,
      type,
      subject: subject.trim() || 'Umum',
      points: Number(points) > 0 ? Number(points) : 10,
      stimulus: stimulus.trim() || undefined,
      stimulusImageUrl: stimulusImageUrl.trim() || undefined,
      prompt: prompt.trim(),
      explanation: explanation.trim() || undefined,
    };

    if (type === 'multiple_choice') {
      payload.options = options.filter((o) => o.text.trim());
      payload.correctOptionId = correctOptionId;
    } else if (type === 'complex_mc') {
      payload.options = options.filter((o) => o.text.trim());
      payload.correctOptionIds = correctOptionIds;
    } else if (type === 'true_false') {
      payload.statements = statements.filter((s) => s.text.trim());
    } else if (type === 'matching') {
      payload.leftItems = leftItems.filter((l) => l.text.trim());
      payload.rightItems = rightItems.filter((r) => r.text.trim());
      payload.correctPairs = correctPairs;
    } else if (type === 'short_answer') {
      const list = acceptedText
        .split('|')
        .map((s) => s.trim())
        .filter(Boolean);
      if (list.length === 0) {
        setError('Masukkan minimal satu kunci jawaban untuk Uraian Singkat.');
        return;
      }
      payload.acceptedAnswers = list;
      payload.isNumeric = isNumeric;
    }

    setSaving(true);
    try {
      await onSave(payload, initialQuestion?.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan soal.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
      <div className="w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-2xl border border-slate-800 bg-[#0F172A] p-6 sm:p-7 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-6">
          <div>
            <h2 className="text-lg font-bold text-white">
              {initialQuestion ? 'Edit Butir Soal' : 'Tambah Butir Soal Baru'}
            </h2>
            <p className="text-xs text-slate-400">
              Gunakan <span className="font-mono text-cyan-300">$...$</span> untuk rumus KaTeX inline
              atau <span className="font-mono text-cyan-300">$$...$$</span> untuk rumus blok.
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

        <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Form Editor Kiri */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Tipe Soal</label>
                <select
                  value={type}
                  onChange={(e) => setType(e.target.value as QuestionType)}
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                >
                  {TYPE_OPTIONS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Mata Pelajaran</label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Bobot Poin</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={points}
                  onChange={(e) => setPoints(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2.5 text-xs font-mono text-white focus:border-cyan-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Stimulus / Bacaan (Opsional, mendukung KaTeX)
              </label>
              <textarea
                rows={2}
                value={stimulus}
                onChange={(e) => setStimulus(e.target.value)}
                placeholder="Contoh: Diberikan persamaan $E = mc^2$..."
                className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">
                Gambar Stimulus (Unggah file atau masukkan URL)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 cursor-pointer rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs font-medium text-cyan-300 hover:border-cyan-500/50">
                  <ImagePlus className="h-4 w-4" />
                  Unggah Gambar
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageFile}
                    className="hidden"
                  />
                </label>
                <input
                  type="text"
                  value={stimulusImageUrl}
                  onChange={(e) => setStimulusImageUrl(e.target.value)}
                  placeholder="Atau tempel URL gambar..."
                  className="flex-1 min-w-[200px] rounded-xl border border-slate-700 bg-[#090D16] px-3 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
                />
                {stimulusImageUrl && (
                  <button
                    type="button"
                    onClick={() => setStimulusImageUrl('')}
                    className="text-xs text-rose-400 hover:text-rose-300 px-2"
                  >
                    Hapus
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1">Pertanyaan Utama</label>
              <textarea
                rows={3}
                required
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Contoh: Tentukan nilai $\\int_0^2 3x^2\\,dx$!"
                className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-cyan-400 focus:outline-none"
              />
            </div>

            {/* Editor Opsi Sesuai Tipe */}
            {(type === 'multiple_choice' || type === 'complex_mc') && (
              <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#090D16] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">
                    Opsi Jawaban & Kunci ({type === 'multiple_choice' ? 'Pilih 1' : 'Pilih >= 1'})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const nextLabel = String.fromCharCode(65 + options.length);
                      setOptions([
                        ...options,
                        { id: `opt-${Date.now()}`, label: nextLabel, text: '' },
                      ]);
                    }}
                    className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300"
                  >
                    <Plus className="h-3.5 w-3.5" /> Tambah Opsi
                  </button>
                </div>
                {options.map((opt, idx) => (
                  <div key={opt.id} className="flex items-center gap-2">
                    <input
                      type={type === 'multiple_choice' ? 'radio' : 'checkbox'}
                      name="correctOpt"
                      checked={
                        type === 'multiple_choice'
                          ? correctOptionId === opt.id
                          : correctOptionIds.includes(opt.id)
                      }
                      onChange={() => {
                        if (type === 'multiple_choice') {
                          setCorrectOptionId(opt.id);
                        } else {
                          setCorrectOptionIds((prev) =>
                            prev.includes(opt.id)
                              ? prev.filter((id) => id !== opt.id)
                              : [...prev, opt.id]
                          );
                        }
                      }}
                      className="accent-cyan-400"
                    />
                    <span className="font-mono text-xs text-slate-400 w-5">{opt.label}.</span>
                    <input
                      type="text"
                      value={opt.text}
                      onChange={(e) => {
                        const next = [...options];
                        next[idx] = { ...opt, text: e.target.value };
                        setOptions(next);
                      }}
                      placeholder={`Teks opsi ${opt.label} (mendukung $KaTeX$)`}
                      className="flex-1 rounded-lg border border-slate-700 bg-[#111827] px-3 py-1.5 text-xs text-white focus:border-cyan-400 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            )}

            {type === 'true_false' && (
              <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#090D16] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">Daftar Pernyataan</span>
                  <button
                    type="button"
                    onClick={() =>
                      setStatements([
                        ...statements,
                        { id: `st-${Date.now()}`, text: '', isTrue: true },
                      ])
                    }
                    className="inline-flex items-center gap-1 text-xs text-cyan-400"
                  >
                    <Plus className="h-3.5 w-3.5" /> Tambah Pernyataan
                  </button>
                </div>
                {statements.map((st, idx) => (
                  <div key={st.id} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={st.text}
                      onChange={(e) => {
                        const next = [...statements];
                        next[idx] = { ...st, text: e.target.value };
                        setStatements(next);
                      }}
                      placeholder={`Pernyataan ${idx + 1}`}
                      className="flex-1 rounded-lg border border-slate-700 bg-[#111827] px-3 py-1.5 text-xs text-white"
                    />
                    <select
                      value={st.isTrue ? 'true' : 'false'}
                      onChange={(e) => {
                        const next = [...statements];
                        next[idx] = { ...st, isTrue: e.target.value === 'true' };
                        setStatements(next);
                      }}
                      className="rounded-lg border border-slate-700 bg-[#111827] px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="true">Benar</option>
                      <option value="false">Salah</option>
                    </select>
                  </div>
                ))}
              </div>
            )}

            {type === 'matching' && (
              <div className="space-y-3 rounded-xl border border-slate-800 bg-[#090D16] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">Pasangan Kolom Kiri & Kanan</span>
                  <button
                    type="button"
                    onClick={() => {
                      const lid = `l-${Date.now()}`;
                      const rid = `r-${Date.now()}`;
                      setLeftItems([...leftItems, { id: lid, text: '' }]);
                      setRightItems([...rightItems, { id: rid, text: '' }]);
                      setCorrectPairs({ ...correctPairs, [lid]: rid });
                    }}
                    className="inline-flex items-center gap-1 text-xs text-cyan-400"
                  >
                    <Plus className="h-3.5 w-3.5" /> Tambah Pasangan
                  </button>
                </div>
                {leftItems.map((left, idx) => {
                  const pairedRightId = correctPairs[left.id] ?? '';
                  const rightIdx = rightItems.findIndex((r) => r.id === pairedRightId);
                  return (
                    <div key={left.id} className="grid grid-cols-2 gap-2 items-center">
                      <input
                        type="text"
                        value={left.text}
                        onChange={(e) => {
                          const next = [...leftItems];
                          next[idx] = { ...left, text: e.target.value };
                          setLeftItems(next);
                        }}
                        placeholder={`Item Kiri ${idx + 1}`}
                        className="rounded-lg border border-slate-700 bg-[#111827] px-3 py-1.5 text-xs text-white"
                      />
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={rightIdx >= 0 ? rightItems[rightIdx].text : ''}
                          onChange={(e) => {
                            if (rightIdx >= 0) {
                              const nextR = [...rightItems];
                              nextR[rightIdx] = { ...nextR[rightIdx], text: e.target.value };
                              setRightItems(nextR);
                            }
                          }}
                          placeholder={`Pasangan Kanan ${idx + 1}`}
                          className="flex-1 rounded-lg border border-slate-700 bg-[#111827] px-3 py-1.5 text-xs text-white"
                        />
                        {leftItems.length > 2 && (
                          <button
                            type="button"
                            onClick={() => {
                              setLeftItems(leftItems.filter((x) => x.id !== left.id));
                              setRightItems(rightItems.filter((x) => x.id !== pairedRightId));
                            }}
                            className="p-1 text-slate-500 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {type === 'short_answer' && (
              <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#090D16] p-4">
                <label className="block text-xs font-semibold text-slate-300">
                  Kunci Jawaban Diterima (pisahkan variasi dengan tanda | )
                </label>
                <input
                  type="text"
                  value={acceptedText}
                  onChange={(e) => setAcceptedText(e.target.value)}
                  placeholder="Contoh: 32 | 32.0"
                  className="w-full rounded-lg border border-slate-700 bg-[#111827] px-3 py-2 text-xs text-white"
                />
                <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={isNumeric}
                    onChange={(e) => setIsNumeric(e.target.checked)}
                    className="accent-cyan-400"
                  />
                  Jawaban berupa angka (toleransi desimal otomatis)
                </label>
              </div>
            )}

            <div>
              <label className="block text-xs text-slate-400 mb-1">Pembahasan (Opsional)</label>
              <textarea
                rows={2}
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                placeholder="Ditampilkan pada halaman reviu siswa..."
                className="w-full rounded-xl border border-slate-700 bg-[#090D16] px-3.5 py-2 text-xs text-white focus:border-cyan-400 focus:outline-none"
              />
            </div>

            {error && <p className="text-xs text-rose-400">{error}</p>}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-300 hover:text-white"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-cyan-500 px-5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-60"
              >
                {saving ? 'Menyimpan...' : 'Simpan Soal'}
              </button>
            </div>
          </div>

          {/* Live KaTeX Preview Kanan */}
          <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#090D16] p-5 space-y-4">
            <div className="border-b border-slate-800 pb-2.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-cyan-300">Live Preview KaTeX</span>
              <span className="text-slate-500">{subject || 'Umum'}</span>
            </div>

            {stimulusImageUrl && (
              <img
                src={stimulusImageUrl}
                alt="Pratinjau gambar stimulus"
                referrerPolicy="no-referrer"
                className="w-full max-h-48 object-contain rounded-lg border border-slate-800 bg-[#111827]"
              />
            )}

            {stimulus && (
              <div className="rounded-lg border border-slate-800 bg-[#111827] p-3 text-xs text-slate-300">
                <KatexRenderer content={stimulus} />
              </div>
            )}

            <div className="text-sm text-white font-medium">
              {prompt ? (
                <KatexRenderer content={prompt} />
              ) : (
                <span className="text-slate-500 italic">Pratinjau pertanyaan akan tampil di sini...</span>
              )}
            </div>

            {(type === 'multiple_choice' || type === 'complex_mc') && (
              <div className="space-y-1.5 pt-2">
                {options
                  .filter((o) => o.text.trim())
                  .map((o) => (
                    <div
                      key={o.id}
                      className="flex items-start gap-2 rounded-lg border border-slate-800 bg-[#111827] px-3 py-2 text-xs text-slate-200"
                    >
                      <span className="font-mono font-bold text-cyan-300">{o.label}.</span>
                      <KatexRenderer content={o.text} />
                    </div>
                  ))}
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

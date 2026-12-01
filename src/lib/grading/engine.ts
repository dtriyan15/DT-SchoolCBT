import type {
  Question,
  QuestionGradeResult,
  StudentAnswerValue,
} from '../../types/cbt';

function normalizeShortAnswer(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(',', '.');
}

export function gradeQuestion(
  question: Question,
  answer: StudentAnswerValue | undefined
): QuestionGradeResult {
  const maxPoints = Number.isFinite(question.points) && question.points > 0 ? question.points : 10;

  if (!answer) {
    return {
      questionId: question.id,
      orderIndex: question.orderIndex,
      type: question.type,
      prompt: question.prompt,
      earnedPoints: 0,
      maxPoints,
      status: 'unanswered',
      userAnswerSummary: 'Tidak dijawab',
      correctAnswerSummary: formatCorrectAnswer(question),
      explanation: question.explanation,
    };
  }

  switch (question.type) {
    case 'multiple_choice': {
      const selectedId = answer.type === 'multiple_choice' ? answer.optionId : '';
      if (!selectedId) {
        return {
          questionId: question.id,
          orderIndex: question.orderIndex,
          type: question.type,
          prompt: question.prompt,
          earnedPoints: 0,
          maxPoints,
          status: 'unanswered',
          userAnswerSummary: 'Tidak dijawab',
          correctAnswerSummary: formatCorrectAnswer(question),
          explanation: question.explanation,
        };
      }
      const opt = question.options?.find((o) => o.id === selectedId);
      const isCorrect = selectedId === question.correctOptionId;
      return {
        questionId: question.id,
        orderIndex: question.orderIndex,
        type: question.type,
        prompt: question.prompt,
        earnedPoints: isCorrect ? maxPoints : 0,
        maxPoints,
        status: isCorrect ? 'correct' : 'wrong',
        userAnswerSummary: opt ? `${opt.label}. ${opt.text}` : selectedId,
        correctAnswerSummary: formatCorrectAnswer(question),
        explanation: question.explanation,
      };
    }

    case 'complex_mc': {
      const selectedIds = answer.type === 'complex_mc' ? answer.optionIds : [];
      if (!selectedIds || selectedIds.length === 0) {
        return {
          questionId: question.id,
          orderIndex: question.orderIndex,
          type: question.type,
          prompt: question.prompt,
          earnedPoints: 0,
          maxPoints,
          status: 'unanswered',
          userAnswerSummary: 'Tidak dijawab',
          correctAnswerSummary: formatCorrectAnswer(question),
          explanation: question.explanation,
        };
      }
      const correctSet = new Set(question.correctOptionIds ?? []);
      const uniqueSelected = Array.from(new Set(selectedIds));
      let correctPicked = 0;
      let wrongPicked = 0;
      for (const id of uniqueSelected) {
        if (correctSet.has(id)) {
          correctPicked++;
        } else {
          wrongPicked++;
        }
      }
      const ratio =
        correctSet.size > 0
          ? Math.max(0, (correctPicked - wrongPicked) / correctSet.size)
          : 0;
      const earnedPoints = Math.round(ratio * maxPoints * 100) / 100;
      const isExact = correctPicked === correctSet.size && wrongPicked === 0;
      const userLabels = uniqueSelected
        .map((id) => {
          const opt = question.options?.find((o) => o.id === id);
          return opt ? `${opt.label}. ${opt.text}` : id;
        })
        .join(' | ');

      return {
        questionId: question.id,
        orderIndex: question.orderIndex,
        type: question.type,
        prompt: question.prompt,
        earnedPoints,
        maxPoints,
        status: isExact ? 'correct' : earnedPoints > 0 ? 'partial' : 'wrong',
        userAnswerSummary: userLabels,
        correctAnswerSummary: formatCorrectAnswer(question),
        explanation: question.explanation,
      };
    }

    case 'true_false': {
      const values = answer.type === 'true_false' ? answer.values : {};
      const statements = question.statements ?? [];
      const answeredCount = statements.filter((s) => typeof values[s.id] === 'boolean').length;
      if (answeredCount === 0) {
        return {
          questionId: question.id,
          orderIndex: question.orderIndex,
          type: question.type,
          prompt: question.prompt,
          earnedPoints: 0,
          maxPoints,
          status: 'unanswered',
          userAnswerSummary: 'Tidak dijawab',
          correctAnswerSummary: formatCorrectAnswer(question),
          explanation: question.explanation,
        };
      }
      let correctStatements = 0;
      const userParts: string[] = [];
      for (let i = 0; i < statements.length; i++) {
        const st = statements[i];
        const val = values[st.id];
        if (typeof val === 'boolean') {
          if (val === st.isTrue) correctStatements++;
          userParts.push(`P${i + 1}: ${val ? 'Benar' : 'Salah'}`);
        } else {
          userParts.push(`P${i + 1}: Kosong`);
        }
      }
      const ratio = statements.length > 0 ? correctStatements / statements.length : 0;
      const earnedPoints = Math.round(ratio * maxPoints * 100) / 100;
      const status =
        correctStatements === statements.length
          ? 'correct'
          : earnedPoints > 0
            ? 'partial'
            : 'wrong';

      return {
        questionId: question.id,
        orderIndex: question.orderIndex,
        type: question.type,
        prompt: question.prompt,
        earnedPoints,
        maxPoints,
        status,
        userAnswerSummary: userParts.join(' · '),
        correctAnswerSummary: formatCorrectAnswer(question),
        explanation: question.explanation,
      };
    }

    case 'matching': {
      const pairs = answer.type === 'matching' ? answer.pairs : {};
      const leftItems = question.leftItems ?? [];
      const correctPairs = question.correctPairs ?? {};
      const answeredKeys = leftItems.filter((l) => Boolean(pairs[l.id]));
      if (answeredKeys.length === 0) {
        return {
          questionId: question.id,
          orderIndex: question.orderIndex,
          type: question.type,
          prompt: question.prompt,
          earnedPoints: 0,
          maxPoints,
          status: 'unanswered',
          userAnswerSummary: 'Tidak dijawab',
          correctAnswerSummary: formatCorrectAnswer(question),
          explanation: question.explanation,
        };
      }
      let matchedCorrect = 0;
      const userParts: string[] = [];
      for (const left of leftItems) {
        const pickedRightId = pairs[left.id];
        const rightObj = question.rightItems?.find((r) => r.id === pickedRightId);
        if (pickedRightId && pickedRightId === correctPairs[left.id]) {
          matchedCorrect++;
        }
        userParts.push(`${left.text} -> ${rightObj ? rightObj.text : 'Belum dipilih'}`);
      }
      const ratio = leftItems.length > 0 ? matchedCorrect / leftItems.length : 0;
      const earnedPoints = Math.round(ratio * maxPoints * 100) / 100;
      const status =
        matchedCorrect === leftItems.length
          ? 'correct'
          : earnedPoints > 0
            ? 'partial'
            : 'wrong';

      return {
        questionId: question.id,
        orderIndex: question.orderIndex,
        type: question.type,
        prompt: question.prompt,
        earnedPoints,
        maxPoints,
        status,
        userAnswerSummary: userParts.join(' | '),
        correctAnswerSummary: formatCorrectAnswer(question),
        explanation: question.explanation,
      };
    }

    case 'short_answer': {
      const rawText = answer.type === 'short_answer' ? answer.text : '';
      const trimmed = rawText.trim();
      if (!trimmed) {
        return {
          questionId: question.id,
          orderIndex: question.orderIndex,
          type: question.type,
          prompt: question.prompt,
          earnedPoints: 0,
          maxPoints,
          status: 'unanswered',
          userAnswerSummary: 'Tidak dijawab',
          correctAnswerSummary: formatCorrectAnswer(question),
          explanation: question.explanation,
        };
      }
      const normalizedUser = normalizeShortAnswer(trimmed);
      const accepted = question.acceptedAnswers ?? [];
      let isCorrect = false;
      for (const acc of accepted) {
        const normAcc = normalizeShortAnswer(acc);
        if (normalizedUser === normAcc) {
          isCorrect = true;
          break;
        }
        if (question.isNumeric) {
          const numUser = Number(normalizedUser);
          const numAcc = Number(normAcc);
          if (Number.isFinite(numUser) && Number.isFinite(numAcc) && Math.abs(numUser - numAcc) < 1e-4) {
            isCorrect = true;
            break;
          }
        }
      }

      return {
        questionId: question.id,
        orderIndex: question.orderIndex,
        type: question.type,
        prompt: question.prompt,
        earnedPoints: isCorrect ? maxPoints : 0,
        maxPoints,
        status: isCorrect ? 'correct' : 'wrong',
        userAnswerSummary: trimmed,
        correctAnswerSummary: formatCorrectAnswer(question),
        explanation: question.explanation,
      };
    }
  }
}

export function formatCorrectAnswer(question: Question): string {
  switch (question.type) {
    case 'multiple_choice': {
      const opt = question.options?.find((o) => o.id === question.correctOptionId);
      return opt ? `${opt.label}. ${opt.text}` : '-';
    }
    case 'complex_mc': {
      const ids = question.correctOptionIds ?? [];
      return ids
        .map((id) => {
          const opt = question.options?.find((o) => o.id === id);
          return opt ? `${opt.label}. ${opt.text}` : id;
        })
        .join(' | ');
    }
    case 'true_false': {
      return (question.statements ?? [])
        .map((s, idx) => `P${idx + 1}: ${s.isTrue ? 'Benar' : 'Salah'}`)
        .join(' · ');
    }
    case 'matching': {
      return (question.leftItems ?? [])
        .map((l) => {
          const rid = question.correctPairs?.[l.id];
          const right = question.rightItems?.find((r) => r.id === rid);
          return `${l.text} -> ${right ? right.text : '-'}`;
        })
        .join(' | ');
    }
    case 'short_answer': {
      return (question.acceptedAnswers ?? []).join(' / ');
    }
  }
}

export function gradeExamSubmission(
  questions: Question[],
  answers: Record<string, StudentAnswerValue>,
  kkm: number
) {
  const sortedQuestions = [...questions].sort((a, b) => a.orderIndex - b.orderIndex);
  const breakdown = sortedQuestions.map((q) => gradeQuestion(q, answers[q.id]));

  const earnedSum = breakdown.reduce((acc, item) => acc + item.earnedPoints, 0);
  const maxSum = breakdown.reduce((acc, item) => acc + item.maxPoints, 0);
  const percentage = maxSum > 0 ? Math.round((earnedSum / maxSum) * 10000) / 100 : 0;
  const passed = percentage >= kkm;

  const correctCount = breakdown.filter((b) => b.status === 'correct').length;
  const wrongCount = breakdown.filter((b) => b.status === 'wrong' || b.status === 'partial').length;
  const unansweredCount = breakdown.filter((b) => b.status === 'unanswered').length;

  return {
    score: Math.round(earnedSum * 100) / 100,
    maxScore: Math.round(maxSum * 100) / 100,
    percentage,
    passed,
    correctCount,
    wrongCount,
    unansweredCount,
    gradingBreakdown: breakdown,
  };
}

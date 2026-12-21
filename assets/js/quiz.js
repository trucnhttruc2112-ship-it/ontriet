export function shuffle(items, random = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function eligible(bank, config) {
  return bank.filter(q => config.chapters.includes(q.chapter) &&
    (config.difficulty === 'mixed' || q.difficulty === config.difficulty));
}

export function sample(pool, count, recent = [], random = Math.random) {
  if (!Number.isInteger(count) || count < 1 || count > pool.length) {
    throw new RangeError('Số câu yêu cầu vượt quá ngân hàng đã lọc.');
  }
  const seen = new Set(recent);
  const freshCount = pool.filter(question => !seen.has(question.id)).length;
  const candidates = freshCount >= count ? pool.filter(question => !seen.has(question.id)) : pool;
  const groups = new Map();
  for (const question of shuffle(candidates, random)) {
    if (!groups.has(question.chapter)) groups.set(question.chapter, []);
    groups.get(question.chapter).push(question);
  }
  const queues = [...groups.values()].map(group => ({
    fresh: group.filter(q => !seen.has(q.id)),
    repeated: group.filter(q => seen.has(q.id)),
    used: 0,
    size: group.length
  }));
  const chosen = [];
  while (chosen.length < count) {
    const remaining = queues.filter(group => group.fresh.length || group.repeated.length);
    // Ưu tiên chương chưa xuất hiện, sau đó phân bổ theo quy mô nhóm.
    remaining.sort((a, b) => Number(a.used > 0) - Number(b.used > 0) ||
      Number(!a.fresh.length) - Number(!b.fresh.length) ||
      a.used / a.size - b.used / b.size);
    const group = remaining[0];
    chosen.push((group.fresh.length ? group.fresh : group.repeated).pop());
    group.used++;
  }
  return shuffle(chosen, random);
}

export function buildQuestions(questions, shuffleAnswers, random = Math.random) {
  const positions = shuffle(letters(), random);
  const targets = shuffle(questions.map((_, i) => positions[i % 4]), random);
  return questions.map((question, i) => {
    const order = letters();
    if (!shuffleAnswers) return { id: question.id, order };
    const alternatives = shuffle(order.filter(index => index !== question.correctAnswer), random);
    alternatives.splice(targets[i], 0, question.correctAnswer);
    return { id: question.id, order: alternatives };
  });
}

function letters() {
  return [0, 1, 2, 3];
}

export function remainingTime(session, now = Date.now()) {
  return session.deadline === null ? Infinity : Math.max(0, session.deadline - now);
}

export function outcome(session, questions, now = Date.now()) {
  const chapters = {};
  const counts = { correct: 0, wrong: 0, unanswered: 0 };
  for (const { id } of session.items) {
    const question = questions.get(id);
    const chapter = chapters[question.chapter] ??= { correct: 0, wrong: 0, unanswered: 0, total: 0 };
    const answer = session.answers[id];
    const key = answer === undefined ? 'unanswered' : answer === question.correctAnswer ? 'correct' : 'wrong';
    counts[key]++;
    chapter[key]++;
    chapter.total++;
  }
  const total = session.items.length;
  const end = Math.min(now, session.deadline ?? now);
  return {
    ...counts, chapters, total, score: counts.correct / total * 10,
    elapsed: Math.max(0, end - session.started), end
  };
}

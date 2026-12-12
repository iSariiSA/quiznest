function sameExamPlan(left, right) {
  if (left?.minutes !== right?.minutes || left?.transition !== right?.transition) return false;
  if (!left?.sections || !right?.sections) return !left?.sections && !right?.sections;
  return (
    left.sections.length === right.sections.length &&
    left.sections.every((section, index) => {
      const other = right.sections[index];
      return section.title === other.title && section.count === other.count && section.minutes === other.minutes;
    })
  );
}
function attemptComparison(a) {
  const ids = new Set(a.questions.map(q => q.id));
  const previous = data.attempts
    .slice(
      0,
      data.attempts.findIndex(item => item.id === a.id)
    )
    .findLast(
      item =>
        item.quizId === a.quizId &&
        practice.attemptScope(item) === practice.attemptScope(a) &&
        sameExamPlan(item.exam, a.exam) &&
        (item.practice?.feedback || 'review') === (a.practice?.feedback || 'review') &&
        item.questions.length === ids.size &&
        item.questions.every(q => ids.has(q.id))
    );
  if (!previous) return '';
  const difference = pct(a) - pct(previous),
    score = difference
      ? tr(difference > 0 ? '{points} higher' : '{points} lower', {
          points: i18n.count(Math.abs(difference), 'point')
        })
      : tr('Same score');
  const comparable = a.timingMode === 'active' && previous.timingMode === 'active',
    delta = a.elapsedSeconds - previous.elapsedSeconds;
  return `<p class="attempt-comparison">${trHtml('Previous: {value0}%{value1}. {value2}{value3}.', {value0: pct(previous), value1: comparable ? ` · ${timing.duration(previous.elapsedSeconds * 1000)}` : '', value2: score, value3: comparable ? ` · ${delta ? tr(delta < 0 ? '{duration} faster' : '{duration} slower', {duration: timing.duration(Math.abs(delta) * 1000)}) : tr('Same time')}` : ''})}</p>`;
}
function reviewCard(q, i, a, marks) {
  const answered = quizModes.answered(a, i),
    correct = questionModel.resultCorrect(a, i, q);
  const badge = answered ? (correct ? 'right' : 'wrong') : 'unanswered';
  const label = answered ? (correct ? 'Correct' : 'Incorrect') : 'Unanswered';
  const mark = answered ? icon(correct ? 'check' : 'close') : icon('flag');
  const response = answered
    ? responseContent(q, a.answers[i])
    : '<p class="muted">' + trHtml('No answer', {}) + '</p>';
  return `<article class="review-card" data-result-question="${i}" tabindex="-1">
    <div class="review-top"><span class="review-number">${i + 1}.</span><div class="review-question" role="heading" aria-level="2">${promptBody(q)}</div><span class="review-badge ${badge}">${mark} ${esc(tr(label))}</span></div>
    ${reviewSignals(i, marks, reviewConfidence(a, i))}
    ${a.questionTimesMs?.[i] != null ? `<p class="question-time">${trHtml('Time spent {value0}{value1}', {value0: timing.duration(a.questionTimesMs[i]), value1: a.timingMode === 'active-partial' ? tr(' · Since resuming') : ''})}</p>` : ''}
    ${copyQuestionButton(`data-copy-source="result" data-attempt="${esc(a.id)}" data-index="${i}"`, q)}
    <div class="review-answers"><div class="${answered ? (correct ? 'right-answer' : 'wrong-answer') : 'unanswered-response'}"><span>${trHtml('Your answer', {})}</span>${response}</div>
    ${!correct ? `<div class="right-answer"><span>${trHtml('Correct answer', {})}</span>${responseCorrectContent(q)}</div>` : ''}</div>
    ${reviewNote(a, i)}${answered ? writtenReviewControls(q, a.answers[i], {source: 'result', attemptId: a.id, index: i}, a.selfCorrectedIndices?.includes(i)) : ''}
    ${q.explanation ? `<div class="explanation">${rich(q.explanation, q)}</div>` : ''}</article>`;
}
function sectionResultDetails(attempt) {
  if (!attempt.exam?.sections) return '';
  let offset = 0;
  const rows = attempt.exam.sections.map(section => {
    let correct = 0;
    const end = offset + section.count;
    for (; offset < end; offset++) {
      if (questionModel.resultCorrect(attempt, offset, attempt.questions[offset])) correct++;
    }
    const score = trHtml('{correct} of {total} correct', {
      correct: i18n.number(correct),
      total: i18n.number(section.count)
    });
    return `<li><bdi>${esc(section.title)}</bdi><span>${score}</span></li>`;
  });
  return `<details class="section-results"><summary>${trHtml('Section results', {})}</summary><ul>${rows.join('')}</ul></details>`;
}
function resultView() {
  const attempt = data.attempts.find(item => item.id === view.attemptId) || data.attempts.at(-1);
  if (!attempt) return empty(tr('No results yet.'), 'home', tr('Library'));
  const groups = practice.reviewGroups(attempt, data.savedQuestions?.items);
  const filter = view.reviewFilter || 'all',
    indices = groups[filter];
  const page = Math.max(0, Math.min(view.reviewPage || 0, Math.ceil(indices.length / REVIEW_PAGE_SIZE) - 1)),
    start = page * REVIEW_PAGE_SIZE;
  const marks = Object.fromEntries(['starred', 'flagged', 'longest'].map(key => [key, new Set(groups[key])]));
  const attrs = `data-id="${esc(attempt.id)}"`;
  const subtitle = trHtml('{value1} / {value2} correct{value3} · {value4} {value5}', {
    value1: attempt.score,
    value2: attempt.total,
    value3: attempt.practice?.feedback === 'instant' ? tr(' · Instant feedback') : '',
    value4: attempt.timingMode === 'active-partial' ? tr('Tracked time') : tr('Time'),
    value5: timing.duration(attempt.elapsedSeconds * 1000)
  });
  const actions = [
    button(tr('Retry'), 'startRetry', 'primary', attrs),
    groups.incorrect.length ? button(tr('Practice missed questions'), 'startMissed', 'secondary', attrs) : '',
    button(icon('download') + ' ' + tr('Export study report'), 'studyReport', 'secondary', attrs),
    button(tr('Back to Library'), 'home', 'text')
  ].join('');
  const cards = indices
    .slice(start, start + REVIEW_PAGE_SIZE)
    .map(index => reviewCard(attempt.questions[index], index, attempt, marks))
    .join('');
  const correctFlagged=groups.flagged.filter(index=>questionModel.resultCorrect(attempt,index,attempt.questions[index])).length;
  const outcomeSummary=`<dl class="result-outcomes"><div><dt>${trHtml('Correct',{})}</dt><dd>${i18n.number(attempt.score)}</dd></div><div><dt>${trHtml('Incorrect',{})}</dt><dd>${i18n.number(groups.incorrect.length)}</dd></div><div><dt>${trHtml('Unanswered',{})}</dt><dd>${i18n.number(groups.unanswered.length)}</dd></div><div><dt>${trHtml('Correct and flagged',{})}</dt><dd>${i18n.number(correctFlagged)}</dd></div></dl><p class="result-review-help muted">${trHtml('Flags mark what to revisit. They do not change your score.',{})}</p>`;
  const emptyState =
    filter === 'incorrect'
      ? tr('No incorrect answers in this attempt.')
      : tr('No questions match this review filter.');
  return `<p class="eyebrow">${trHtml('Quiz complete', {})}</p><section class="result-summary"><div><h1>${esc(attempt.title)}</h1><span>${subtitle}</span>${examResultSummary(attempt, groups)}${attemptComparison(attempt)}</div><strong class="score-value">${pct(attempt)}%</strong><div class="button-row">${actions}</div></section>${outcomeSummary}${sectionResultDetails(attempt)}${reviewFilters(groups, filter)}${questionPager(indices.length, REVIEW_PAGE_SIZE, page, 'review')}<div class="review-list">${cards}${!indices.length ? `<p class="empty-message">${esc(emptyState)}</p>` : ''}</div>`;
}
function showQuizResult(attemptId) {
  view = {page: 'result', attemptId};
  closeModal();
  render();
  $('#main').scrollTop = 0;
}
async function completeQuiz() {
  await change({type: 'finish'});
  showQuizResult(data.attempts.at(-1).id);
}

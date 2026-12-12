function navigationHelp() {
  const qa = currentQuizAppearance();
  showModal(
    tr('Question colors'),
    `<div class="status-key">${[
      ['current', qa.currentColor ? tr('Current') : tr('Blue · Current')],
      ['answered', qa.answeredColor ? tr('Answered') : tr('Green · Answered')],
      ['flagged', qa.flaggedColor ? tr('Flagged') : tr('Orange · Flagged')],
      ['unanswered', qa.unansweredColor ? tr('Unanswered') : tr('Red · Unanswered')]
    ]
      .map(
        ([state, label]) =>
          `<div><span class="question-square ${state}" aria-hidden="true">1</span><span>${label}</span></div>`
      )
      .join('')}</div><p class="muted">${trHtml('Colors show progress, not correctness.', {})}</p>`,
    button(tr('Close'), 'closeModal', 'primary'),
    null
  );
}
function quizView() {
  const session = data.activeSession;
  if (!session) {
    view.page = 'library';
    return libraryView();
  }
  const quiz = sessionQuiz();
  return quizSurface(quiz, quizQuestions(quiz, session), session);
}

async function changeQuiz(action, trigger) {
  const root = $('#content');
  const controls = [
    ...root.querySelectorAll(
      '.answer-option, .question-controls button, .question-square, .palette-pages button, #question-jump'
    )
  ].filter(control => !control.disabled);
  root.querySelector('.question-panel, .section-waiting')?.setAttribute('aria-busy', 'true');
  for (const control of controls) control.setAttribute('aria-disabled', 'true');
  let previous;
  try {
    await flushResponses();
    previous = data.activeSession;
    data.activeSession = await saveQuizSession(action);
  } finally {
    for (const control of controls) control.removeAttribute('aria-disabled');
    root.querySelector('.question-panel, .section-waiting')?.removeAttribute('aria-busy');
  }
  updateQuizSurface(root, sessionQuiz(), data.activeSession, previous);
  updateTimer();
  if (trigger && !trigger.isConnected)
    root.querySelector('.question-controls .primary')?.focus({preventScroll: true});
}
async function revealCurrent() {
  const s = data.activeSession,
    q = currentQuizQuestion();
  if (
    s?.practice?.feedback !== 'instant' ||
    !q ||
    practice.autoCheck(s.practice, q) ||
    s.checkedQuestionIds.includes(q.id)
  )
    return false;
  if (!questionModel.validAnswer(q, s.answers[q.id])) {
    toast(tr('Select an answer.'));
    return true;
  }
  await changeQuiz({type: 'checkAnswer', questionId: q.id});
  return true;
}

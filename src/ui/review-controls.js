// Shared response presentation for Daily Review, Saved practice and mistakes.
// Each screen owns its feedback, next action and persistence token.
const reviewModes = {
  daily: {choice: 'reviewChoice', answer: 'reviewAnswer', check: 'reviewCheck', next: 'reviewRate', copy: 'daily'},
  saved: {
    choice: 'savedChoice',
    answer: 'savedAnswer',
    check: 'savedCheck',
    next: 'savedNext',
    copy: 'savedPractice'
  },
  mistake: {
    choice: 'mistakeChoice',
    answer: 'mistakeAnswer',
    check: 'mistakeCheck',
    next: 'mistakeNext',
    copy: 'mistake'
  }
};

function reviewChoices(context, question, session) {
  const {answer, checked} = session;
  if (!questionModel.isChoice(question)) return responseControls(question, answer, {context, disabled: checked});
  const selected = new Set(questionModel.selectedIndices(question, answer));
  const daily = context === 'daily';
  return question.options
    .map((option, index) => {
      const chosen = selected.has(index);
      const label =
        '<span class="' + (daily ? 'answer-letter ' : '') + 'option-letter">' + optionLabel(index) + '</span>';
      const attrs = 'data-index="' + index + '" aria-pressed="' + chosen + '"' + (checked ? ' disabled' : '');
      const action = reviewModes[context].choice;
      const classes = 'answer-option' + (chosen ? ' chosen' : '');
      const body = label + rich(option, question);
      if (!daily) return button(body, action, classes, attrs);
      return '<button type="button" class="' + classes + '" ' + act(action, attrs) + '>' + body + '</button>';
    })
    .join('');
}

function reviewQuestionCard(context, question, session, heading) {
  const source = reviewModes[context].copy;
  return `<article class="daily-question">
    <h1 class="sr-only">${heading}</h1>
    ${copyQuestionButton('data-copy-source="' + source + '"', question)}
    <div class="question-prompt" tabindex="-1">${promptBody(question)}</div>
    <p class="question-instruction">${esc(tr(questionModel.typeOf(question).instruction))}</p>
    <div class="answer-options">${reviewChoices(context, question, session)}</div>
  </article>`;
}

function reviewCheckButton(context, question, answer, hint = '') {
  const disabled = questionModel.validAnswer(question, answer) ? '' : 'disabled';
  return `<div class="daily-check">${button(tr('Check answer'), reviewModes[context].check, 'primary', disabled)}
    ${hint ? `<span class="muted">${hint}</span>` : ''}</div>`;
}

function reviewSolution(context, question, session) {
  const correction = writtenReviewControls(
    question,
    session.answer,
    {source: context, token: session.token},
    session.selfCorrected
  );
  const explanation = question.explanation
    ? `<div class="explanation">${rich(question.explanation, question)}</div>`
    : '';
  return responseCorrectContent(question) + correction + explanation;
}

async function chooseReviewOption(context, control) {
  const state = responseState(context);
  if (!state || state.session.checked) return;
  const answer = questionModel.toggleAnswer(state.q, state.answer, Number(control.dataset.index));
  await change({type: state.action, token: state.token, answer});
  if (context === 'mistake') await refreshNotebook();
  const saved = responseState(context);
  if (!saved || saved.token !== state.token) return;
  const selected = new Set(questionModel.selectedIndices(saved.q, saved.answer));
  for (const option of control.closest('.answer-options').querySelectorAll('.answer-option')) {
    const chosen = selected.has(Number(option.dataset.index));
    option.classList.toggle('chosen', chosen);
    option.setAttribute('aria-pressed', String(chosen));
  }
  responseCheckState(context, saved.q, saved.answer);
  control.focus({preventScroll: true});
}

async function checkReviewResponse(context) {
  const mode = reviewModes[context];
  await change({type: mode.check, token: responseState(context)?.token});
  if (context === 'mistake') await refreshNotebook();
  render();
  document.querySelector('[data-action="' + mode.next + '"]')?.focus();
}

document.addEventListener('keydown', event => {
  const context = {reviewQuestion: 'daily', savedPractice: 'saved', mistakePractice: 'mistake'}[view.page];
  if (
    !context ||
    busy ||
    modal ||
    menu ||
    event.ctrlKey ||
    event.altKey ||
    event.metaKey ||
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)
  )
    return;
  const digit = i18n.digit(event.key);
  if (!digit) return;
  const option = document.querySelector(
    `[data-action="${reviewModes[context].choice}"][data-index="${digit - 1}"]`
  );
  if (option && !option.disabled) {
    event.preventDefault();
    option.click();
  }
});

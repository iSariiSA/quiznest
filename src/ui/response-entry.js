let pendingResponse = null,
  responseTimer = null,
  responseOperation = Promise.resolve();

function lockResponseControls() {
  const controls = [
    ...document.querySelectorAll('[data-response-context]:not([data-response-context="preview"])')
  ].filter(control => !control.disabled);
  for (const control of controls) control.disabled = true;
  return controls;
}

function unlockResponseControls(controls) {
  for (const control of controls) {
    if (!control.isConnected) continue;
    const checked =
      control.dataset.responseContext === 'quiz' &&
      data.activeSession?.checkedQuestionIds?.includes(control.dataset.responseQuestion);
    control.disabled = Boolean(checked);
  }
}

function responseState(context) {
  if (context === 'quiz') {
    const session = data.activeSession,
      q = currentQuizQuestion();
    return session && q ? {q, session, answer: session.answers[q.id], action: 'answer'} : null;
  }
  let session, q;
  if (context === 'daily') {
    session = data.dailyReview?.active;
    q = dailyReview.current(data)?.question;
  } else if (context === 'saved') {
    session = data.savedQuestions?.session;
    q = savedPracticeItem()?.question;
  } else if (context === 'mistake') {
    session = notebookState?.session;
    q = session?.item.question;
  }
  if (!session || !q) return null;
  return {q, session, answer: session.answer, token: session.token, action: reviewModes[context].answer};
}

// A slower save may return while the learner is already editing the next value.
function applyResponseValue(pending, state = responseState(pending.context)) {
  if (!state || state.q.id !== pending.questionId || state.token !== pending.token) return;
  const answer = structuredClone(pending.action.answer);
  if (pending.context === 'quiz') state.session.answers[state.q.id] = answer;
  else state.session.answer = answer;
  if (pending.context === 'mistake' && data.mistakeNotebook?.session) {
    data.mistakeNotebook.session.answer = structuredClone(answer);
  }
}

function responseStatus(context, message) {
  const status = document.querySelector('[data-response-root="' + context + '"] [data-response-save-state]');
  if (status) status.textContent = tr(message);
}

function responseCheckState(context, q, answer) {
  const action = reviewModes[context]?.check;
  if (!action) return;
  const check = document.querySelector('[data-action="' + action + '"]');
  if (check) check.disabled = !questionModel.validAnswer(q, answer);
}

async function saveQuizSession(action) {
  const session = data.activeSession;
  const saved = await api.changeQuiz({...action, sessionId: attemptKey(session)});
  if (session.mixedQuestions) saved.mixedQuestions = session.mixedQuestions;
  return saved;
}

async function drainResponses() {
  while (pendingResponse) {
    const pending = pendingResponse;
    const previous = data.activeSession;
    try {
      if (pending.context === 'quiz') {
        data.activeSession = await saveQuizSession(pending.action);
        if (view.page === 'quiz') {
          updateQuizNavigation(
            $('#content'),
            data.activeSession,
            quizQuestions(sessionQuiz(), data.activeSession),
            previous
          );
        }
      } else {
        data = await api.change(pending.action);
      }
      if (pendingResponse === pending) {
        pendingResponse = null;
        responseStatus(pending.context, 'Answer saved on this device');
      } else if (pendingResponse) {
        applyResponseValue(pendingResponse);
      }
    } catch (error) {
      const deadline = data.activeSession?.exam?.deadlineAt;
      if (
        pending.context === 'quiz' &&
        deadline !== undefined &&
        (Date.now() >= deadline || error.message.includes('Time is up.'))
      ) {
        pendingResponse = null;
        break;
      }
      responseStatus(pending.context, 'Answer not saved. Try again before leaving.');
      throw error;
    }
  }
}

function flushResponses() {
  clearTimeout(responseTimer);
  // Retry an unacknowledged answer on the next flush, keeping writes serialized.
  responseOperation = responseOperation.then(drainResponses, drainResponses);
  return responseOperation;
}

function receiveResponseInput(control) {
  const context = control.dataset.responseContext;
  if (context === 'preview') return appearanceResponseInput(control);
  const state = responseState(context);
  if (!state || state.q.id !== control.dataset.responseQuestion || questionModel.isChoice(state.q)) return;

  const answer = responseValue(state.q, state.answer, control);
  const target = state.token ? {token: state.token} : {questionId: state.q.id};
  const action = {type: state.action, ...target, answer};
  pendingResponse = {context, questionId: state.q.id, token: state.token, action};
  applyResponseValue(pendingResponse, state);
  if (control.dataset.responseKind === 'matching') {
    updateMatchingControls(control.closest('[data-response-root]'), state.q, answer);
  }
  responseStatus(context, 'Saving answer…');
  responseCheckState(context, state.q, answer);
  clearTimeout(responseTimer);
  const delay = context === 'quiz' && data.activeSession?.exam ? 0 : 250;
  responseTimer = setTimeout(() => flushResponses().catch(error => toast(error.message)), delay);
}

document.addEventListener('input', event => {
  if (event.target.dataset.responseKind === 'written') receiveResponseInput(event.target);
});
document.addEventListener('change', event => {
  if (event.target.dataset.responseKind === 'matching') receiveResponseInput(event.target);
});

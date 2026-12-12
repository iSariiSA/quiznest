// Committed library replacements supply fresh question arrays. Weak keys
// allow old banks and mixed snapshots to be collected after a switch.
const quizQuestionIndexes = new WeakMap();
function indexedQuestions(quiz) {
  let byId = quizQuestionIndexes.get(quiz.questions);
  if (!byId) {
    byId = window.QuiznetLibrary.questionIndex(quiz);
    quizQuestionIndexes.set(quiz.questions,byId);
  }
  return byId;
}

function currentQuizQuestion() {
  const session = data.activeSession;
  const quiz = sessionQuiz();
  return quiz && indexedQuestions(quiz).get(session.questionIds[session.position]);
}

function quizQuestions(quiz,session) {
  const byId = indexedQuestions(quiz);
  return session.questionIds.map(id => byId.get(id));
}

function firstIncompleteQuestion(quiz, session) {
  const checked = new Set(session.checkedQuestionIds);
  return quizQuestions(quiz,session).findIndex(question =>
    !questionModel.validAnswer(question,session.answers[question.id]) ||
    (session.practice?.feedback === 'instant' && !checked.has(question.id))
  );
}

function quizChoiceState(question, answer, checked, index) {
  const chosen = questionModel.selectedIndices(question, answer).includes(index);
  const right = checked && questionModel.correctIndices(question).includes(index);
  const wrong = checked && chosen && !right;
  return {chosen, right, wrong, mark: right || chosen && !checked ? 'check' : wrong ? 'close' : ''};
}

function quizFeedback(question, session, checked) {
  if (!checked) return '';
  const answer = session.answers[question.id];
  const corrected = session.selfCorrectedIndices?.includes(session.position);
  const correct = questionModel.reviewedCorrect(question, answer, corrected);
  const solutionLabel = questionModel.typeOf(question).selection === 'multiple' ? 'Correct answers' : 'Correct answer';
  return `<div class="answer-feedback ${correct ? 'right' : 'wrong'}" role="status" aria-live="polite" aria-atomic="true"><strong>${icon(correct ? 'check' : 'close')} ${correct ? tr("Correct") : tr("Incorrect")}</strong>${!correct ? `<div class="feedback-solution"><span>${trHtml(solutionLabel,{})}</span>${responseCorrectContent(question)}</div>` : ''}${writtenReviewControls(question,answer,{source:'quiz',questionId:question.id},corrected)}${question.explanation ? `<div class="feedback-explanation">${rich(question.explanation,question)}</div>` : ''}</div>`;
}

function quizRange(session) {
  return session.exam?.sections ? quizModes.sectionRange(session.exam) : {start:0,end:session.questionIds.length};
}

function sectionFlags(session) {
  const flags = session.flaggedQuestionIds || [];
  if (!session.exam?.sections || !flags.length) return flags;
  const {start,end} = quizRange(session);
  const available = new Set(session.questionIds.slice(start,end));
  return flags.filter(id => available.has(id));
}

function sectionProgressLabel(exam) {
  return tr("Section {current} of {total}",{current:i18n.number(exam.sectionIndex+1),total:i18n.number(exam.sections.length)});
}

function quizAdvanceAction(session) {
  if (session.position+1 < quizRange(session).end) return 'advance';
  const exam = session.exam;
  return exam?.sections && exam.sectionIndex < exam.sections.length-1 ? 'nextSection' : 'finish';
}

function quizAdvanceLabel(question, session, total, checked) {
  const type = questionModel.typeOf(question);
  const action = quizAdvanceAction(session);
  const last = action !== 'advance';
  if (action === 'nextSection') return tr("End section");
  let label = last ? tr(session.exam ? "Submit exam" : "Finish") : tr("Next");
  if (session.practice?.feedback === 'instant' && !checked) {
    if (session.practice.trackConfidence || !questionModel.isChoice(question)) label = tr("Check answer");
    else if (type.selection === 'multiple') label = tr("Next");
  } else if (!last && checked && type.selection !== 'single') {
    label = tr("Continue");
  }
  return last ? label : `${label} ${icon('arrow')}`;
}

function quizQuestionPanel(question, session, total, options) {
  const answer = session.answers[question.id];
  const type = questionModel.typeOf(question);
  const checked = session.checkedQuestionIds?.includes(question.id) ?? false;
  const order = session.optionOrders?.[question.id] || question.options?.map((_, index) => index);
  const choices = questionModel.isChoice(question) ? order.map((index, position) => {
    const {chosen, right, wrong, mark} = quizChoiceState(question, answer, checked, index);
    return `<button dir="${i18n.direction()}" class="answer-option ${chosen ? 'chosen' : ''} ${right ? 'feedback-right' : wrong ? 'feedback-wrong' : ''}" ${act('answer',`data-question="${esc(question.id)}" data-index="${index}"`)} aria-pressed="${chosen}" ${checked ? 'disabled' : ''}><span class="option-letter">${optionLabel(position)}</span><div class="answer-content">${rich(question.options[index],question)}</div><span class="option-radio ${type.selection === 'multiple' ? 'option-checkbox' : ''}" data-mark="${mark}">${mark ? icon(mark) : ''}</span></button>`;
  }).join('') : '';
  const {start} = quizRange(session);
  return `<section class="question-panel"><div class="quiz-question-column"><div class="question-prompt" role="heading" aria-level="2">${promptBody(question)}</div><div class="question-meta">${copyQuestionButton('data-copy-source="quiz"',question,quizNoteControl(session))}<p class="question-instruction" id="answer-instruction">${esc(tr(type.label))}</p>${options.showQuestionTimer ? `<span class="quiz-timer" id="question-timer" role="timer" aria-label="${trHtml("Time spent on this question",{})}" title="${trHtml("Includes previous visits to this question",{})}"></span>` : ''}</div></div><div class="quiz-answer-column">${choices ? `<div class="answer-options" role="group" aria-describedby="answer-instruction" aria-label="${trHtml("Answer choices",{})}">${choices}</div>` : responseControls(question,answer,{context:'quiz',disabled:checked})}<div class="quiz-feedback-slot">${quizFeedback(question,session,checked)}</div></div><div class="question-controls">${button(tr("{value0} Previous",{value0:icon('back')}),'position','secondary',`data-index="${session.position-1}" ${session.position===start?'disabled':''}`)}${confidenceControl(session,question)}${button(quizAdvanceLabel(question,session,total,checked),quizAdvanceAction(session),'primary',`data-index="${session.position+1}"`)}</div></section>`;
}

function quizJumpLabel(index, total, answered) {
  return `${index + 1} / ${total}${answered ? ' ✓' : ''}`;
}

function quizShortcutHelp(question){
  return `<p class="quiz-shortcuts">${trHtml('Keyboard',{})} ${questionModel.isChoice(question)?`<kbd>1–9</kbd> ${trHtml('Choose an answer',{})}<span>·</span>`:''}<kbd>← →</kbd> ${trHtml('Move between questions',{})}</p>`;
}

function quizSurface(quiz, questions, session) {
  const options = {...practice.defaults, ...session.practice};
  const checked = new Set(session.checkedQuestionIds);
  const exam = session.exam, section = exam?.sections?.[exam.sectionIndex];
  const {start,end} = quizRange(session);
  const visible = questions.slice(start,end);
  const title = section ? `<h1 class="quiz-section-title"><small>${esc(quiz.title)} · ${esc(sectionProgressLabel(exam))}</small><span dir="auto">${esc(section.title)}</span></h1>` : `<h1>${esc(quiz.title)}</h1>`;
  const timer = exam?.waiting ? '' : exam ? examClockMarkup() : options.showTotalTimer ? `<span class="quiz-timer" id="quiz-timer" role="timer" aria-label="${trHtml("Quiz elapsed time",{})}" title="${trHtml("Time spent in this quiz",{})}"></span>` : '';
  const jump = exam?.waiting || (section && options.showNavigator && visible.length <= QUIZ_MARKER_PAGE_SIZE) ? '' : `<select class="question-jump" id="question-jump" aria-label="${trHtml("Go to question",{})}">${visible.map((question,index) => `<option value="${start+index}" ${session.position===start+index?'selected':''}>${quizJumpLabel(index,visible.length,quizAnswered(session,question,checked))}</option>`).join('')}</select>`;
  const header = `<header class="quiz-header"><button class="back-link" ${act('pause')}>${trHtml("{value1} Exit",{value1:icon('back')})}</button>${title}${timer}${jump}${button(icon('more'),'attemptMenu','text icon-button',`aria-label="${esc(tr("Quiz actions {value0}",{value0:""}).trim())}" title="${esc(tr("Quiz actions {value0}",{value0:""}).trim())}" aria-haspopup="menu" aria-expanded="false"`)}</header>`;
  if (exam?.waiting) {
    return `${header}<section class="section-waiting"><p>${esc(plural(section.count,'question'))} · ${esc(sectionDurationLabel(section.minutes))}</p><p>${trHtml("The timer starts when you select Start section.",{})}</p>${button(tr("Start section"),'beginSection','primary',`data-section="${exam.sectionIndex}"`)}</section>`;
  }
  return header + quizNavigation(session,questions,options) + quizQuestionPanel(questions[session.position],session,questions.length,options) + quizShortcutHelp(questions[session.position]);
}

function quizAnswered(session, question, checked) {
  return session.practice?.feedback === 'instant' ? checked.has(question.id) : questionModel.validAnswer(question,session.answers[question.id]);
}

const QUIZ_MARKER_PAGE_SIZE = 100;
function quizMarker(index, done, flagged, current) {
  const state = flagged ? 'flagged' : done ? 'answered' : 'unanswered';
  const label = tr("Question {value0}, {value1}{value2}{value3}",{value0:index+1,value1:tr(done?'answered':'unanswered'),value2:flagged?tr(", flagged"):'',value3:current?tr(", current"):''});
  return {className:`question-square ${state}${current ? ' current' : ''}`,label};
}

function quizNavigation(session, questions, options) {
  if (!options.showNavigator && !options.showProgress && !options.allowFlags) return '';
  const checked = new Set(session.checkedQuestionIds);
  const flags = new Set(sectionFlags(session));
  const {start:offset,end:limit} = quizRange(session);
  const visible = questions.slice(offset,limit), position = session.position-offset;
  const answered = visible.filter(question => quizAnswered(session,question,checked)).length;
  const flagged = flags.has(session.questionIds[session.position]);
  const flagTitle = flagged ? tr("Remove flag") : tr("Flag this question for review");
  const tools = [
    options.allowFlags ? button(`${icon('flag')} <span>${flagged ? tr("Flagged") : tr("Flag")}</span>`,'flagQuestion',`secondary flag-question${flagged ? ' is-flagged' : ''}`,`aria-label="${trHtml("Flag for review",{})}" aria-pressed="${flagged}" title="${flagTitle}"`) : '',
    options.allowFlags ? button(tr("Review flags ({value0})",{value0:flags.size}),'reviewFlags','text',flags.size?'':'hidden') : '',
    options.showNavigator ? button(icon('info'),'navigationHelp','text icon-button',`aria-label="${trHtml("Question status help",{})}" title="${trHtml("Question status help",{})}"`) : ''
  ].join('');
  const positionLabel = tr("Question {value0} of {value1}",{value0:position+1,value1:visible.length});
  const counter = options.showNavigator || options.showProgress ? `<span><span data-quiz-position>${esc(positionLabel)}</span> <span class="muted" data-quiz-answered data-count="${answered}" data-current-done="${Number(quizAnswered(session,questions[session.position],checked))}">${trHtml("· {value2} answered",{value2:answered})}</span></span>` : '';
  const progress = options.showProgress ? `<div class="quiz-progress" role="progressbar" aria-label="${trHtml("Question position",{})}" aria-valuemin="0" aria-valuemax="${visible.length}" aria-valuenow="${position+1}" aria-valuetext="${esc(positionLabel)}"><span style="width:${(position+1)/visible.length*100}%"></span></div>` : '';
  const start = Math.floor(position / QUIZ_MARKER_PAGE_SIZE) * QUIZ_MARKER_PAGE_SIZE;
  const end = Math.min(start+QUIZ_MARKER_PAGE_SIZE,visible.length);
  const markers = options.showNavigator ? `<nav class="question-squares" aria-label="${trHtml("Questions",{})}">${visible.slice(start,end).map((question,slot) => {
    const index = start + slot, current = index === position, flagged = flags.has(question.id);
    const {className,label} = quizMarker(index,quizAnswered(session,question,checked),flagged,current);
    return `<button class="${className}" ${act('position',`data-index="${offset+index}"`)} aria-label="${esc(label)}" title="${esc(label)}" ${current?'aria-current="step"':''}>${index+1}${flagged?'<span class="flag-dot" aria-hidden="true"></span>':''}</button>`;
  }).join('')}</nav>` : '';
  const pages = options.showNavigator && visible.length > QUIZ_MARKER_PAGE_SIZE ? `<div class="palette-pages">${button(tr("Previous"),'position','text',`data-index="${offset+Math.max(0,start-QUIZ_MARKER_PAGE_SIZE)}" ${start===0?'disabled':''} aria-label="${trHtml("Previous question group",{})}"`)}<span>${start+1}–${end}</span>${button(tr("Next"),'position','text',`data-index="${offset+end}" ${end===visible.length?'disabled':''} aria-label="${trHtml("Next question group",{})}"`)}</div>` : '';
  const palette = session.exam?.sections && pages ? `<details class="section-palette"><summary>${trHtml("Questions",{})}</summary>${markers}${pages}</details>` : markers+pages;
  return `<section class="quiz-navigation" aria-label="${trHtml("Quiz navigation",{})}"><div class="quiz-progress-label">${counter}<div class="navigation-tools">${tools}</div></div>${progress}${palette}</section>`;
}

function updateQuizNavigation(root, session, questions, previous) {
  const checked = new Set(session.checkedQuestionIds);
  const flags = new Set(sectionFlags(session));
  const {start:offset,end:limit} = quizRange(session);
  const total = limit-offset, position = session.position-offset;
  const changedPosition = session.position !== previous.position;
  // In-section actions can only change the answer on the outgoing question.
  // Use the last displayed status because typed input mutates the draft before save.
  const outgoing = previous.position-offset;
  const done = quizAnswered(session,questions[previous.position],checked);
  const jump = root.querySelector('#question-jump');
  if (jump) {
    const option = jump.options[outgoing], label = quizJumpLabel(outgoing,total,done);
    if (option.textContent !== label) option.textContent = label;
    if (changedPosition) jump.selectedIndex = position;
  }
  const counter = root.querySelector('[data-quiz-answered]');
  if (counter) {
    const delta = Number(done) - Number(counter.dataset.currentDone);
    if (delta) {
      const answered = Number(counter.dataset.count) + delta;
      counter.dataset.count = answered;
      counter.textContent = tr("· {value2} answered",{value2:answered});
    }
    counter.dataset.currentDone = Number(quizAnswered(session,questions[session.position],checked));
  }
  if (changedPosition && Math.floor((previous.position-offset)/QUIZ_MARKER_PAGE_SIZE) !== Math.floor(position/QUIZ_MARKER_PAGE_SIZE)) {
    const navigation = root.querySelector('.quiz-navigation');
    if (navigation) {
      const open = navigation.querySelector('.section-palette')?.open;
      navigation.outerHTML = quizNavigation(session,questions,{...practice.defaults,...session.practice});
      if (open) root.querySelector('.section-palette')?.setAttribute('open','');
    }
    return;
  }
  if (changedPosition) {
    const label = tr("Question {value0} of {value1}",{value0:position+1,value1:total});
    const counter = root.querySelector('[data-quiz-position]');
    const progress = root.querySelector('.quiz-progress');
    if (counter) counter.textContent = label;
    if (progress) {
      progress.setAttribute('aria-valuenow',position+1);
      progress.setAttribute('aria-valuetext',label);
      progress.firstElementChild.style.width = `${(position+1)/total*100}%`;
    }
  }
  const flag = root.querySelector('.flag-question'), review = root.querySelector('[data-action="reviewFlags"]');
  if (flag) {
    const flagged = flags.has(questions[session.position].id);
    flag.classList.toggle('is-flagged',flagged);
    flag.setAttribute('aria-pressed',flagged);
    flag.title = flagged ? tr("Remove flag") : tr("Flag this question for review");
    flag.querySelector('span').textContent = flagged ? tr("Flagged") : tr("Flag");
    review.hidden = !flags.size;
    review.textContent = tr("Review flags ({value0})",{value0:flags.size});
  }
  for (const square of root.querySelectorAll('.question-square')) {
    const index = Number(square.dataset.index), question = questions[index];
    if (index !== previous.position && index !== session.position) continue;
    const flagged = flags.has(question.id), current = index === session.position;
    const {className,label} = quizMarker(index-offset,quizAnswered(session,question,checked),flagged,current);
    if (square.className === className && square.title === label) continue;
    square.className = className;
    square.setAttribute('aria-label',label);
    square.title = label;
    if (current) square.setAttribute('aria-current','step');
    else square.removeAttribute('aria-current');
    const dot = square.querySelector('.flag-dot');
    if (flagged && !dot) square.insertAdjacentHTML('beforeend','<span class="flag-dot" aria-hidden="true"></span>');
    else if (!flagged) dot?.remove();
  }
}


function updateQuizSurface(root, quiz, session, previous, refreshFeedback = false) {
  const questions = quizQuestions(quiz,session);
  if (session.exam?.sectionIndex !== previous.exam?.sectionIndex || session.exam?.waiting !== previous.exam?.waiting) {
    root.innerHTML = quizSurface(quiz,questions,session);
    const focus = root.querySelector('[data-action="beginSection"], .question-prompt');
    if (focus) { focus.tabIndex = focus.matches('button') ? 0 : -1; focus.focus({preventScroll:true}); }
    return;
  }

  const question = questions[session.position];
  updateQuizNavigation(root,session,questions,previous);
  if (session.position !== previous.position) {
    const shortcuts=root.querySelector('.quiz-shortcuts');
    if(shortcuts)shortcuts.outerHTML=quizShortcutHelp(question);
    root.querySelector('.question-panel').outerHTML = quizQuestionPanel(question,session,questions.length,{...practice.defaults,...session.practice});
    return;
  }
  const answer = session.answers[question.id];
  const checked = session.checkedQuestionIds?.includes(question.id) ?? false;
  const wasChecked = previous.checkedQuestionIds?.includes(question.id) ?? false;
  updateConfidenceControls(root,session,checked);
  const focused = document.activeElement;
  for (const control of root.querySelectorAll('.answer-option')) {
    const {chosen,right,wrong,mark} = quizChoiceState(question,answer,checked,Number(control.dataset.index));
    control.classList.toggle('chosen',chosen);
    control.classList.toggle('feedback-right',right);
    control.classList.toggle('feedback-wrong',wrong);
    control.setAttribute('aria-pressed',chosen);
    control.disabled = checked;
    const indicator = control.querySelector('.option-radio');
    if (indicator.dataset.mark !== mark) {
      indicator.dataset.mark = mark;
      indicator.innerHTML = mark ? icon(mark) : '';
    }
  }
  if (checked !== wasChecked || refreshFeedback) {
    const next = root.querySelector('.question-controls .primary');
    for (const control of root.querySelectorAll('[data-response-context="quiz"]')) control.disabled = checked;
    root.querySelector('.quiz-feedback-slot').innerHTML = quizFeedback(question,session,checked);
    next.innerHTML = quizAdvanceLabel(question,session,questions.length,checked);
    if (focused.disabled && root.contains(focused)) next.focus({preventScroll:true});
  }
}

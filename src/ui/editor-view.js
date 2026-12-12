let draftTimer = null,
  draftOperation = Promise.resolve(),
  draftRevision = 0,
  pendingDraft = null;
function draftStatus(message) {
  const status = $('#draft-status');
  if (status) status.textContent = tr(message);
}
function scheduleDraft() {
  if (!editor) return;
  editor.dirty = true;
  draftRevision++;
  draftStatus(tr('Saving draft…'));
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => flushDraft().catch(error => toast(error.message)), 500);
}
function flushDraft() {
  clearTimeout(draftTimer);
  if (!editor?.dirty && !pendingDraft) return draftOperation;
  const current = editor,
    revision = draftRevision;
  if (current?.dirty)
    pendingDraft = Object.fromEntries(
      [
        'quizId',
        'courseId',
        'unitId',
        'destination',
        'title',
        'questions',
        'page',
        'reference',
        'referenceSelection'
      ]
        .filter(k => current[k] !== undefined)
        .map(k => [k, structuredClone(current[k])])
    );
  const payload = pendingDraft;
  draftOperation = draftOperation
    .catch(() => {})
    .then(() => api.saveDraft(payload))
    .then(saved => {
      meta.draft = saved;
      if (pendingDraft === payload) pendingDraft = null;
      if (current && editor === current && draftRevision === revision) {
        current.dirty = false;
        draftStatus(tr('Draft saved on this device'));
      }
      return saved;
    })
    .catch(error => {
      draftStatus(tr('Draft not saved — retry by editing or closing'));
      throw error;
    });
  return draftOperation;
}
async function clearDraft() {
  clearTimeout(draftTimer);
  await draftOperation.catch(() => {});
  await api.saveDraft(null);
  pendingDraft = null;
  draftOperation = Promise.resolve();
  meta.draft = null;
  meta.draftError = '';
  if (editor) editor.dirty = false;
}
async function recoverDraft() {
  await flushDraft();
  const saved = await api.readDraft();
  if (!saved) {
    meta.draft = null;
    render();
    return;
  }
  editor = saved.editor;
  if (editor.quizId && !find(editor.quizId)) {
    delete editor.quizId;
    delete editor.courseId;
    delete editor.unitId;
    toast(tr('The original quiz is unavailable. Save this draft as a new quiz.'));
  }
  renderEditor();
}
function draftBanner() {
  return meta.draft
    ? `<div class="resume-banner draft-banner"><span>${esc(meta.draft.title || tr('Untitled quiz'))} <small>${trHtml('· Editor draft', {})}</small></span><div class="button-row">${button(tr('Recover draft'), 'recoverDraft', 'secondary')}${button(tr('Discard draft'), 'discardDraft', 'text')}</div></div>`
    : meta.draftError
      ? `<p class="muted">${esc(meta.draftError)}</p>`
      : '';
}
async function editQuiz(quizId, courseId, unitId) {
  await flushDraft();
  if (meta.draft || meta.draftError) {
    showModal(
      tr('Saved editor draft'),
      `<p>${trHtml('Recover or discard the saved draft before starting another editor session.', {})}</p>`,
      `${button(tr('Cancel'), 'closeModal', 'secondary')}${button(tr('Discard draft'), 'discardDraft', 'secondary')}${meta.draft ? button(tr('Recover draft'), 'recoverDraft', 'primary') : ''}`
    );
    return;
  }
  const found = quizId ? find(quizId) : null;
  editor = {
    quizId,
    courseId: found?.course.id || courseId,
    unitId: found?.unit.id || unitId,
    destination: destinationDraft(found?.course.id || courseId, found?.unit.id || unitId),
    title: found?.quiz.title || '',
    ...(found?.quiz.reference ? {reference: structuredClone(found.quiz.reference)} : {}),
    questions: found ? structuredClone(found.quiz.questions) : [blankQuestion()]
  };
  renderEditor();
}
function blankQuestion() {
  return questionModel.blankQuestion();
}
function editorQuestion(q, i, total, preview = false) {
  const html = q.format === 'html',
    formatted = ['html', 'markdown'].includes(q.format),
    limit = html
      ? window.QuiznetContentPolicy.MAX_HTML_LENGTH
      : q.format === 'markdown'
        ? window.QuiznetCodePolicy.MAX_MARKDOWN_LENGTH
        : 10000;
  const type = questionModel.typeOf(q);
  return `<section class="editor-question" data-question-index="${i}">
    <div class="editor-question-heading"><strong>${trHtml('QUESTION', {})} <span class="editor-question-number">${i + 1}</span></strong><div class="editor-tools"><label class="format-switch">${trHtml('Format', {})}<select data-editor="format" data-index="${i}" aria-label="${trHtml('Question format', {})}">${[
      ['text', tr('Text')],
      ['html', 'HTML'],
      ['markdown', 'Markdown']
    ]
      .map(
        ([id, label]) => `<option value="${id}" ${(q.format || 'text') === id ? 'selected' : ''}>${label}</option>`
      )
      .join(
        ''
      )}</select></label>${q.code === undefined ? button(tr('Add code'), 'addCode', 'text', `data-index="${i}"`) : ''}${button(q.image ? tr('Replace image') : tr('Add image'), 'addImage', 'text', `data-index="${i}"`)}${total > 1 ? button(icon('trash'), 'removeQuestion', 'text icon-button', `data-index="${i}" aria-label="${trHtml('Remove question {value1}', {value1: i + 1})}"`) : ''}</div></div>
    <div class="editor-columns"><div class="editor-writing"><label>${trHtml('Question type', {})}<select data-editor="type" data-index="${i}">${questionModel.types.map(t => `<option value="${t.id}" ${type.id === t.id ? 'selected' : ''}>${esc(tr(t.label))}</option>`).join('')}</select></label>
    <label>${trHtml('Question', {})}<textarea data-editor="prompt" data-index="${i}" required maxlength="${limit}" rows="2" dir="auto" placeholder="${html ? `<p>${trHtml('Your question', {})}</p>` : tr('Question')}">${esc(q.prompt)}</textarea></label>
    ${q.format === 'markdown' ? `<p class="muted math-hint">${trHtml('Math: $x^2$ inline or $$...$$ on separate lines. Works in choices and explanations too. Use Add image for a prepared diagram.', {})}</p>` : ''}
    ${q.image ? `<div class="editor-image">${content.image(q)}${button(icon('close'), 'removeImage', 'text icon-button', `data-index="${i}" aria-label="${trHtml('Remove image from question {value1}', {value1: i + 1})}"`)}<label>${trHtml('Image description', {})}<input data-editor="imageAlt" data-index="${i}" value="${esc(q.imageAlt)}" maxlength="500" placeholder="${trHtml('Describe the image', {})}"></label></div>` : ''}
    ${q.code !== undefined ? `<div class="editor-code"><div class="editor-code-heading"><label>${trHtml('Code language', {})}<select data-editor="codeLanguage" data-index="${i}" aria-label="${trHtml('Code language', {})}">${window.QuiznetCodePolicy.languages.map(language => `<option value="${language.id}" ${(q.codeLanguage || 'plaintext') === language.id ? 'selected' : ''}>${esc(tr(language.label))}</option>`).join('')}${!window.QuiznetCodePolicy.languages.some(language => language.id === q.codeLanguage) && q.codeLanguage ? `<option selected value="${esc(q.codeLanguage)}">${trHtml('{value1} (plain text)', {value1: esc(q.codeLanguage)})}</option>` : ''}</select></label>${button(tr('Remove code'), 'removeCode', 'text', `data-index="${i}"`)}</div><label>${trHtml('Code', {})}<textarea class="code-source" data-editor="code" data-index="${i}" maxlength="${window.QuiznetCodePolicy.MAX_CODE_LENGTH}" rows="6" dir="ltr" spellcheck="false" required placeholder="${trHtml('Paste code here', {})}">${esc(q.code)}</textarea></label></div>` : ''}
    </div><div class="editor-answer-column">${editorAnswerFields(q, i, formatted, limit)}
    </div></div><details class="editor-preview" data-preview="${i}"><summary>${trHtml('Preview', {})}</summary><div class="preview-content">${preview ? previewQuestion(q) : ''}</div></details>${questionHintEditor(q, i)}
  </section>`;
}
function previewQuestion(q) {
  return `<div class="preview-prompt">${promptBody(q)}</div><p class="question-instruction">${esc(tr(questionModel.typeOf(q).instruction))}</p>${questionModel.isChoice(q) ? `<div class="preview-options">${questionChoicesContent(q)}</div>` : questionChoicesContent(q)}${q.explanation ? `<div class="explanation">${rich(q.explanation, q)}</div>` : ''}`;
}
function renderEditor(resetScroll = false) {
  const e = editor;
  e.page = Math.max(0, Math.min(e.page || 0, Math.ceil(e.questions.length / EDITOR_PAGE_SIZE) - 1));
  const sourceQuiz = e.quizId ? find(e.quizId)?.quiz : null;
  const sectionWarning =
    sourceQuiz?.sections && !quizModes.retainedSections(sourceQuiz, e.questions)
      ? `<p class="import-warnings" role="status">${trHtml('Saving this question list will remove the imported section names and groups.', {})}</p>`
      : '';
  const start = e.page * EDITOR_PAGE_SIZE;
  const pageQuestions = e.questions.slice(start, start + EDITOR_PAGE_SIZE);
  const scroll = resetScroll ? 0 : $('.modal-body')?.scrollTop || 0,
    open = [...document.querySelectorAll('.editor-preview[open]')].map(el => el.dataset.preview);
  showModal(
    e.quizId ? tr('Edit quiz') : tr('New quiz'),
    `${e.quizId ? `<p class="modal-intro">${esc(courseBy(e.courseId)?.title)} → ${esc(courseBy(e.courseId)?.units.find(u => u.id === e.unitId)?.title)}</p>` : destinationFields(e.destination, 'editor')}<label>${trHtml('Quiz title', {})}<input data-editor="title" value="${esc(e.title)}" placeholder="${trHtml('Quiz 1', {})}" required maxlength="200"></label>${sectionWarning}${referenceEditor()}${questionPager(e.questions.length, EDITOR_PAGE_SIZE, e.page, 'editor')}<div class="editor-layout"><nav class="editor-outline" aria-label="${trHtml('Editor questions', {})}"><strong>${trHtml('Questions', {})}</strong>${pageQuestions.map((q, i) => button(`${esc(editorOutlineLabel(q, start + i))}`, 'editorJump', 'text', `data-index="${start + i}"`)).join('')}</nav><div class="editor-questions">${pageQuestions.map((q, i) => editorQuestion(q, start + i, e.questions.length)).join('')}</div></div>${button(tr('{value0} Add question', {value0: icon('plus')}), 'addQuestion', 'secondary')}<p class="muted" id="draft-status" role="status">${e.dirty ? tr('Saving draft…') : meta.draft ? tr('Draft saved on this device') : tr('Changes will be saved as a recovery draft.')}</p><p class="muted">${trHtml('Close keeps this draft. Cancel discards it.', {})}</p>`,
    `${button(tr('Cancel'), 'cancelEditor', 'secondary', `title="${trHtml('Discard this editor draft', {})}"`)}${submit(tr('Save quiz'))}`,
    saveEditorQuiz,
    true,
    true
  );
  modal.destination = e.destination;
  for (const index of open) $(`.editor-preview[data-preview="${index}"]`)?.setAttribute('open', '');
  pageQuestions.forEach((question, offset) => restoreEditorCode(question, start + offset));
  setTimeout(() => {
    $('.modal-body')?.scrollTo(0, scroll);
  }, 0);
}

function editQuestionField(el) {
  if (!el.dataset.editor || !editor) return;
  const key = el.dataset.editor,
    i = Number(el.dataset.index);
  if (['format', 'type', 'correctAnswers'].includes(key)) return;
  if (key === 'title') editor.title = el.value;
  else if (key === 'option') editor.questions[i].options[Number(el.dataset.option)] = el.value;
  else if (key === 'acceptedAnswer') editor.questions[i].acceptedAnswers[Number(el.dataset.answer)] = el.value;
  else if (key === 'caseSensitive') editor.questions[i].caseSensitive = el.checked;
  else if (key === 'pairLeft' || key === 'pairRight')
    editor.questions[i].pairs[Number(el.dataset.pair)][key === 'pairLeft' ? 'left' : 'right'] = el.value;
  else editor.questions[i][key] = key === 'correctAnswer' ? Number(el.value) : el.value;
  scheduleDraft();
  if (key === 'prompt') {
    const item = $('.editor-outline [data-index="' + i + '"]');
    if (item) item.textContent = editorOutlineLabel(editor.questions[i], i);
  }
  if (key !== 'title') {
    clearTimeout(previewQuestion.timer);
    previewQuestion.timer = setTimeout(() => {
      if (editor) {
        const preview = $(`.editor-preview[data-preview="${i}"][open] .preview-content`);
        if (preview) preview.innerHTML = previewQuestion(editor.questions[i]);
      }
    }, 120);
  }
}
document.addEventListener('focusin', e => {
  const section = e.target.closest('.editor-question');
  if (!section) return;
  for (const item of document.querySelectorAll('.editor-outline button')) {
    const active = item.dataset.index === section.dataset.questionIndex;
    item.classList.toggle('active', active);
    if (active) item.setAttribute('aria-current', 'location');
    else item.removeAttribute('aria-current');
  }
});
document.addEventListener(
  'toggle',
  e => {
    if (e.target.matches('.editor-preview[open]') && editor)
      e.target.querySelector('.preview-content').innerHTML = previewQuestion(
        editor.questions[Number(e.target.dataset.preview)]
      );
  },
  true
);

async function saveEditorQuiz() {
  const {quizId, courseId, unitId, title, questions, destination} = editor;
  const target = destinationTarget(destination);
  try {
    await flushDraft();
    await change({
      type: 'saveQuiz',
      quizId,
      courseId,
      unitId,
      title,
      questions,
      reference: editorReference(),
      ...(!quizId ? {target} : {})
    });
  } catch (error) {
    const question = error.message.match(/Question (\d+)/);
    if (question) {
      editor.page = Math.floor((Number(question[1]) - 1) / EDITOR_PAGE_SIZE);
      renderEditor();
    }
    throw error;
  }
  editor = null;
  let warning = '';
  try {
    await clearDraft();
  } catch (error) {
    warning =
      ' ' +
      tr('The quiz was saved, but the recovery draft could not be removed: {message}', {
        message: tr(error.message)
      });
  }
  await navigateTarget(quizId ? {courseId, unitId} : target);
  toast(tr('Saved.') + warning);
}

function editorOutlineLabel(question, index) {
  const text = content.plain(question.prompt, question.format).slice(0, 55);
  return index + 1 + '. ' + (text || tr('New question'));
}

// Parsing a textarea's HTML strips a leading newline. Restore exact code.
function restoreEditorCode(question, index) {
  if (question.code !== undefined) {
    $(`[data-editor="code"][data-index="${index}"]`).value = question.code;
  }
}

function refreshEditorQuestion(index, focusField) {
  const question = editor.questions[index];
  const selector = `.editor-question[data-question-index="${index}"]`;
  const previous = $(selector);
  const open = previous.querySelector('.editor-preview').open;
  previous.outerHTML = editorQuestion(question, index, editor.questions.length);
  const section = $(selector);
  restoreEditorCode(question, index);
  if (open) section.querySelector('.editor-preview').open = true;
  const outline = $(`.editor-outline [data-index="${index}"]`);
  if (outline) outline.textContent = editorOutlineLabel(question, index);
  if (focusField) section.querySelector(`[data-editor="${focusField}"]`)?.focus({preventScroll: true});
}

function changeQuestionField(control) {
  const field = control.dataset.editor;
  if (!['type', 'format', 'correctAnswers'].includes(field)) return false;
  const index = Number(control.dataset.index);
  const question = editor.questions[index];
  if (field === 'correctAnswers') {
    question.correctAnswers = questionModel.toggleAnswer(
      question,
      question.correctAnswers,
      Number(control.dataset.option)
    );
  } else {
    if (field === 'type') changeEditorResponseType(question, questionModel.typeOf({type: control.value}));
    else question.format = control.value;
    refreshEditorQuestion(index, field);
  }
  scheduleDraft();
  return true;
}

function removeEditorOption(question, index) {
  const type = questionModel.typeOf(question);
  if (question.options.length <= type.minOptions) return;
  question.options.splice(index, 1);
  if (type.selection === 'multiple') {
    question.correctAnswers = question.correctAnswers.filter(i => i !== index).map(i => (i > index ? i - 1 : i));
  } else if (question.correctAnswer === index) question.correctAnswer = 0;
  else if (question.correctAnswer > index) question.correctAnswer--;
}

async function addEditorImage(question) {
  const current = editor;
  const selected = await api.selectImage();
  if (!selected || editor !== current) return false;
  const image = new Image();
  image.src = selected.image;
  try {
    await image.decode();
  } catch {
    throw new Error(tr('This image could not be opened. Choose a valid PNG, JPEG, GIF, or WebP.'));
  }
  if (editor !== current) return false;
  question.image = selected.image;
  question.imageAlt ||= '';
  return true;
}

async function editQuestionStructure(action, fields) {
  const index = Number(fields.index);
  const question = editor.questions[index];
  switch (action) {
    case 'addQuestion':
      if (editor.questions.length >= brief.MAX_QUESTIONS) {
        toast(tr('A quiz can contain up to 10,000 questions.'));
        return;
      }
      editor.questions.push(blankQuestion());
      editor.page = Math.floor((editor.questions.length - 1) / EDITOR_PAGE_SIZE);
      break;
    case 'removeQuestion':
      editor.questions.splice(index, 1);
      removeReferenceQuestion(index);
      break;
    case 'addCode':
      question.code = '';
      question.codeLanguage = 'python';
      break;
    case 'removeCode':
      delete question.code;
      delete question.codeLanguage;
      break;
    case 'addImage':
      if (!(await addEditorImage(question))) return;
      break;
    case 'removeImage':
      delete question.image;
      delete question.imageAlt;
      break;
    case 'addAcceptedAnswer':
      if (question.acceptedAnswers.length >= 20) return;
      question.acceptedAnswers.push('');
      break;
    case 'removeAcceptedAnswer':
      if (question.acceptedAnswers.length <= 1) return;
      question.acceptedAnswers.splice(Number(fields.answer), 1);
      break;
    case 'addMatchingPair':
      if (question.pairs.length >= 20) return;
      question.pairs.push({left: '', right: ''});
      break;
    case 'removeMatchingPair':
      if (question.pairs.length <= 2) return;
      question.pairs.splice(Number(fields.pair), 1);
      break;
    case 'addOption':
      if (question.options.length >= questionModel.typeOf(question).maxOptions) return;
      question.options.push('');
      break;
    case 'removeOption':
      removeEditorOption(question, Number(fields.option));
      break;
    default:
      return;
  }
  scheduleDraft();
  if (action === 'addQuestion' || action === 'removeQuestion') {
    renderEditor();
    if (action === 'addQuestion') $('.editor-question:last-child textarea')?.focus();
  } else {
    refreshEditorQuestion(index, action === 'addCode' ? 'code' : null);
  }
}

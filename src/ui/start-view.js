async function startQuiz(quizId, shuffle = false, attemptId = null, retry = false, courseSelection = null) {
  const source = attemptId ? data.attempts.find(a => a.id === attemptId) : null;
  const place = find(quizId || source?.quizId),
    course = courseSelection
      ? courseBy(courseSelection.courseId)
      : place?.course || courseBy(source?.mixed?.courseId);
  const quiz = retry
    ? source
    : attemptId
      ? source
        ? practice.sessionQuiz(data, {quizId: source.quizId, sourceAttemptId: source.id})
        : null
      : place?.quiz;
  if (!courseSelection && !quiz?.questions.length) return;
  const missedShortcut = attemptId && !retry;
  const preset = practice.builtins.find(p => p.id === (missedShortcut ? 'practice' : 'test'));
  const defaults = missedShortcut ? preset.options : displayPrefs.study;
  const {shuffleQuestions, ...options} = defaults;
  const customized =
    !missedShortcut &&
    (shuffleQuestions ||
      Object.keys(options).some(
        key =>
          Boolean(options[key]) !== Boolean(preset.options[key]) ||
          (typeof options[key] === 'string' && options[key] !== preset.options[key])
      ));
  startDraft = {
    quizId: retry ? source.quizId : quiz?.id,
    attemptId,
    title: quiz?.title ?? course?.title,
    count: quiz?.questions.length ?? 0,
    ...(retry ? {groups: practice.reviewGroups(source, data.savedQuestions?.items), scopes: ['all']} : {}),
    profileId: customized ? 'custom' : preset.id,
    options: {...preset.options, ...options},
    shuffle: shuffle || Boolean(shuffleQuestions) || preset.shuffle
  };
  if (shuffle) startDraft.profileId = 'custom';
  setupStartModes(startDraft, course, courseSelection?.unitId, quiz);
  renderStart();
}
function readStart() {
  const f = new FormData($('#modal-form'));
  const {feedback, trackConfidence} = startDraft.options;
  const wasLoop = startDraft.options.learningLoop;
  const chosen = startDraft.examination.enabled
    ? 'review'
    : (f.get('feedback') ?? (startDraft.options.learningLoop ? 'learning' : feedback));
  startDraft.options = {
    feedback: chosen === 'learning' ? 'instant' : chosen,
    ...(chosen === 'learning' ? {learningLoop: true, trackConfidence: true} : {}),
    shuffleAnswers: f.has('shuffleAnswers'),
    ...Object.fromEntries(practice.displays.map(([key]) => [key, f.has(key)]))
  };
  if (chosen === 'learning' && !wasLoop) {
    startDraft.beforeLoopConfidence = Boolean(trackConfidence);
    startDraft.options.shuffleAnswers = (data.learningLoop?.settings || loopModel.settings()).shuffle;
    $('#modal-form [name=shuffleAnswers]').checked = startDraft.options.shuffleAnswers;
  }
  if (f.has('allowNotes')) startDraft.options.allowNotes = true;
  if (chosen === 'learning' || (wasLoop ? startDraft.beforeLoopConfidence : trackConfidence))
    startDraft.options.trackConfidence = true;
  const confidenceButton = $('#modal-form [data-action=toggleQuizMode][data-mode=confidence]');
  confidenceButton.disabled = chosen === 'learning';
  confidenceButton.setAttribute('aria-pressed', String(Boolean(startDraft.options.trackConfidence)));
  startDraft.shuffle = f.has('shuffle');
}
function renderStart() {
  const d = startDraft,
    profiles = [...practice.builtins, ...(data.practicePresets || [])],
    custom = data.practicePresets?.some(p => p.id === d.profileId);
  const totals = startModeTotals(d),
    {count} = totals;
  showModal(
    tr('Before you start'),
    `<div class="start-summary"><div><p class="eyebrow">${tr(d.mix?.enabled ? 'Mixed practice' : d.examination.enabled ? 'Timed exam' : 'Quiz')}</p><h3>${esc(d.mix?.enabled ? courseBy(d.mix.courseId)?.title : d.title)}</h3><p id="start-summary-details">${esc(startSummaryDetails(d))}</p></div><span id="start-question-count" role="status">${plural(count, 'question')}</span></div>${startModeControls(d, totals)}${d.groups && !d.mix?.enabled ? retryPicker(d.groups, d.scopes) : ''}<div class="start-primary-options"><div class="preset-row"><label>${trHtml('Preset', {})}<select id="start-preset" aria-label="${trHtml('Preset', {})}">${profiles.map(p => `<option value="${esc(p.id)}" ${p.id === d.profileId ? 'selected' : ''}>${esc(practice.builtins.some(item => item.id === p.id) ? tr(p.name) : p.name)}</option>`).join('')}<option value="custom" ${d.profileId === 'custom' ? 'selected' : ''}>${trHtml('Custom', {})}</option></select></label>${button(tr('Save as…'), 'showPresetSave', 'text')}${custom ? button(icon('trash'), 'deletePreset', 'text icon-button', `aria-label="${trHtml('Delete preset', {})}"`) : ''}</div><div class="preset-save" hidden><input id="preset-name" aria-label="${trHtml('Preset name', {})}" maxlength="60" placeholder="${trHtml('Preset name', {})}" disabled>${button(tr('Save preset'), 'savePreset', 'secondary')}</div><label>${trHtml('Answer feedback', {})}<select name="feedback" aria-label="${trHtml('Answer feedback', {})}" ${d.examination.enabled ? 'disabled' : ''}><option value="review" ${d.examination.enabled || d.options.feedback === 'review' ? 'selected' : ''}>${trHtml('Test', {})}</option><option value="instant" ${!d.examination.enabled && d.options.feedback === 'instant' && !d.options.learningLoop ? 'selected' : ''}>${trHtml('Instant feedback', {})}</option><option value="learning" ${d.attemptId || d.groups ? 'disabled' : ''} ${!d.examination.enabled && d.options.learningLoop ? 'selected' : ''}>${trHtml('Learning Loop', {})}</option></select></label></div><fieldset class="start-option-group"><legend>${trHtml('Display & navigation', {})}</legend><div class="practice-options">${practice.displays.map(([key, label]) => `<label><input type="checkbox" name="${key}" data-practice ${d.options[key] ? 'checked' : ''}>${esc(tr(label))}</label>`).join('')}</div></fieldset><fieldset class="start-option-group"><legend>${trHtml('Study tools', {})}</legend><div class="practice-options"><label><input type="checkbox" name="allowNotes" data-practice ${d.options.allowNotes ? 'checked' : ''}>${trHtml('Question notes', {})}</label></div></fieldset><fieldset class="start-option-group"><legend>${trHtml('Question order', {})}</legend><div class="practice-options"><label><input type="checkbox" name="shuffleAnswers" data-practice ${d.options.shuffleAnswers ? 'checked' : ''}>${trHtml('Shuffle answer choices', {})}</label><label><input type="checkbox" name="shuffle" data-practice ${d.shuffle ? 'checked' : ''}>${trHtml('Shuffle questions', {})}</label></div></fieldset><p class="muted start-note">${esc(startFeedbackNote(d))}</p>`,
    modalButtons(tr('Start quiz')),
    async () => {
      readStart();
      const modes = startModeTotals(d),
        mix = d.mix?.enabled ? d.mix : null;
      const type = mix ? 'startMixed' : d.groups ? 'startRetry' : d.attemptId ? 'startMissed' : 'start';
      const sections = configuredSections(d);
      const exam = sections
        ? {sections, transition: d.examination.transition, count: modes.count}
        : d.examination.enabled
          ? {minutes: d.examination.minutes, count: modes.count}
          : undefined;
      await change({
        type,
        quizId: d.quizId,
        attemptId: d.attemptId,
        scopes: d.scopes,
        shuffle: d.shuffle,
        practice: d.options,
        ...(mix ? {courseId: mix.courseId, unitIds: mix.unitIds, count: mix.count} : {}),
        ...(exam ? {exam} : {})
      });
      await navigate('quiz');
    }
  );
  document.querySelector('.modal').classList.add('start-options-dialog');
  modal.startOptions = true;
  $('#modal-form button[type="submit"]').disabled = count === 0;
}

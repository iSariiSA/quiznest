function releaseImportPreview() {
  const draft = modal?.importPreview;
  if (draft) {
    modal.importPreview = null;
    api.cancelImport(draft.token).catch(() => {});
  }
}
function importIssue(issue, answerRevealed) {
  const messages = {
    repeated: tr('Identical content appears elsewhere in this file.'),
    existing: tr('Identical content already exists in your library.'),
    explanation: tr('No explanation provided (optional).'),
    'conflicting-answer': tr('Matching question content has a different answer key. Check both questions.'),
    'similar-options': tr('Some choices differ only in letter case or spacing. Check that they are distinct.'),
    placeholder: tr('Some text looks like an unfinished placeholder.'),
    'all-correct': answerRevealed
      ? tr('Every choice is marked correct. Check that this is intended.')
      : tr('Review the answer-key selection.'),
    'image-description': tr('The image has no description (optional).'),
    'visible-prompt': tr('The question text is empty after safe formatting.'),
    'visible-options': tr('Choice {value0} has no visible text after safe formatting.', {
      value0: (issue.options || []).join(', ')
    })
  };
  return `${esc(messages[issue.code] || tr('Review this question.'))}${issue.related ? ` ${button(tr('View quiz {value0}, question {value1}', {value0: issue.related.packIndex + 1, value1: issue.related.questionIndex + 1}), 'relatedImportQuestion', 'text', `data-pack="${issue.related.packIndex}" data-index="${issue.related.questionIndex}"`)}` : ''}`;
}
function importIndices(draft) {
  return draft.onlyIssues
    ? draft.report.reviewIndices[draft.packIndex]
    : Array.from({length: draft.packs[draft.packIndex].count}, (_, i) => i);
}
function inspectVisibleImportQuestion(draft, packIndex, questionIndex, current) {
  const q = current.question;
  if (!content.plain(q.prompt, q.format).trim()) current.issues.push({code: 'visible-prompt'});
  const options = (q.options || []).flatMap((o, i) =>
    !content.plain(o, q.format).trim() ? [optionLabel(i)] : []
  );
  if (options.length) current.issues.push({code: 'visible-options', options});
  const indices = draft.report.reviewIndices[packIndex];
  if (current.issues.length && !indices.includes(questionIndex)) {
    const position = indices.findIndex(i => i > questionIndex);
    indices.splice(position < 0 ? indices.length : position, 0, questionIndex);
    draft.report.flagged++;
  }
  return current;
}
function importQuestionView(draft) {
  const pack = draft.packs[draft.packIndex],
    current = draft.current,
    indices = importIndices(draft),
    position = indices.indexOf(draft.questionIndex),
    disabled = draft.loading ? 'disabled' : '';
  return `<div class="import-question-controls"><label>${trHtml('Quiz', {})}<select id="import-pack" ${disabled}>${draft.packs.map((p, i) => `<option value="${i}" ${i === draft.packIndex ? 'selected' : ''}>${esc(p.title)} · ${plural(p.count, 'question')}</option>`).join('')}</select></label><label>${trHtml('Show', {})}<select id="import-review-filter" ${disabled}><option value="all" ${!draft.onlyIssues ? 'selected' : ''}>${trHtml('All questions', {})}</option><option value="issues" ${draft.onlyIssues ? 'selected' : ''}>${trHtml('Needs review ({value5})', {value5: draft.report.reviewIndices[draft.packIndex].length})}</option></select></label></div><p class="muted">${esc(pack.course)} → ${esc(pack.unit)}</p>${draft.loading ? `<p class="muted" role="status">${trHtml('Loading question…', {})}</p>` : ''}${
    !current
      ? `<p class="muted">${trHtml('No questions were flagged in this quiz. Choose All questions to inspect it.', {})}</p>`
      : (() => {
          const q = current.question,
            correct = draft.answerRevealed ? questionModel.correctIndices(q) : [],
            warnings = current.issues;
          return `<div class="import-question-navigation"><label>${trHtml('Question number', {})}<input id="import-question-number" inputmode="numeric" maxlength="5" value="${draft.questionIndex + 1}" aria-label="${trHtml('Question number', {})}" ${disabled}></label><span class="muted">${trHtml('of {value2}{value3}', {value2: pack.count, value3: draft.onlyIssues ? tr(' · {value0} of {value1} flagged', {value0: position + 1, value1: indices.length}) : ''})}</span><div class="button-row">${button(tr('Previous question'), 'previousImportQuestion', 'secondary', position <= 0 || draft.loading ? 'disabled' : '')}${button(tr('Next question'), 'nextImportQuestion', 'secondary', position === indices.length - 1 || draft.loading ? 'disabled' : '')}</div></div><article class="import-question-card" aria-label="${trHtml('Question {value6} preview', {value6: draft.questionIndex + 1})}"><div class="import-question-meta"><strong>${trHtml('Question {value7} of {value8}', {value7: draft.questionIndex + 1, value8: pack.count})}</strong><span>${esc(tr(questionModel.typeOf(q).label))}</span></div>${warnings.length ? `<aside class="import-question-issues" aria-label="${trHtml('Question review notes', {})}"><strong>${trHtml('Review notes', {})}</strong><ul>${warnings.map(w => `<li>${importIssue(w, draft.answerRevealed)}</li>`).join('')}</ul></aside>` : `<p class="muted">${trHtml('No automatic review notes for this question.', {})}</p>`}<div class="import-columns"><div class="import-prompt-column"><div class="import-question-prompt">${promptBody(q)}</div><p class="question-instruction">${esc(tr(questionModel.typeOf(q).instruction))}</p></div><div class="import-answer-column"><h3>${trHtml('Answer options', {})}</h3>${questionModel.isChoice(q) ? `<div class="import-question-choices">${q.options.map((option, i) => `<div class="import-choice ${correct.includes(i) ? 'is-correct' : ''}"><span class="option-letter">${optionLabel(i)}</span>${rich(option, q)}${correct.includes(i) ? `<span class="import-correct-label">${trHtml('Correct answer', {})}</span>` : ''}</div>`).join('')}</div>` : questionChoicesContent(q)}${draft.answerRevealed && !questionModel.isChoice(q) ? `<div class="right-answer">${responseCorrectContent(q)}</div>` : ''}${button(draft.answerRevealed ? tr('Hide correct answer') : tr('Show correct answer'), 'toggleImportAnswer', 'secondary', `aria-expanded="${draft.answerRevealed}" ${disabled}`)}${draft.answerRevealed ? (q.explanation ? `<div class="explanation"><strong>${trHtml('Explanation', {})}</strong>${rich(q.explanation, q)}</div>` : `<p class="muted">${trHtml('No explanation provided.', {})}</p>`) : ''}</div></div></article>`;
        })()
  }`;
}
function paintImportQuestion(draft, restoreFocus = null) {
  if (modal?.importPreview !== draft) return;
  const root = $('#import-question-preview'),
    active = document.activeElement,
    focus = restoreFocus || (root.contains(active) ? {id: active.id, action: active.dataset.action} : null);
  root.innerHTML = importQuestionView(draft);
  root.setAttribute('aria-busy', String(draft.loading));
  $('#import-flagged-count').textContent = tr('{questions} flagged for review', {
    questions: plural(draft.report.flagged, 'question')
  });
  $('#modal-form button[type="submit"]').disabled = draft.loading;
  if (focus && !draft.loading) {
    const target = focus.id
      ? document.getElementById(focus.id)
      : root.querySelector(`[data-action="${focus.action}"]:not([disabled])`);
    (target || $('#import-question-number'))?.focus({preventScroll: true});
  }
}
async function loadImportQuestion(draft, packIndex, questionIndex) {
  const root = $('#import-question-preview'),
    active = document.activeElement,
    focus = root.contains(active) ? {id: active.id, action: active.dataset.action} : null;
  const request = ++draft.request;
  draft.loading = true;
  draft.answerRevealed = false;
  paintImportQuestion(draft);
  try {
    const current = questionIndex == null ? null : await api.importQuestion(draft.token, packIndex, questionIndex);
    if (modal?.importPreview !== draft || request !== draft.request) return;
    draft.packIndex = packIndex;
    draft.questionIndex = questionIndex ?? 0;
    draft.current = current ? inspectVisibleImportQuestion(draft, packIndex, questionIndex, current) : null;
  } catch (error) {
    if (modal?.importPreview === draft) toast(error.message);
  } finally {
    if (modal?.importPreview === draft && request === draft.request) {
      draft.loading = false;
      paintImportQuestion(
        draft,
        document.activeElement === document.body || root.contains(document.activeElement) ? focus : null
      );
    }
  }
}
async function importQuestions(destinationOverride) {
  const destination =
    destinationOverride ||
    (view.page === 'instructions'
      ? structuredClone(instructionDestination)
      : destinationDraft(view.courseId, view.unitId, true));
  let preferences;
  try {
    if (!destinationOverride && view.page === 'instructions') preferences = brief.validate(instructionDraft);
  } catch {}
  const preview = await api.importPreview(preferences);
  if (!preview) return;
  try {
    const draft = {
      ...preview,
      destination,
      packIndex: 0,
      questionIndex: 0,
      onlyIssues: false,
      answerRevealed: false,
      loading: false,
      request: 0,
      current: await api.importQuestion(preview.token, 0, 0)
    };
    inspectVisibleImportQuestion(draft, 0, 0, draft.current);
    clearTimeout(toast.timer);
    $('#toast').classList.remove('visible');
    showModal(
      tr('Import'),
      `<p class="modal-intro">${esc(preview.filename)} · ${plural(preview.report.total, 'question')} · ${plural(preview.packs.length, 'quiz')}</p><details class="import-file-summary"><summary>${trHtml('File summary ·', {})} <span id="import-flagged-count">${trHtml('{value3} flagged for review', {value3: plural(preview.report.flagged, 'question')})}</span></summary><div class="import-preview">${preview.packs.map(p => `<div><strong>${esc(p.title)}</strong><span>${trHtml('{value1} → {value2} · {value3} questions', {value1: esc(p.course), value2: esc(p.unit), value3: p.count})}</span>${p.sections?.map(section => `<span class="import-section-count"><bdi>${esc(section.title)}</bdi> · ${plural(section.count, 'question')}${section.durationSeconds ? ' · ' + esc(sectionDurationLabel(section.durationSeconds / 60)) : ''}</span>`).join('') || ''}</div>`).join('')}</div><p class="muted">${questionModel.types.map(t => `${esc(tr(t.label))}: ${preview.report.counts[t.id]}`).join(' · ')}</p></details>${preview.report.warnings.length ? `<aside class="import-warnings"><strong>${trHtml('Review before importing', {})}</strong><ul>${preview.report.warnings.map(w => `<li>${esc(w)}</li>`).join('')}</ul></aside>` : ''}<p class="muted">${trHtml('{value7}All questions will be imported. These local checks do not verify factual correctness or source references.', {value7: preview.report.comparedWithBrief ? tr('Compared with the current quiz brief. ') : ''})}</p><section class="import-inspection" aria-label="${trHtml('Import question preview', {})}"><h3>${trHtml('Question preview', {})}</h3><div id="import-question-preview">${importQuestionView(draft)}</div></section>${destinationFields(destination, 'import', true)}`,
      modalButtons(tr('Import')),
      async () => {
        if (draft.loading) throw new Error(tr('Wait for the question preview to finish loading.'));
        const target = destinationTarget(destination);
        data = await api.importConfirm(preview.token, target);
        await navigateTarget(target);
        toast(tr('Imported.'));
      },
      true,
      false,
      true
    );
    modal.destination = destination;
    modal.importPreview = draft;
  } catch (error) {
    await api.cancelImport(preview.token).catch(() => {});
    throw error;
  }
}

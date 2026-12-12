async function prepareInstructions(courseId, unitId) {
  if (courseId) instructionDestination = destinationDraft(courseId, unitId, true);
  instructionDestination ??= destinationDraft(null, null, true);
  await navigate('instructions', courseId, unitId);
}
function instructionField(f) {
  const p = instructionDraft[f.id],
    selected = p.mode === 'value' ? (f.choices ? p.value : 'value') : p.mode;
  const disabled =
    f.id === 'codeLanguage' && instructionDraft.code.mode === 'value' && instructionDraft.code.value === 'none';
  const choices = [
    ['auto', tr('Let the agent decide')],
    ['ask', tr('Ask me')],
    ...(f.choices || [['value', f.kind === 'number' ? tr('Set a number') : tr('Specify…')]])
  ];
  return `<div class="instruction-field"><label for="brief-${f.id}">${esc(tr(f.label))}</label><select id="brief-${f.id}" data-brief-mode="${f.id}" ${disabled ? 'disabled' : ''}>${choices.map(([id, label]) => `<option value="${id}" ${id === selected ? 'selected' : ''}>${esc(tr(label))}</option>`).join('')}</select>${!f.choices ? `<input id="brief-value-${f.id}" data-brief-value="${f.id}" aria-label="${trHtml('{value2} value', {value2: esc(tr(f.label))})}" type="${f.kind === 'number' ? 'number' : 'text'}" ${f.kind === 'number' ? `min="${f.min || 1}" max="${f.max}" step="1"` : `maxlength="${f.max || 2000}"`} value="${esc(p.value)}" placeholder="${esc(tr(f.placeholder || f.label))}" ${p.mode === 'value' && !disabled ? 'required' : 'hidden disabled'}>` : ''}${f.id === 'count' ? `<p class="muted instruction-count-summary" aria-live="polite">${esc(instructionCountSummary())}</p>` : ''}</div>`;
}
function instructionCountSummary() {
  const mix = brief.mixCounts(instructionDraft);
  if (!mix) return '';
  return mix.open
    ? tr('Mix minimum: {value0}. Counts for {value1} are still undecided.', {
        value0: plural(mix.minimum, 'question'),
        value1: plural(mix.open, 'type')
      })
    : tr('Mix total: {value0}.', {value0: plural(mix.fixed, 'question')});
}
function instructionsView() {
  const types = instructionDraft.types;
  return `<section class="instructions-page"><h1>${trHtml('Prepare a quiz', {})}</h1><p class="instructions-intro">${trHtml('Choose what matters to you. Give the instructions and your study material to an agent, then import the quiz file it returns.', {})}</p><div class="instructions-layout"><form id="instructions-form">${destinationFields(instructionDestination, 'instructions', true)}<div class="instruction-section"><div class="instruction-field"><label for="brief-types">${trHtml('Question types', {})}</label><select id="brief-types" data-brief-mode="types">${[
    ['auto', tr('Let the agent decide')],
    ['ask', tr('Ask me')],
    ['value', tr('Choose my mix')]
  ]
    .map(([id, label]) => `<option value="${id}" ${types.mode === id ? 'selected' : ''}>${label}</option>`)
    .join(
      ''
    )}</select></div><div class="instruction-mix" ${types.mode === 'value' ? '' : 'hidden'}>${questionModel.types
    .map(t => {
      const p = types.value.find(v => v.type === t.id);
      return `<div class="instruction-type"><label for="brief-type-${t.id}">${esc(tr(brief.typeLabel(t)))}</label><select id="brief-type-${t.id}" data-brief-type="${t.id}">${[
        ['auto', tr('Include · agent decides count')],
        ['value', tr('Exact count')],
        ['ask', tr('Ask me for the count')],
        ['omit', tr('Exclude')]
      ]
        .map(([id, label]) => `<option value="${id}" ${p.mode === id ? 'selected' : ''}>${label}</option>`)
        .join(
          ''
        )}</select><input type="number" min="1" max="${brief.MAX_QUESTIONS}" step="1" data-brief-count="${t.id}" aria-label="${trHtml('{value7} count', {value7: esc(tr(brief.typeLabel(t)))})}" value="${esc(p.value)}" ${p.mode === 'value' ? (types.mode === 'value' ? 'required' : 'disabled') : 'hidden disabled'}></div>`;
    })
    .join('')}</div>${brief.fields
    .filter(f => f.basic)
    .map(instructionField)
    .join(
      ''
    )}</div><details class="instruction-advanced"><summary>${trHtml('Advanced', {})} <span>${trHtml('Difficulty, language, images, feedback, and names', {})}</span></summary><p class="muted">${trHtml('Every setting is optional. Choose “Ask me” to have the agent ask before writing questions.', {})}</p><div class="instruction-grid">${brief.fields
    .filter(f => !f.basic && !['course', 'unit'].includes(f.id))
    .map(instructionField)
    .join(
      ''
    )}</div></details><p class="instruction-error" role="alert"></p><div class="instruction-actions">${button(tr('{value0} Save Markdown', {value0: icon('download')}), 'saveInstructions', 'primary')}${button(tr('Copy instructions'), 'copyInstructions')}${button(tr('Preview'), 'previewInstructions', 'text')}</div></form><aside class="brief-summary" id="brief-summary" aria-label="${trHtml('Your brief', {})}">${instructionSummary()}</aside></div><p class="muted instruction-next">${trHtml('Attach the saved .md file and your chapter or notes to your preferred agent. After it creates quiznet-quiz.json, {value10}', {value10: button(tr('Import quiz…'), 'import', 'text')})}<br>${trHtml('Quiznet does not send your material anywhere. Your choices stay in this draft while the app is open.', {})}</p></section>`;
}
function instructionSummary() {
  const names = destinationNames(instructionDestination),
    count = instructionDraft.count,
    types = instructionDraft.types;
  const countText =
    count.mode === 'value'
      ? plural(count.value, 'question')
      : count.mode === 'ask'
        ? tr('Ask me for the count')
        : tr('Agent chooses the count');
  const typeText =
    types.mode === 'value'
      ? types.value
          .filter(t => t.mode !== 'omit')
          .map(t => questionModel.types.find(item => item.id === t.type)?.label)
          .join(', ')
      : types.mode === 'ask'
        ? tr('Ask me for question types')
        : tr('Agent chooses question types');
  return `<h2>${trHtml('Your brief', {})}</h2><p class="muted">${trHtml('A summary of your instructions.', {})}</p><ul><li>${esc(names.course || tr('Agent chooses the course'))}</li><li>${esc(names.unit || tr('Agent chooses the unit'))}</li><li>${esc(countText)}</li><li>${esc(typeText)}</li></ul><h3>${trHtml('Next steps', {})}</h3><ol><li><strong>${trHtml('Prepare instructions', {})}</strong><span>${trHtml('Save or copy your brief.', {})}</span></li><li><strong>${trHtml('Use with your agent', {})}</strong><span>${trHtml('Attach your instructions and material.', {})}</span></li><li><strong>${trHtml('Import quiz', {})}</strong><span>${trHtml('Review the returned quiz file.', {})}</span></li></ol><p class="muted">${trHtml('Your material stays local. You choose what to share.', {})}</p>`;
}
function updateBriefSummary() {
  const summary = $('#brief-summary');
  if (summary) summary.innerHTML = instructionSummary();
}
function updateInstructionControl(el) {
  if (el.dataset.briefMode) {
    const id = el.dataset.briefMode,
      f = brief.fields.find(f => f.id === id),
      p = instructionDraft[id];
    p.mode = ['auto', 'ask'].includes(el.value) ? el.value : 'value';
    if (f?.choices && p.mode === 'value') p.value = el.value;
    const extra = id === 'types' ? $('.instruction-mix') : $(`#brief-value-${id}`);
    if (extra) {
      extra.hidden = p.mode !== 'value';
      if (extra.tagName === 'INPUT') {
        extra.disabled = extra.hidden;
        extra.required = !extra.hidden;
      } else
        for (const input of extra.querySelectorAll('input')) {
          input.disabled = extra.hidden || input.hidden;
          input.required = !input.disabled;
        }
    }
  }
  if (el.dataset.briefValue) {
    const f = brief.fields.find(f => f.id === el.dataset.briefValue);
    instructionDraft[f.id].value = f.kind === 'number' ? Number(el.value) : el.value;
  }
  if (el.dataset.briefType) {
    const p = instructionDraft.types.value.find(v => v.type === el.dataset.briefType);
    p.mode = el.value;
    const input = el.parentElement.querySelector('input');
    input.hidden = p.mode !== 'value';
    input.disabled = input.hidden;
    input.required = !input.hidden;
  }
  if (el.dataset.briefCount)
    instructionDraft.types.value.find(v => v.type === el.dataset.briefCount).value = Number(el.value);
  if (el.dataset.briefType || el.dataset.briefCount || el.dataset.briefMode === 'types') {
    const mix = brief.mixCounts(instructionDraft),
      count = instructionDraft.count;
    if (mix && count.mode !== 'ask') {
      if (!mix.open) instructionDraft.count = {mode: 'value', value: mix.fixed};
      else if (count.mode === 'value' && Number.isInteger(count.value) && count.value < mix.minimum)
        count.value = mix.minimum;
      $('#brief-count').closest('.instruction-field').outerHTML = instructionField(
        brief.fields.find(f => f.id === 'count')
      );
    }
  }
  if (el.dataset.briefMode === 'code') {
    if (instructionDraft.code.mode === 'value' && instructionDraft.code.value === 'none')
      instructionDraft.codeLanguage = {mode: 'auto', value: ''};
    $('#brief-codeLanguage').closest('.instruction-field').outerHTML = instructionField(
      brief.fields.find(f => f.id === 'codeLanguage')
    );
  }
  $('.instruction-count-summary').textContent = instructionCountSummary();
  const error = $('.instruction-error');
  if (error) error.textContent = '';
  updateBriefSummary();
}
async function exportInstructions(action) {
  const form = $('#instructions-form');
  if (!form.reportValidity()) return;
  try {
    const preferences = structuredClone(instructionDraft),
      names = destinationNames(instructionDestination);
    for (const key of ['course', 'unit'])
      preferences[key] = names[key] ? {mode: 'value', value: names[key]} : {mode: 'auto', value: ''};
    const markdown = brief.generate(preferences);
    if (action === 'previewInstructions') {
      showModal(
        tr('Quiz instructions'),
        `<label>${trHtml('Markdown instructions', {})}<textarea class="instruction-preview" aria-label="${trHtml('Markdown instructions', {})}" readonly>${esc(markdown)}</textarea></label>`,
        button(tr('Close'), 'closeModal', 'primary'),
        null,
        true
      );
      return;
    }
    if (await api.instructions(action === 'saveInstructions' ? 'save' : 'copy', preferences))
      toast(
        action === 'saveInstructions'
          ? tr('Instructions saved. Attach them with your study material.')
          : tr('Instructions copied.')
      );
  } catch (error) {
    $('.instruction-error').textContent = error.message;
    $('.instruction-error').scrollIntoView({block: 'nearest'});
  }
}
document.addEventListener('submit', e => {
  if (e.target.id === 'instructions-form') {
    e.preventDefault();
    if (!busy) $('[data-action="saveInstructions"]').click();
  }
});

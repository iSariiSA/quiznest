function destinationDraft(courseId, unitId, automatic = false) {
  return {
    course: courseId || (automatic ? '' : 'new'),
    unit: unitId || (automatic ? '' : 'new'),
    courseTitle: '',
    unitTitle: ''
  };
}
function destinationTarget(d) {
  return !d.course
    ? undefined
    : {
        ...(d.course === 'new' ? {courseTitle: d.courseTitle.trim()} : {courseId: d.course}),
        ...(d.unit === 'new' ? {unitTitle: d.unitTitle.trim()} : d.unit ? {unitId: d.unit} : {})
      };
}
function destinationNames(d) {
  const c = courseBy(d.course);
  return {
    course: d.course === 'new' ? d.courseTitle.trim() : c?.title,
    unit: d.unit === 'new' ? d.unitTitle.trim() : c?.units.find(u => u.id === d.unit)?.title
  };
}
function destinationFields(d, kind, automatic = false) {
  if (d.course !== 'new' && d.course && !courseBy(d.course)) {
    d.course = automatic ? '' : 'new';
    d.unit = automatic ? '' : 'new';
  }
  if (d.unit && d.unit !== 'new' && !courseBy(d.course)?.units.some(u => u.id === d.unit))
    d.unit = automatic ? '' : 'new';
  const c = courseBy(d.course),
    auto = kind === 'instructions' ? tr('Let the agent decide') : tr('From file');
  return `<fieldset class="quiz-destination" data-destination="${kind}" data-automatic="${automatic}"><legend>${kind === 'move' ? tr('Move to') : tr('Save in')}</legend><div class="destination-grid"><div><label>${trHtml('Course', {})}<select aria-label="${trHtml('Course', {})}" data-place="course" ${kind === 'import' ? 'id="import-target" name="target"' : ''}>${automatic ? `<option value="" ${!d.course ? 'selected' : ''}>${auto}</option>` : ''}<option value="new" ${d.course === 'new' ? 'selected' : ''}>${trHtml('New course…', {})}</option>${data.courses.map(c => `<option value="${esc(c.id)}" ${d.course === c.id ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}</select></label>${d.course === 'new' ? `<label>${trHtml('New course name', {})}<input data-place="courseTitle" value="${esc(d.courseTitle)}" maxlength="200" required placeholder="${trHtml('Course name', {})}"></label>` : ''}</div>${d.course ? `<div><label>${trHtml('Unit', {})}<select name="unit" aria-label="${trHtml('Unit', {})}" data-place="unit">${automatic ? `<option value="" ${!d.unit ? 'selected' : ''}>${auto}</option>` : ''}<option value="new" ${d.unit === 'new' ? 'selected' : ''}>${trHtml('New unit…', {})}</option>${(c?.units || []).map(u => `<option value="${esc(u.id)}" ${d.unit === u.id ? 'selected' : ''}>${esc(u.title)}</option>`).join('')}</select></label>${d.unit === 'new' ? `<label>${trHtml('New unit name', {})}<input data-place="unitTitle" value="${esc(d.unitTitle)}" maxlength="200" required placeholder="${trHtml('Unit name', {})}"></label>` : ''}</div>` : ''}</div><p class="destination-summary" aria-live="polite">${destinationSummary(d, kind)}</p></fieldset>`;
}
function destinationSummary(d, kind) {
  const names = destinationNames(d);
  return d.course
    ? `${esc(names.course || tr('New course'))} → ${esc(names.unit || (d.unit === 'new' ? tr('New unit') : kind === 'instructions' ? tr('Agent chooses unit') : tr('Units from file')))}`
    : kind === 'instructions'
      ? tr('The agent will choose course and unit names from your material.')
      : tr('Use the course and unit names in the file.');
}
function updateDestination(el) {
  const group = el.closest('[data-destination]');
  if (!group) return false;
  const kind = group.dataset.destination,
    d = kind === 'instructions' ? instructionDestination : modal?.destination;
  if (!d) return false;
  d[el.dataset.place] = el.value;
  if (el.dataset.place === 'course') d.unit = group.dataset.automatic === 'true' ? '' : 'new';
  if (el.tagName === 'SELECT') {
    const key = el.dataset.place;
    group.outerHTML = destinationFields(d, kind, group.dataset.automatic === 'true');
    $(`[data-destination="${kind}"] [data-place="${key}"]`)?.focus();
  } else group.querySelector('.destination-summary').innerHTML = destinationSummary(d, kind);
  if (kind === 'editor') scheduleDraft();
  if (kind === 'instructions') updateBriefSummary();
  return true;
}
async function navigateTarget(target) {
  const c = target?.courseId
    ? courseBy(target.courseId)
    : data.courses.find(c => c.title.toLowerCase() === target?.courseTitle?.toLowerCase());
  const u = c?.units.find(u =>
    target?.unitId ? u.id === target.unitId : u.title.toLowerCase() === target?.unitTitle?.toLowerCase()
  );
  await navigate('library', c?.id, u?.id);
}

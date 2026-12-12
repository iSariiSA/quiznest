function search() {
  showModal(tr("Search"),`<p class="search-scope" id="search-scope">${trHtml("Find courses, units, quizzes, or question text across your library.",{})}</p><div class="search-input-wrap">${icon('search')}<input id="search-input" type="search" placeholder="${trHtml("Search your library…",{})}" autocomplete="off" aria-label="${trHtml("Search your library",{})}" aria-describedby="search-scope"></div><div id="search-results"></div>`,button(tr("Close"),'closeModal','secondary'),null,true);
  modal.searchIndex = new Map();
  $('#search-input').addEventListener('input',event => renderSearch(event.target.value));
  $('#modal-form').addEventListener('keydown',navigateSearchResults);
  renderSearch('');
}

function searchResultsMarkup(courses,units,quizzes) {
  return `${courses.slice(0,50).map(c=>`<button type="button" class="search-result" ${act('course',`data-id="${c.id}"`)}>${icon('folder')}<div><strong>${esc(c.title)}</strong><span>${trHtml("Course · {value3}",{value3:plural(stats(c).quizzes,'quiz')})}</span></div>${icon('arrow')}</button>`).join('')}
    ${units.slice(0,50).map(({course,unit})=>`<button type="button" class="search-result" ${act('unit',`data-course="${course.id}" data-id="${unit.id}"`)}>${icon('folder')}<div><strong>${esc(unit.title)}</strong><span>${trHtml("Unit · {value3}",{value3:esc(course.title)})}</span></div>${icon('arrow')}</button>`).join('')}
    ${quizzes.slice(0,50).map(({course,unit,quiz})=>`<button type="button" class="search-result" ${act('start',`data-id="${quiz.id}"`)}>${icon('book')}<div><strong>${esc(quiz.title)}</strong><span>${trHtml("Quiz · {value3} → {value4}",{value3:esc(course.title),value4:esc(unit.title)})}</span></div>${icon('arrow')}</button>`).join('')}
    ${!courses.length&&!units.length&&!quizzes.length?`<p class="muted search-empty" role="status">${trHtml("No matches. Try a different name or question text.",{})}</p>`:''}${Math.max(courses.length,units.length,quizzes.length)>50?`<p class="muted">${trHtml("Showing up to 50 matches of each type. Refine your search to see more.",{})}</p>`:''}`;
}

function navigateSearchResults(event) {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const input = $('#search-input');
  const current = event.target;
  if (current !== input && !current.matches('.search-result')) return;
  const first = $('#search-results .search-result');
  if (current === input && event.key === 'Enter') {
    event.preventDefault();
    first?.click();
  } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    if (event.key === 'ArrowDown') (current === input ? first : current.nextElementSibling)?.focus();
    else if (current !== input) (current.previousElementSibling || input).focus();
  }
}

// A superseding query can resume a partially processed bank. The dialog
// owns the index, so an edit or restore cannot reuse stale question text.
function* searchQuizText(index, quiz, title) {
  let entry = index.get(quiz);
  if (!entry) {
    entry = {parts:[title]};
    index.set(quiz,entry);
  }
  if (entry.parts) {
    while (entry.parts.length <= quiz.questions.length) {
      const question = quiz.questions[entry.parts.length-1];
      entry.parts.push(content.plain(question.prompt,question.format));
      yield;
    }
    entry.text = entry.parts.join(' ').toLowerCase();
    delete entry.parts;
  }
  return entry.text;
}

function* collectSearchResults(query,index) {
  const courses = [], units = [], quizzes = [];
  for (const course of data.courses) {
    if (courses.length <= 50 && course.title.toLowerCase().includes(query)) courses.push(course);
    for (const unit of course.units) {
      if (units.length <= 50 && unit.title.toLowerCase().includes(query)) units.push({course,unit});
      for (const quiz of unit.quizzes) {
        if (quizzes.length > 50) break;
        const title = [course.title,unit.title,quiz.title].join(' ');
        if (!query || title.toLowerCase().includes(query) ||
            (yield* searchQuizText(index,quiz,title)).includes(query)) {
          quizzes.push({course,unit,quiz});
        }
        yield;
      }
    }
  }
  return searchResultsMarkup(courses,units,quizzes);
}

async function renderSearch(query) {
  const results = $('#search-results');
  const request = collectSearchResults(query.trim().toLowerCase(),modal.searchIndex);
  modal.searchRequest = request;
  let pending = false;
  while (modal?.searchRequest === request) {
    const deadline = performance.now() + 8;
    do {
      const step = request.next();
      if (step.done) {
        results.innerHTML = step.value;
        return;
      }
    } while (performance.now() < deadline);
    if (!pending) {
      results.innerHTML = '<progress aria-label="' + esc(tr("Search")) + '"></progress>';
      pending = true;
    }
    await scheduler.yield();
  }
}

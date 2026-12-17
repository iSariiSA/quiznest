const api = window.quiznet;
const content = window.QuiznetContent;
const questionModel = window.QuiznetQuestions;
const timing = window.QuiznetTiming;
const practice = window.QuiznetPractice;
const brief = window.QuiznetInstructions;
let instructionDraft = brief.defaults(),
  instructionDestination = null,
  startDraft = null;
const optionLabel = questionModel.optionLabel;
const EDITOR_PAGE_SIZE = 25,
  REVIEW_PAGE_SIZE = 50;
const $ = selector => document.querySelector(selector);
const esc = value =>
  String(value ?? '').replace(
    /[&<>"']/g,
    c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]
  );
const rich = (source, q) =>
  `<div class="rich-content ${['html', 'markdown'].includes(q.format) ? 'html-content' : 'text-content'}" dir="auto">${content.render(source, q.format)}</div>`;
const promptBody = q => `${rich(q.prompt, q)}${content.image(q)}${content.code(q)}`;
let data,
  meta,
  view = {page: 'home', courseId: null, unitId: null},
  busy = false,
  modal = null,
  previousFocus = null,
  editor = null;
let updateState = null,
  updateShown = null;
let navigationHidden = false,
  focusNavigationExpanded = false;
function updateNavigation() {
  const focused = ['quiz', 'compose'].includes(view.page);
  document.body.classList.toggle('navigation-hidden', navigationHidden);
  document.body.classList.toggle('navigation-compact', focused && !focusNavigationExpanded && !navigationHidden);
  document.body.dataset.page = view.page;
  const toggle = $('#navigation-toggle');
  toggle.setAttribute('aria-expanded', String(!navigationHidden && (!focused || focusNavigationExpanded)));
  toggle.setAttribute(
    'aria-label',
    navigationHidden || (focused && !focusNavigationExpanded) ? tr('Show navigation') : tr('Hide navigation')
  );
}
function toggleNavigation() {
  if (['quiz', 'compose'].includes(view.page) && !navigationHidden && !focusNavigationExpanded)
    focusNavigationExpanded = true;
  else {
    navigationHidden = !navigationHidden;
    if (['quiz', 'compose'].includes(view.page)) focusNavigationExpanded = !navigationHidden;
  }
  updateNavigation();
}
api.onBeforeClose(async () => {
  const controls = lockResponseControls();
  try {
    await flushResponses();
    await flushDraft();
  } finally {
    unlockResponseControls(controls);
  }
});
const flatten = () => window.QuiznetLibrary.banks(data);
const find = id => window.QuiznetLibrary.findQuiz(data, id);
const courseBy = id => data.courses.find(c => c.id === id);
const sessionQuiz = () => practice.sessionQuiz(data, data.activeSession);
const stats = window.QuiznetLibrary.courseStats;
const plural = (n, s) => i18n.count(n, s);
const pct = a => Math.round((a.score / a.total) * 100);
const date = s => i18n.date(s, {month: 'short', day: 'numeric'});
const act = (name, attrs = '') => `data-action="${name}" ${attrs}`;
const button = (label, action, cls = 'secondary', attrs = '') =>
  `<button type="button" class="btn ${cls}" ${act(action, attrs)}>${label}</button>`;
function toast(message) {
  $('#toast').textContent = tr(message);
  $('#toast').classList.add('visible');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $('#toast').classList.remove('visible'), 4500);
}
api.onNotice(message => toast(message));
api.onUpdates(receiveUpdates);
async function change(action) {
  await flushResponses();
  const main = $('#main'),
    controls = ['quiz', 'reviewQuestion', 'mistakePractice', 'savedPractice'].includes(view.page)
      ? [...document.querySelectorAll('button[data-action], #question-jump')].filter(control => !control.disabled)
      : [];
  if (controls.length) {
    main.setAttribute('aria-busy', 'true');
    for (const control of controls) control.disabled = true;
  }
  try {
    data = await api.change(action);
    return data;
  } finally {
    if (controls.length) {
      for (const control of controls) if (control.isConnected) control.disabled = false;
      main.removeAttribute('aria-busy');
    }
  }
}
async function navigate(page, courseId = null, unitId = null) {
  if (view.page === 'quiz' && page !== 'quiz' && data.activeSession) await change({type: 'pause'});
  view = {page, courseId, unitId};
  closeModal();
  render();
  $('#main').scrollTop = 0;
}
function pageBreadcrumbs(c, u) {
  const link = (label, action, name) => `<button ${act(action)} aria-label="${name}">${label}</button>`,
    divider = icon('chevron');
  if (view.page === 'compose')
    return `${link(tr('Library'), 'home', tr('Back to Library'))}${divider}<span>${trHtml('Combined quiz', {})}</span>`;
  if (['savedQuestions', 'savedPractice'].includes(view.page))
    return `${link(tr('Home'), 'dashboard', tr('Back to Home'))}${divider}${view.page === 'savedPractice' ? `${link(tr('Saved questions'), 'savedQuestions', tr('Back to Saved questions'))}${divider}<span>${trHtml('Practice', {})}</span>` : `<span>${trHtml('Saved questions', {})}</span>`}`;
  if (['notebook', 'mistakePractice'].includes(view.page))
    return `${link(tr('Daily review'), 'dailyReview', tr('Back to Daily review'))}${divider}${view.page === 'mistakePractice' ? `${link(tr('Mistake notebook'), 'notebook', tr('Back to Mistake notebook'))}${divider}<span>${trHtml('Practice', {})}</span>` : `<span>${trHtml('Mistake notebook', {})}</span>`}`;
  if (view.page === 'reviewQuestion')
    return `${link(tr('Daily review'), 'dailyReview', tr('Back to Daily review'))}${divider}<span>${trHtml('Review', {})}</span>`;
  if (view.page === 'result')
    return `${link(tr('History'), 'history', tr('Back to History'))}${divider}<span>${trHtml('Results', {})}</span>`;
  if (view.page === 'instructions')
    return `${link(tr('New quiz'), 'newQuiz', tr('Back to New quiz'))}${divider}<span>${trHtml('Prepare with an agent', {})}</span>`;
  if (view.page === 'library')
    return c
      ? `<button ${act('home')}>${trHtml('Courses', {})}</button>${divider}${c.collectionId && data.collections?.some(g => g.id === c.collectionId) ? `<button ${act('collectionHome', `data-collection="${esc(c.collectionId)}"`)}>${esc(data.collections.find(g => g.id === c.collectionId).title)}</button>${divider}` : ''}<button ${act('course', `data-id="${esc(c.id)}"`)}>${esc(c.title)}</button>${u ? `${divider}<span>${esc(u.title)}</span>` : ''}`
      : `<span>${trHtml('Courses', {})}</span>`;
  return `<span>${{home: tr('Infinite Learning'), dailyReview: tr('Daily review'), history: tr('History'), settings: tr('Settings'), quiz: tr('Quiz'), explore: tr('Explore')}[view.page] || 'Quiznet'}</span>`;
}
let sidebarMarkup;
function render() {
  rememberAppearanceGroups();
  closeMenu();
  updateNavigation();
  document.body.classList.toggle('library-root', view.page === 'library' && !view.courseId);
  const navigation =
    `<button class="brand" ${act('dashboard')} aria-label="${trHtml('Quiznet home', {})}"><img src="../../assets/brand/mark.svg" alt="" class="brand-mark"><span>Quiznet</span></button><nav class="app-nav" aria-label="${trHtml('Navigation', {})}">${[
      [
        'dashboard',
        tr('Infinite Learning'),
        'grid',
        ['home', 'savedQuestions', 'savedPractice'].includes(view.page)
      ],
      ['home', tr('Library'), 'book', ['library', 'instructions'].includes(view.page)],
      [
        'dailyReview',
        tr('Daily review'),
        'calendar',
        ['dailyReview', 'reviewQuestion', 'notebook', 'mistakePractice'].includes(view.page)
      ],
      ['history', tr('History'), 'history', ['history', 'result'].includes(view.page)],
      ['explore', tr('Explore'), 'spark', view.page === 'explore']
    ]
      .map(
        ([action, label, mark, active]) =>
          `<button class="nav-item ${active ? 'active' : ''}" ${act(action)} aria-label="${label}" title="${label}" ${active ? 'aria-current="page"' : ''}>${icon(mark)}<span>${label}${action === 'explore' ? `<small>${trHtml('Coming soon', {})}</small>` : ''}</span></button>`
      )
      .join(
        ''
      )}</nav><div class="sidebar-bottom" ${view.page === 'quiz' ? 'hidden' : ''}><button class="nav-item ${view.page === 'settings' ? 'active' : ''}" ${act('settings')} aria-label="${trHtml('Settings', {})}" title="${trHtml('Settings', {})}" ${view.page === 'settings' ? 'aria-current="page"' : ''}>${icon('settings')}<span>${trHtml('Settings', {})}</span></button></div>`;

  if (sidebarMarkup !== navigation) {
    $('#sidebar').innerHTML = navigation;
    sidebarMarkup = navigation;
  }

  const c = courseBy(view.courseId),
    u = c?.units.find(item => item.id === view.unitId);
  const crumb = pageBreadcrumbs(c, u);
  const creating = view.page === 'instructions',
    studying = ['quiz', 'reviewQuestion', 'mistakePractice', 'savedPractice'].includes(view.page);
  $('#main').innerHTML =
    `${view.page === 'quiz' ? '' : view.page === 'library' && !c ? libraryToolbar() : `<header class="topbar"><div class="breadcrumbs">${crumb}</div><div class="top-actions">${view.page !== 'settings' ? button(`${icon('search')}`, 'search', 'secondary library-search library-icon-button', `aria-label="${trHtml('Search library', {})}" aria-keyshortcuts="Control+k" title="${trHtml('Search library (Ctrl+K)', {})}"`) : ''}${!creating && !studying && !['settings', 'explore', 'compose'].includes(view.page) ? button(tr('{value0} New quiz', {value0: icon('plus')}), 'newQuiz', view.page === 'home' ? 'secondary' : 'primary', `${c ? `data-course="${c.id}"` : ''} ${u ? `data-unit="${u.id}"` : ''}`) : ''}${button(tr('{value0} Settings', {value0: icon('settings')}), 'settings', 'text header-settings')}</div></header>`}<div class="main-content" id="content">${pageHeading(c, u)}${view.page === 'compose' ? composerView() : view.page === 'savedQuestions' ? savedQuestionsView() : view.page === 'savedPractice' ? savedPracticeView() : view.page === 'home' ? homeView() : view.page === 'notebook' ? notebookView() : view.page === 'mistakePractice' ? mistakePracticeView() : view.page === 'dailyReview' ? dailyReviewView() : view.page === 'reviewQuestion' ? dailyReviewQuestion() : view.page === 'quiz' ? quizView() : view.page === 'result' ? resultView() : view.page === 'history' ? historyView() : view.page === 'settings' ? settingsView() : view.page === 'explore' ? exploreView() : view.page === 'instructions' ? instructionsView() : c ? courseView(c, u) : libraryView()}</div>`;
  updateTimer();
  if (view.page === 'history' && historyState.tab === 'mistakes') loadRepeatedMistakes();
  setTimeout(maybeShowUpdate, 0);
}
function pageHeading(c, u) {
  if (view.page === 'settings' || (view.page === 'library' && !c)) return '';
  const titles = {
    library: u?.title || c?.title || libraryScopeTitle(),
    history: tr('History'),
    settings: tr('Settings')
  };
  const title = titles[view.page];
  if (!title) return '';
  const description =
    view.page === 'library'
      ? u
        ? plural(u.quizzes.length, 'quiz')
        : c
          ? plural(c.units.length, 'unit') + ' · ' + plural(stats(c).quizzes, 'quiz')
          : plural(data.courses.length, 'course') +
            ' · ' +
            plural(window.QuiznetLibrary.counts(data).quizzes, 'quiz')
      : view.page === 'settings'
        ? tr('Manage this device.')
        : tr('See your progress and make room for what matters to you.');
  const actions =
    view.page === 'library'
      ? `<div class="page-actions">${button(tr('Combined quiz'), 'compose', 'secondary')}${c && c.units.some(unit => unit.quizzes.some(quiz => quiz.questions.length)) ? modeTool('mixed', null, 'startCourseMixed', `data-course="${esc(c.id)}" ${u ? `data-unit="${esc(u.id)}"` : ''}`) : ''}${button(`${u ? tr('Unit') : c ? tr('Course') : tr('Library')} actions ${icon('down')}`, u ? 'unitMenu' : c ? 'courseMenu' : 'libraryMenu', 'secondary', `${c ? `data-course="${c.id}"` : ''} ${u ? `data-unit="${u.id}"` : ''} aria-haspopup="menu" aria-expanded="false"`)}</div>`
      : '';
  return `<div class="page-heading"><div class="page-title">${view.page === 'library' ? libraryHeading(c, u, title) : `<h1>` + esc(title) + `</h1>`}<p>${esc(description)}</p></div>${actions}</div>`;
}
function updateTimer() {
  const s = data?.activeSession,
    t = s?.timing,
    now = Date.now(),
    el = $('#quiz-timer'),
    question = $('#question-timer');
  if (el) {
    el.textContent = t ? timing.duration(timing.elapsed(t, now)) : '00:00';
    el.title = t?.partial
      ? tr('Time recorded since this older attempt was resumed')
      : tr('Time spent in this quiz');
  }
  if (question)
    question.textContent = tr('Question {value0}', {
      value0: timing.duration(
        t ? (t.questionMs[s.questionIds[s.position]] || 0) + timing.elapsed(t, now) - t.elapsedMs : 0
      )
    });
  updateExamClock(s, now);
}
setInterval(() => {
  updateTimer();
  refreshExamResult();
}, 500);
initializeExamResults();
function exploreView() {
  return `<section class="explore-placeholder" aria-labelledby="explore-title"><h1 id="explore-title">${trHtml('Explore', {})}</h1><p>${trHtml('Coming soon.', {})}</p></section>`;
}
function resumeBanner() {
  return (
    draftBanner() +
    ((data.pausedSessions || []).length
      ? `<div class="resume-banner"><span>${trHtml('Saved attempts on this device', {})}</span>${button(tr('Saved attempts'), 'savedAttempts', 'secondary')}</div>`
      : '') +
    (data.activeSession
      ? `<div class="resume-banner"><span>${esc(sessionQuiz()?.title)} <small>${trHtml('· In progress', {})}</small></span><div class="button-row">${button(tr('Resume'), 'resume', 'secondary')}${button(icon('more'), 'attemptMenu', 'icon-button text', `aria-label="${trHtml('Unfinished quiz actions', {})}" aria-haspopup="menu" aria-expanded="false"`)}</div></div>`
      : '')
  );
}
function courseView(c, selectedUnit) {
  const units = selectedUnit ? [selectedUnit] : c.units;
  const bestScores = new Map();
  for (const attempt of data.attempts) {
    if (practice.attemptScope(attempt) === 'full') {
      bestScores.set(attempt.quizId, Math.max(bestScores.get(attempt.quizId) ?? 0, pct(attempt)));
    }
  }
  return `${resumeBanner()}${courseFocusBanner(c)}${units.map(u => `<section class="unit-section"><div class="unit-heading">${selectedUnit ? `<h2>${trHtml('Quizzes', {})}</h2>` : `<button class="unit-link" ${act('unit', `data-course="${c.id}" data-id="${u.id}"`)}>${esc(u.title)}${icon('chevron')}</button>`}${!selectedUnit ? `<div class="button-row">` + button(tr('Unit actions {value0}', {value0: icon('down')}), 'unitMenu', 'text', `data-course="${c.id}" data-unit="${u.id}" aria-label="${trHtml('Manage {value2}', {value2: esc(u.title)})}" aria-haspopup="menu" aria-expanded="false"`) + `</div>` : ''}</div><div class="quiz-list">${u.quizzes.map(q => quizRow(q, c, u, bestScores.get(q.id))).join('')}${!u.quizzes.length ? `<div class="empty-unit">${trHtml('No quizzes.', {})}</div>` : ''}</div></section>`).join('')}${!units.length ? empty(tr('No units yet.')) : ''}`;
}
function quizRow(q, c, u, best = null) {
  return `<article class="quiz-row"><div class="quiz-info"><h3>${esc(q.title)}</h3><span>${plural(q.questions.length, 'question')}${best !== null ? tr(' · Best {value0}%', {value0: best}) : ''}</span></div>${button(tr('Start'), 'start', 'secondary', `data-id="${q.id}" aria-label="${trHtml('Start {value1}', {value1: esc(q.title)})}"`)}${button(icon('more'), 'quizMenu', 'icon-button text', `data-course="${c.id}" data-unit="${u.id}" data-id="${q.id}" aria-label="${trHtml('Options for {value3}', {value3: esc(q.title)})}" aria-haspopup="menu" aria-expanded="false"`)}</article>`;
}
function questionPager(total, size, page, kind) {
  if (total <= size) return '';
  const pages = Math.ceil(total / size),
    label = kind === 'editor' ? tr('Edit questions') : tr('Review questions');
  return `<div class="question-pages"><label for="${kind}-page">${label}<select id="${kind}-page" aria-label="${label}">${Array.from({length: pages}, (_, index) => `<option value="${index}" ${index === page ? 'selected' : ''}>${trHtml('{value2}–{value3} of {value4}', {value2: index * size + 1, value3: Math.min((index + 1) * size, total), value4: total})}</option>`).join('')}</select></label><div class="button-row">${button(tr('Previous questions'), kind + 'Page', 'secondary', `data-index="${page - 1}" ${page === 0 ? 'disabled' : ''}`)}${button(tr('Next questions'), kind + 'Page', 'secondary', `data-index="${page + 1}" ${page === pages - 1 ? 'disabled' : ''}`)}</div></div>`;
}
async function backupHistory() {
  const snapshots = await api.backupHistory();
  showModal(
    tr('Backup history'),
    `<p class="muted">${trHtml('A backup is kept before the first library change each day, and before imports, deletions, and restores. Up to {value0} backups / {value1} MB; a larger newest backup is kept on its own. Keep exported backups on another drive too.', {value0: displayPrefs.recoveryCount, value1: displayPrefs.recoveryMiB})}</p><div class="import-preview">${snapshots.length ? snapshots.map(s => `<div class="snapshot-row"><span><strong>${esc(i18n.date(s.createdAt, {dateStyle: 'medium', timeStyle: 'short'}))}</strong><small>${trHtml('{value1} · {value2} MB', {value1: esc(s.reason), value2: (s.bytes / 1024 / 1024).toFixed(2)})}</small></span>${button(tr('Restore…'), 'restoreSnapshot', 'secondary', `data-id="${esc(s.id)}"`)}</div>`).join('') : `<p>${trHtml('No saved backups yet.', {})}</p>`}</div>`,
    `${button(tr('Close'), 'closeModal', 'secondary')}${button(tr('Create backup now'), 'createSnapshot', 'primary')}`
  );
}
function restoreConfirmation(p) {
  showModal(
    tr('Restore this library?'),
    `<p><strong>${esc(p.filename)}</strong> ${trHtml('contains {value1} and {value2}.', {value1: plural(p.courses, 'course'), value2: plural(p.quizzes, 'quiz')})}</p><p>${trHtml('This will replace your current library. A separate copy of it will be kept in the data folder and backup history.', {})}</p>`,
    modalButtons(tr('Restore')),
    async () => {
      data = await api.restoreConfirm(p.token);
      await navigate('library');
      toast(tr('Restored.'));
    }
  );
}
function empty(title) {
  return `<p class="empty-message">${title}</p>`;
}
let menu = null;
function closeMenu() {
  if (menu?.trigger?.isConnected) {
    menu.trigger.setAttribute('aria-expanded', 'false');
    if ($('#menu-root').contains(document.activeElement)) menu.trigger.focus();
  }
  menu = null;
  $('#menu-root').innerHTML = '';
}
function showMenu(trigger, items) {
  closeMenu();
  menu = {trigger};
  trigger.setAttribute('aria-expanded', 'true');
  $('#menu-root').innerHTML =
    `<div class="popover-menu" role="menu">${items.map(([label, action, attrs = '', danger = false]) => button(label, action, `menu-item${danger ? ' menu-danger' : ''}`, `role="${action === 'setLibraryView' ? 'menuitemradio' : 'menuitem'}" ${attrs}`)).join('')}</div>`;
  const el = $('.popover-menu'),
    rect = trigger.getBoundingClientRect();
  el.style.left = `${Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, i18n.direction() === 'rtl' ? rect.left : rect.right - el.offsetWidth))}px`;
  el.style.top = `${Math.max(32, Math.min(innerHeight - el.offsetHeight - 8, rect.bottom + 5))}px`;
  el.querySelector('button')?.focus();
}
function attemptMenu(trigger) {
  if (!data.activeSession) return;
  const items = [[tr('Discard attempt…'), 'discard', '', true]];
  const exam = data.activeSession.exam;
  if (exam && !exam.waiting) {
    if (exam.sections && exam.sectionIndex < exam.sections.length - 1) {
      if (view.page === 'quiz') items.unshift([tr('End section'), 'nextSection']);
    } else items.unshift([tr('Submit exam'), 'submitExam']);
  }
  showMenu(trigger, items);
}
function itemMenu(trigger, type) {
  const courseId = trigger.dataset.course,
    unitId = trigger.dataset.unit,
    quizId = trigger.dataset.id;
  const attrs = `data-course="${esc(courseId)}"${unitId ? ` data-unit="${esc(unitId)}"` : ''}${quizId ? ` data-id="${esc(quizId)}"` : ''}`;
  const items =
    type === 'quiz'
      ? [
          [tr('Edit…'), 'editQuiz', attrs],
          [tr('Move…'), 'moveQuiz', attrs],
          [tr('Shuffle & start'), 'shuffleStart', attrs],
          [tr('Export…'), 'exportQuiz', attrs]
        ]
      : type === 'unit'
        ? [[tr('Rename…'), 'rename', attrs]]
        : [
            [tr('Appearance & collection…'), 'customizeCourse', attrs],
            [
              courseBy(courseId)?.pinned ? tr('Unpin course') : tr('Pin course'),
              'pinCourse',
              attrs + ' data-pinned="' + !courseBy(courseId)?.pinned + '"'
            ],
            [tr('Move up'), 'orderCourse', attrs + ' data-direction="up"'],
            [tr('Move down'), 'orderCourse', attrs + ' data-direction="down"'],
            [tr('Study focus…'), 'courseStudyFocus', attrs],
            [tr('Course history'), 'historyCourse', attrs],
            [tr('New unit…'), 'newUnit', attrs],
            [tr('Rename…'), 'rename', attrs]
          ];
  items.push([tr('Delete…'), 'delete', attrs, true]);
  showMenu(trigger, items);
}
function showModal(title, body, footer, onSubmit, wide = false, isEditor = false, isImport = false) {
  if (!isImport) releaseImportPreview();
  closeMenu();
  postponeUpdateDialog();
  if (editor && !isEditor) {
    flushDraft().catch(error => toast(error.message));
    editor = null;
  }
  if (!modal) previousFocus = document.activeElement;
  modal = {onSubmit};
  $('.app-shell').inert = true;
  $('#navigation-toggle').disabled = true;
  $('#modal-root').innerHTML =
    `<div class="modal-backdrop ${isEditor || isImport ? 'workspace-backdrop' : ''}"><section class="modal ${isEditor ? 'editor-workspace' : isImport ? 'import-workspace' : ''} ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-heading"><h2 id="modal-title">${title}</h2><button class="tiny-button" ${act('closeModal')} aria-label="${trHtml('Close dialog', {})}">${icon('close')}</button></div><form id="modal-form"><div class="modal-body">${body}</div><p class="form-error" role="alert"></p><div class="modal-footer">${footer || button(tr('Cancel'), 'closeModal', 'secondary')}</div></form></section></div>`;
  $('#modal-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (!modal?.onSubmit || busy) return;
    busy = true;
    const values = new FormData(e.target),
      controls = (editor ? [...e.target.elements] : [e.submitter]).filter(el => el && !el.disabled);
    for (const control of controls) control.disabled = true;
    try {
      await modal.onSubmit(values);
    } catch (error) {
      const errorBox = $('.form-error');
      if (errorBox) errorBox.textContent = error.message;
      else toast(error.message);
    } finally {
      busy = false;
      for (const control of controls) if (control.isConnected) control.disabled = false;
    }
  });
  setTimeout(() => {
    const fields = document.querySelectorAll(
      '.modal-body input:not([disabled]):not([type="radio"]):not([type="hidden"]), .modal-body textarea:not([disabled]), .modal-body select:not([disabled])'
    );
    ([...fields].find(field => field.getClientRects().length) || $('.modal button:not([disabled])'))?.focus();
  }, 0);
}
function closeModal() {
  releaseImportPreview();
  postponeUpdateDialog();
  if (editor)
    flushDraft()
      .then(() => {
        if (!editor && view.page === 'library') render();
      })
      .catch(error => toast(error.message));
  modal = null;
  editor = null;
  $('#modal-root').innerHTML = '';
  $('.app-shell').inert = false;
  $('#navigation-toggle').disabled = false;
  if (previousFocus?.isConnected) previousFocus.focus();
  previousFocus = null;
  setTimeout(maybeShowUpdate, 0);
}
const submit = (label, cls = 'primary') => `<button class="btn ${cls}" type="submit">${label}</button>`;
const modalButtons = label => `${button(tr('Cancel'), 'closeModal', 'secondary')}${submit(label)}`;
function newCourse() {
  createLibraryCourse();
}
function newUnit(courseId) {
  if (!courseId) {
    newCourse();
    return;
  }
  showModal(
    tr('New unit'),
    `<label>${trHtml('Unit name', {})}<input name="title" placeholder="${trHtml('Unit 1: Cells', {})}" maxlength="200" required></label>`,
    modalButtons(tr('Create')),
    async f => {
      await change({type: 'createUnit', courseId, title: f.get('title')});
      const u = courseBy(courseId).units.at(-1);
      await navigate('library', courseId, u.id);
    }
  );
}
function newQuiz(courseId, unitId) {
  const attrs = `data-course="${esc(courseId)}" data-unit="${esc(unitId)}"`;
  showModal(
    tr('New quiz'),
    `<p class="modal-intro">${trHtml('Choose one way to add your quiz. All three save to your local library.', {})}</p><div class="quiz-create-choices">${[
      [tr('Write manually'), 'newManual', 'edit', tr('Write questions and answers in the editor.')],
      [
        tr('Prepare with an agent'),
        'prepareAgent',
        'spark',
        tr('Build instructions for an agent, then import its quiz file.')
      ],
      [tr('Import file'), 'newImport', 'upload', tr('Add an existing Quiznet JSON or CSV quiz.')]
    ]
      .map(([label, action, mark, detail]) =>
        button(
          `${icon(mark)}<span><strong>${label}</strong><small>${detail}</small></span>${icon('chevron')}`,
          action,
          'secondary quiz-create-choice',
          `${attrs} aria-label="${label}"`
        )
      )
      .join('')}</div>`,
    button(tr('Cancel'), 'closeModal'),
    null
  );
}
function manage(action, b) {
  const quizId = b.dataset.id,
    courseId = b.dataset.course,
    unitId = b.dataset.unit;
  const c = courseBy(courseId),
    u = c?.units.find(u => u.id === unitId),
    q = quizId ? find(quizId)?.quiz : null,
    item = q || u || c;
  if (!item) return;
  if (action === 'rename')
    showModal(
      tr('Rename'),
      `<label>${trHtml('Name', {})}<input name="title" value="${esc(item.title)}" required maxlength="200"></label>`,
      modalButtons(tr('Save')),
      async f => {
        await change({type: 'rename', courseId, unitId, quizId, title: f.get('title')});
        closeModal();
        render();
      }
    );
  else
    showModal(
      tr('Delete this {value0}?', {value0: tr(q ? 'quiz' : u ? 'unit' : 'course')}),
      `<p><strong>${esc(item.title)}</strong> ${trHtml('will be removed along with {value1}.', {value1: q ? 'its practice history' : u ? 'its quizzes and practice history' : tr('its units, quizzes, and practice history')})}</p>`,
      `${button(tr('Cancel'), 'closeModal', 'secondary')}${submit(tr('Delete'), 'danger')}`,
      async () => {
        await change({type: 'delete', courseId, unitId, quizId});
        if (!courseBy(view.courseId)) await navigate('library');
        else if (view.unitId && !courseBy(view.courseId)?.units.some(u => u.id === view.unitId))
          await navigate('library', view.courseId);
        else {
          closeModal();
          render();
        }
        toast(tr('Deleted.'));
      }
    );
}
function moveQuiz(quizId) {
  const found = find(quizId);
  if (!found) return;
  const destination = destinationDraft(found.course.id, found.unit.id);
  showModal(
    tr('Move quiz'),
    `<p class="modal-intro"><strong>${esc(found.quiz.title)}</strong><br>${trHtml('From {value1} → {value2}', {value1: esc(found.course.title), value2: esc(found.unit.title)})}</p>${destinationFields(destination, 'move')}<p class="muted">${trHtml('History and unfinished progress stay with this quiz.', {})}</p>`,
    modalButtons(tr('Move quiz')),
    async () => {
      const target = destinationTarget(destination);
      await change({type: 'moveQuiz', quizId, target});
      await navigateTarget(target);
      toast(tr('Quiz moved.'));
    }
  );
  modal.destination = destination;
}
function help() {
  showModal(
    tr('Help'),
    `<h3>${esc(tr('Written answers and matching'))}</h3><p>${esc(tr('Written answers are checked against accepted answers set by the author. Extra spaces are ignored; letter case is optional. Matching questions connect every item with one shuffled answer. Both save your progress and work in quizzes and review.'))}</p><p>${trHtml('Organize', {})} <strong>${trHtml('Courses → Units → Quizzes', {})}</strong>${trHtml('. Create questions in the editor or import a JSON or CSV file.', {})}</p><p>${trHtml('Choose', {})} <strong>${trHtml('New quiz → Prepare with an agent', {})}</strong> ${trHtml('to save or copy Markdown instructions for another agent. Attach your study material with the instructions, answer any preferences marked', {})} <strong>${trHtml('Ask me', {})}</strong>${trHtml(', then import the complete JSON quiz it returns. Optional choices are under', {})} <strong>${trHtml('Advanced', {})}</strong>.</p><p>${trHtml('Choose a', {})} <strong>${trHtml('Question type', {})}</strong> ${trHtml('for each question: single answer, multiple answers, or true/false. Mix types in one quiz. Use', {})} <strong>${trHtml('Add option', {})}</strong> ${trHtml('for more choices; true/false has two editable labels. Multiple-answer questions require all correct choices and no others.', {})}</p><p>${trHtml('Use', {})} <strong>${trHtml('Add image', {})}</strong> ${trHtml('for local PNG, JPEG, GIF, or WebP images (up to 2 MB). Choose', {})} <strong>HTML</strong> ${trHtml('or', {})} <strong>Markdown</strong> ${trHtml('in the Format selector for formatting, and open', {})} <strong>${trHtml('Preview', {})}</strong> ${trHtml('to check it. Images are included in exports and backups.', {})}</p><p>${trHtml('Choose', {})} <strong>${trHtml('Add code', {})}</strong>${trHtml(', select its language, and paste your snippet. Code is displayed with syntax highlighting and preserved indentation; it is never run. In Markdown, use fenced code blocks: three backticks, a language name such as python, your code on the following lines, and three closing backticks. Markdown also works in choices and explanations.', {})}</p><h3>${trHtml('JSON · one quiz', {})}</h3><pre>{
  "course": "Biology",
  "unit": "Unit 1: Cells",
  "title": "Quiz 1",
  "questions": [{
    "prompt": "Where is most DNA stored?",
    "options": ["Nucleus", "Ribosome"],
    "correctAnswer": 0,
    "explanation": "Most DNA is in the nucleus."
  }]
}</pre><p class="muted"><strong>${trHtml('correctAnswer', {})}</strong> ${trHtml('is zero-based: 0 = A, 1 = B. Letters or exact answer text work too. Set', {})} <code>"type": "multiple-answer"</code> ${trHtml('with', {})} <code>"correctAnswers": [0, 2]</code> ${trHtml('for multiple answers. Use', {})} <code>"type": "true-false"</code> ${trHtml('with two options and one', {})} <code>correctAnswer</code> ${trHtml('for true/false. Omit type for single answer. A questions array alone is accepted; multiple quizzes use', {})} <code>{ "quizzes": [ … ] }</code>.</p><h3>${trHtml('CSV · one question per row', {})}</h3><pre>course,unit,title,question,option_a,option_b,answer,explanation
Biology,Cells,Quiz 1,Where is most DNA?,Nucleus,Ribosome,A,Inside the nucleus.</pre><p class="muted">${trHtml('Use consecutive option_a, option_b, …, option_z, option_aa columns. Choice questions support {value0}–{value1} options. CSV answers use letters or exact option text. For multiple answers, add a type column containing multiple-answer and quote a JSON array in the answer cell:', {value0: questionModel.types[0].minOptions, value1: questionModel.types[0].maxOptions})} <code>"[0,2]"</code>${trHtml('. Use true-false for binary questions. Optional code and code_language columns attach a snippet; use format=markdown for Markdown content. Quote fields containing commas or line breaks. Files up to 20 MB and 10,000 questions per import.', {})}</p><p>${trHtml('Keyboard:', {})} <kbd>Ctrl K</kbd> ${trHtml('searches your library. In a quiz,', {})} <kbd>1</kbd>–<kbd>9</kbd> ${trHtml('selects or toggles the corresponding answer and arrow keys move between questions. All choices are reachable with Tab.', {})}</p>`,
    button(tr('Close'), 'closeModal', 'primary'),
    null,
    true
  );
}

document.addEventListener('input', e => {
  if (view.page === 'compose' && ['composer-search', 'composer-title', 'composer-total'].includes(e.target.id)) {
    composerControl(e.target);
    return;
  }
  if (modal?.startOptions && ['examMinutes', 'sectionMinutes', 'sectionSeconds'].includes(e.target.name)) {
    readModeControl(e.target);
    return;
  }
  if (e.target.matches('input[data-place]')) {
    updateDestination(e.target);
    return;
  }
  if (e.target.matches('[data-brief-value],[data-brief-count]')) updateInstructionControl(e.target);
  editQuestionField(e.target);
});
document.addEventListener('change', async e => {
  if (view.page === 'compose' && composerControl(e.target)) return;
  if (e.target.id === 'study-report-scope' && modal?.studyReport) {
    const info = modal.studyReport;
    $('#study-report-count').textContent = reportIncluded(e.target.value, info);
    return;
  }
  if (['import-pack', 'import-review-filter', 'import-question-number'].includes(e.target.id)) {
    const draft = modal?.importPreview;
    if (!draft || draft.loading) return;
    if (e.target.id === 'import-pack') {
      const packIndex = Number(e.target.value),
        indices = draft.onlyIssues ? draft.report.reviewIndices[packIndex] : [0];
      await loadImportQuestion(draft, packIndex, indices[0] ?? null);
    } else if (e.target.id === 'import-review-filter') {
      draft.onlyIssues = e.target.value === 'issues';
      const indices = importIndices(draft);
      await loadImportQuestion(
        draft,
        draft.packIndex,
        indices.includes(draft.questionIndex) ? draft.questionIndex : (indices[0] ?? null)
      );
    } else {
      const number = Number(e.target.value);
      if (
        !/^\d+$/.test(e.target.value) ||
        !Number.isInteger(number) ||
        number < 1 ||
        number > draft.packs[draft.packIndex].count
      ) {
        e.target.value = String(draft.questionIndex + 1);
        toast(tr('Choose a question number in this quiz.'));
        return;
      }
      draft.onlyIssues = false;
      await loadImportQuestion(draft, draft.packIndex, number - 1);
    }
    return;
  }
  if (e.target.id === 'automatic-updates') {
    const enabled = e.target.checked;
    e.target.disabled = true;
    try {
      receiveUpdates(await api.setUpdateAutomatic(enabled));
    } catch (error) {
      receiveUpdates(await api.getUpdates());
      toast(error.message);
    }
    return;
  }
  if (e.target.id === 'editor-page' && editor && !busy) {
    editor.page = Number(e.target.value);
    renderEditor(true);
    return;
  }
  if (e.target.id === 'review-page' && !busy) {
    view.reviewPage = Number(e.target.value);
    render();
    $('#main').scrollTop = 0;
    return;
  }
  if (readModeControl(e.target)) return;
  if (e.target.name === 'retryScope' && startDraft?.groups) {
    updateRetrySelection(e.target);
    return;
  }
  if (e.target.id === 'start-preset') {
    const preset = [...practice.builtins, ...(data.practicePresets || [])].find(p => p.id === e.target.value);
    if (preset) {
      startDraft.profileId = preset.id;
      startDraft.options = {...practice.defaults, ...preset.options};
      startDraft.shuffle = preset.shuffle;
      renderStart();
    } else {
      readStart();
      startDraft.profileId = 'custom';
      const remove = $('[data-action=deletePreset]');
      if (remove) remove.hidden = true;
    }
    return;
  }
  if (startDraft && e.target.matches('[data-practice],select[name=feedback]')) {
    readStart();
    startDraft.profileId = 'custom';
    $('#start-preset').value = 'custom';
    const remove = $('[data-action=deletePreset]');
    if (remove) remove.hidden = true;
    $('.start-note').textContent = startFeedbackNote(startDraft);
    $('#start-summary-details').textContent = startSummaryDetails(startDraft);
    updateStartModeTotals();
  }
  if (e.target.matches('[data-brief-mode],[data-brief-type]')) updateInstructionControl(e.target);
  if (editor && changeQuestionField(e.target)) return;
  if (e.target.matches('select[data-place]')) {
    updateDestination(e.target);
    return;
  }
  if (e.target.id === 'question-jump') await jumpToQuestion(Number(e.target.value), e.target);
});
document.addEventListener('click', async e => {
  const w = e.target.closest('[data-window]');
  if (w) {
    await api.window(w.dataset.window);
    return;
  }
  const b = e.target.closest('[data-action]');
  const menuClick = e.target.closest('.popover-menu');
  if (menu && !menuClick && !e.target.closest('[aria-haspopup="menu"]')) closeMenu();
  if (!b || b.disabled || busy) return;
  if (menuClick) closeMenu();
  const a = b.dataset.action;
  busy = true;
  const responseLocks = lockResponseControls();
  try {
    await flushResponses();
    switch (a) {
      case 'showStudyAids':
        openStudyAids(b);
        break;
      case 'saveQuestion':
        await saveQuestionFrom(b);
        break;
      case 'savedQuestions':
        await openSavedQuestions(Number(b.dataset.page || 0));
        break;
      case 'savedClearFilters':
        await updateSavedFilter('clear');
        break;
      case 'savedStart':
        await startSavedPractice();
        break;
      case 'savedDiscard':
        endSavedPractice();
        break;
      case 'savedReveal': {
        view.savedReveals ??= new Set();
        const key = b.dataset.key;
        if (view.savedReveals.has(key)) view.savedReveals.delete(key);
        else view.savedReveals.add(key);
        render();
        [...document.querySelectorAll('[data-action=savedReveal]')].find(el => el.dataset.key === key)?.focus();
        break;
      }
      case 'savedChoice':
        await chooseReviewOption('saved', b);
        break;
      case 'savedCheck':
        await checkReviewResponse('saved');
        break;
      case 'savedNext':
        await change({type: 'savedNext', token: data.savedQuestions.session.token});
        if (data.savedQuestions.session) {
          await navigate('savedPractice');
          document.querySelector('.question-prompt')?.focus();
        } else await openSavedQuestions();
        break;
      case 'reviewWrittenAnswer':
        openWrittenReview(b);
        break;
      case 'undoWrittenReview':
        if (modal?.writtenReviewSource) await applyWrittenReview(modal.writtenReviewSource, false, false);
        break;
      case 'copyQuestion':
        await copyQuestionFrom(b);
        break;
      case 'toggleNavigation':
        toggleNavigation();
        break;
      case 'filterReview': {
        const filter = b.dataset.filter;
        view.reviewFilter = filter;
        view.reviewPage = 0;
        render();
        $(`[data-action="filterReview"][data-filter="${filter}"]`)?.focus();
        break;
      }
      case 'editorJump': {
        const section = $('.editor-question[data-question-index="' + Number(b.dataset.index) + '"]');
        section?.scrollIntoView({block: 'start'});
        section?.querySelector('[data-editor="prompt"]')?.focus({preventScroll: true});
        break;
      }
      case 'previousImportQuestion':
      case 'nextImportQuestion': {
        const draft = modal?.importPreview;
        if (!draft || draft.loading) break;
        const indices = importIndices(draft),
          position = indices.indexOf(draft.questionIndex) + (a === 'nextImportQuestion' ? 1 : -1);
        if (position >= 0 && position < indices.length)
          await loadImportQuestion(draft, draft.packIndex, indices[position]);
        break;
      }
      case 'relatedImportQuestion': {
        const draft = modal?.importPreview;
        if (draft && !draft.loading) {
          draft.onlyIssues = false;
          await loadImportQuestion(draft, Number(b.dataset.pack), Number(b.dataset.index));
        }
        break;
      }
      case 'toggleImportAnswer': {
        const draft = modal?.importPreview;
        if (draft && !draft.loading) {
          draft.answerRevealed = !draft.answerRevealed;
          paintImportQuestion(draft);
        }
        break;
      }
      case 'checkUpdates':
        checkForUpdates();
        break;
      case 'viewUpdate':
        showUpdate();
        break;
      case 'laterUpdate':
      case 'skipUpdate': {
        receiveUpdates(await api.remindUpdate(a === 'skipUpdate' ? 'skip' : 'later', b.dataset.version));
        updateShown = null;
        if (modal) modal.updateVersion = null;
        closeModal();
        break;
      }
      case 'downloadUpdate': {
        receiveUpdates(await api.openUpdate(b.dataset.version));
        updateShown = null;
        if (modal) modal.updateVersion = null;
        closeModal();
        toast(tr('Release page opened in your browser.'));
        break;
      }
      case 'notebook':
        await openNotebook(Number(b.dataset.page || 0));
        break;
      case 'mistakeRemove':
        removeNotebookCopy(b.dataset.key);
        break;
      case 'mistakeNote':
        notebookNote(b.dataset.key);
        break;
      case 'mistakeStart':
        await change({type: 'mistakeStart'});
        await refreshNotebook();
        await navigate('mistakePractice');
        break;
      case 'mistakeChoice':
        await chooseReviewOption('mistake', b);
        break;
      case 'mistakeCheck':
        await checkReviewResponse('mistake');
        break;
      case 'mistakeNext':
        await change({type: 'mistakeNext', token: notebookState.session.token});
        await refreshNotebook();
        await navigate(notebookState.session ? 'mistakePractice' : 'notebook');
        break;
      case 'dailyReview':
        await navigate('dailyReview');
        break;
      case 'reviewSettings':
        dailyReviewSettings();
        break;
      case 'reviewBegin':
        await change({type: 'reviewBegin'});
        await navigate('reviewQuestion');
        break;
      case 'reviewChoice':
        await chooseReviewOption('daily', b);
        break;
      case 'reviewCheck':
        await checkReviewResponse('daily');
        break;
      case 'reviewRate':
        await change({type: 'reviewRate', token: data.dailyReview?.active?.token, rating: b.dataset.rating});
        await advanceDailyReview();
        break;
      case 'dashboard':
        await navigate('home');
        break;
      case 'courseStudyFocus':
        editCourseFocus(b.dataset.course);
        break;
      case 'setLanguage':
        await chooseLanguage(b.dataset.language);
        break;
      case 'settingsTab':
        openSettingsSection(b.dataset.section, b.dataset.target);
        break;
      case 'appearanceTab':
        if (appearanceTabs().some(([id]) => id === b.dataset.tab)) {
          appearanceTab = b.dataset.tab;
          refreshSettingsPane();
          document.querySelector('[data-action="appearanceTab"][data-tab="' + appearanceTab + '"]')?.focus();
        }
        break;
      case 'appearancePreview':
        appearancePreviewAction(b);
        break;
      case 'expandAppearancePreview':
        expandAppearancePreview();
        break;
      case 'resetAppearanceSample':
        resetAppearanceSample();
        refreshAppearancePreview(true);
        break;
      case 'quizAppearancePreset':
        await updateQuizAppearance(quizAppearanceModel.preset('large'));
        render();
        document.querySelector('[data-action="quizAppearancePreset"]')?.focus();
        toast(tr('Large-text appearance applied.'));
        break;
      case 'resetQuizAppearanceGroup': {
        const defaults = quizAppearanceModel.defaults(),
          keys = b.dataset.group
            ? quizAppearanceModel.groups[b.dataset.group]
            : appearanceTab === 'quiz'
              ? [...quizAppearanceModel.groups.quiz, ...quizAppearanceModel.groups.markers]
              : quizAppearanceModel.groups[appearanceTab];
        await updateQuizAppearance(Object.fromEntries(keys.map(key => [key, defaults[key]])));
        render();
        document.querySelector('[data-action="resetQuizAppearanceGroup"]')?.focus();
        break;
      }
      case 'resetQuizAppearance':
        await saveDisplayPreferences({quizAppearance: quizAppearanceModel.defaults()});
        render();
        document.querySelector('[data-action="resetQuizAppearance"]')?.focus();
        toast(tr('Study appearance reset.'));
        break;
      case 'settingsAccent':
        await saveDisplayPreferences({accent: b.dataset.accent});
        render();
        [...document.querySelectorAll('[data-action="settingsAccent"]')]
          .find(el => el.dataset.accent === b.dataset.accent)
          ?.focus();
        break;
      case 'refreshStorage':
        loadStorage();
        break;
      case 'openSupport':
        await api.openSupportPage(b.dataset.page);
        break;
      case 'manageHistory':
        openHistoryManager(true);
        break;
      case 'backToHistorySelection':
        openHistoryManager();
        break;
      case 'historyManagePage':
        historyManager.page = Number(b.dataset.page);
        refreshHistoryManager();
        break;
      case 'historySelectMatches': {
        const matches = historyManagerEntries().filter(
          e => !unfinishedAttempts().some(s => s.sourceAttemptId === e.attempt.id)
        );
        historyManager.selected = new Set(matches.slice(0, 10000).map(e => e.attempt.id));
        refreshHistoryManager();
        if (matches.length > 10000) toast(tr('Selected the first 10,000 matching sessions.'));
        break;
      }
      case 'historyClearSelection':
        historyManager.selected.clear();
        refreshHistoryManager();
        break;
      case 'exportHistorySelection':
        if (await api.exportHistory([...historyManager.selected])) toast(tr('History summaries exported.'));
        break;
      case 'previewHistoryRemoval':
        await previewHistoryRemoval();
        break;
      case 'libraryScope': {
        const kind = b.dataset.kind,
          id = b.dataset.collection;
        if (
          ['all', 'pinned', 'unassigned'].includes(kind) ||
          (kind === 'collection' && data.collections?.some(g => g.id === id))
        ) {
          libraryScope = {kind, id};
          render();
          [...document.querySelectorAll('[data-action="libraryScope"]')]
            .find(el => el.dataset.kind === kind && el.dataset.collection === id)
            ?.focus();
        }
        break;
      }
      case 'libraryCreateMenu':
        showMenu(b, [
          [tr('New quiz…'), 'newQuiz'],
          [tr('New course…'), 'newCourse'],
          [tr('New collection…'), 'newCollection']
        ]);
        break;
      case 'libraryViewMenu':
        libraryViewMenu(b);
        break;
      case 'setLibraryView':
        await setLibraryMode(b.dataset.mode);
        break;
      case 'displaySettings':
        await navigate('settings');
        openSettingsSection('appearance', 'library-view-preference');
        break;
      case 'resetDisplay':
        await saveDisplayPreferences({
          libraryView: 'cards',
          rememberView: true,
          interfaceScale: 100,
          theme: 'dark',
          accent: 'sage',
          textScale: 100,
          density: 'comfortable'
        });
        libraryMode = 'cards';
        render();
        $('[data-action="resetDisplay"]')?.focus();
        break;
      case 'customizeCourse':
        customizeCourse(b.dataset.course);
        break;
      case 'resetCourseAppearance': {
        const form = $('#modal-form');
        await change({
          type: 'courseCustomize',
          courseId: b.dataset.course,
          appearance: null,
          collectionId: form.elements.collectionId.value
        });
        closeModal();
        render();
        break;
      }
      case 'newCollection':
        editCollection();
        break;
      case 'editCollection':
        editCollection(b.dataset.collection);
        break;
      case 'removeCollection':
        removeCollection(b.dataset.collection);
        break;
      case 'collectionMenu':
        collectionMenu(b);
        break;
      case 'manageCollections':
        manageCollections(Number(b.dataset.page) || 0);
        break;
      case 'organizeCourses':
        organizeCourses(Number(b.dataset.page) || 0);
        break;
      case 'pinCourse':
      case 'orderCourse':
      case 'pinCollection':
      case 'orderCollection':
        await organizeAction(a, b);
        break;
      case 'collectionHome':
        libraryScope = {kind: 'collection', id: b.dataset.collection};
        await navigate('library');
        break;
      case 'historyClear':
        setHistoryFilter('clear');
        break;
      case 'historyTab':
        if (Object.hasOwn(window.QuiznetHistory.tabs, b.dataset.tab)) {
          historyState.tab = b.dataset.tab;
          render();
          $('.history-tabs [aria-pressed="true"]')?.focus({preventScroll: true});
          persistHistoryView();
        }
        break;
      case 'historyMistakeRetry':
        loadRepeatedMistakes();
        break;
      case 'historyMistakePage':
        historyState.mistakePage = Number(b.dataset.page);
        render();
        break;
      case 'historyMistakeResult': {
        const index = Number(b.dataset.index);
        view = {page: 'result', attemptId: b.dataset.id, reviewPage: Math.floor(index / REVIEW_PAGE_SIZE)};
        render();
        const question = $(`[data-result-question="${index}"]`);
        question?.focus({preventScroll: true});
        question?.scrollIntoView({block: 'start'});
        break;
      }
      case 'historyPage':
      case 'historyQuizPage':
      case 'historyCoursePage': {
        const key = a === 'historyPage' ? 'page' : a === 'historyQuizPage' ? 'quizPage' : 'coursePage';
        historyState[key] = Math.max(0, Number(b.dataset.page) || 0);
        render();
        break;
      }
      case 'historyCourse':
        historyState.filter = {
          ...(view.page === 'history' ? historyState.filter : window.QuiznetHistory.defaults()),
          courseId: b.dataset.course,
          unitId: '',
          quizId: '',
          focus: '',
          unlinked: false
        };
        historyState.page = historyState.quizPage = historyState.coursePage = historyState.mistakePage = 0;
        await navigate('history');
        persistHistoryView();
        break;
      case 'historyFocus':
        historyState.filter = {
          ...historyState.filter,
          focus: b.dataset.focus,
          courseId: '',
          unitId: '',
          quizId: '',
          unlinked: false
        };
        historyState.page = historyState.quizPage = historyState.coursePage = historyState.mistakePage = 0;
        render();
        persistHistoryView();
        break;
      case 'home':
        libraryScope = {kind: 'all', id: ''};
        await navigate('library');
        break;
      case 'course':
        await navigate('library', b.dataset.id);
        break;
      case 'unit':
        await navigate('library', b.dataset.course, b.dataset.id);
        break;
      case 'instructions':
        await prepareInstructions(
          view.page === 'library' ? view.courseId : null,
          view.page === 'library' ? view.unitId : null
        );
        break;
      case 'history':
        await navigate('history');
        break;
      case 'explore':
        await navigate('explore');
        break;
      case 'settings':
        await navigate('settings');
        break;
      case 'help':
        help();
        break;
      case 'search':
        search();
        break;
      case 'closeModal':
        closeModal();
        break;
      case 'cancelEditor':
        await clearDraft();
        editor = null;
        closeModal();
        render();
        break;
      case 'recoverDraft':
        await recoverDraft();
        break;
      case 'discardDraft':
        await clearDraft();
        editor = null;
        closeModal();
        render();
        toast(tr('Draft discarded.'));
        break;
      case 'newCourse':
        newCourse();
        break;
      case 'newUnit':
        newUnit(b.dataset.course || view.courseId);
        break;
      case 'newQuiz':
        newQuiz(b.dataset.course || view.courseId, b.dataset.unit || view.unitId);
        break;
      case 'newManual':
        await editQuiz(null, b.dataset.course, b.dataset.unit);
        break;
      case 'newImport':
        closeModal();
        await importQuestions(destinationDraft(b.dataset.course, b.dataset.unit, true));
        break;
      case 'prepareAgent':
        await prepareInstructions(b.dataset.course, b.dataset.unit);
        break;
      case 'editQuiz':
        await editQuiz(b.dataset.id);
        break;
      case 'moveQuiz':
        moveQuiz(b.dataset.id);
        break;
      case 'rename':
      case 'delete':
        manage(a, b);
        break;
      case 'libraryMenu':
        showMenu(b, [
          [tr('Organize courses…'), 'organizeCourses'],
          [tr('Manage collections…'), 'manageCollections']
        ]);
        break;
      case 'attemptMenu':
        attemptMenu(b);
        break;
      case 'courseMenu':
        itemMenu(b, 'course');
        break;
      case 'unitMenu':
        itemMenu(b, 'unit');
        break;
      case 'quizMenu':
        itemMenu(b, 'quiz');
        break;
      case 'loopStart':
        await change({type: 'startLoop', courseId: b.dataset.course});
        await navigate('quiz');
        break;
      case 'loopCourse':
        learningCourseSettings(b.dataset.course);
        break;
      case 'loopSettings':
        settingsSection = 'learning';
        await navigate('settings');
        break;
      case 'loopMigrateDaily':
        showModal(
          tr('Import Daily Review schedules'),
          `<p>${trHtml('Existing due dates are kept as a starting point. FSRS begins with your next observed answer. The original Daily Review remains available.', {})}</p>`,
          modalButtons(tr('Import')),
          async () => {
            await change({type: 'loopMigrateDaily'});
            closeModal();
            render();
          }
        );
        break;
      case 'compose':
        await openComposer();
        updateComposerStatus();
        break;
      case 'composerRemove':
        rememberComposerOpen();
        composerDraft.sources.splice(Number(b.dataset.index), 1);
        render();
        updateComposerStatus();
        break;
      case 'composerDistribute':
        distributeComposerTotal();
        break;
      case 'composerReview':
        reviewComposer();
        break;
      case 'savedAttempts':
        savedAttempts();
        break;
      case 'resumeSession':
        await change({type: 'resumeSession', id: b.dataset.id});
        await navigate('quiz');
        break;
      case 'discardSession': {
        const id = b.dataset.id;
        showModal(
          tr('Discard attempt?'),
          `<p>${trHtml('Discard the saved answers for this attempt?', {})}</p>`,
          modalButtons(tr('Discard attempt')),
          async () => {
            await change({type: 'discardSession', id});
            await navigate('home');
            savedAttempts();
          }
        );
        break;
      }
      case 'startRetry':
        await startQuiz(null, false, b.dataset.id, true);
        break;
      case 'quizNote':
        openQuizNote();
        break;
      case 'toggleQuizMode':
        toggleQuizMode(b);
        break;
      case 'startCourseMixed':
        await startQuiz(null, false, null, false, {courseId: b.dataset.course, unitId: b.dataset.unit});
        break;
      case 'rateConfidence': {
        const s = data.activeSession;
        await changeQuiz({type: 'confidence', questionId: s.questionIds[s.position], value: b.dataset.value}, b);
        break;
      }
      case 'nextSection':
        confirmSectionEnd();
        break;
      case 'beginSection':
        await changeQuiz({type: 'beginSection', sectionIndex: Number(b.dataset.section)}, b);
        break;
      case 'submitExam':
        confirmExamSubmission();
        break;
      case 'removeQuizNote':
        await saveQuizNote('');
        break;
      case 'startMissed':
        await startQuiz(null, false, b.dataset.id);
        break;
      case 'start':
        await startQuiz(b.dataset.id);
        break;
      case 'shuffleStart':
        await startQuiz(b.dataset.id, true);
        break;
      case 'resume':
        await change({type: 'resume'});
        await navigate('quiz');
        break;
      case 'pause': {
        const s = data.activeSession,
          f = find(s?.quizId);
        await navigate('library', f?.course.id || courseBy(s?.mixed?.courseId)?.id, f?.unit.id);
        break;
      }
      case 'answer': {
        const s = data.activeSession,
          q = indexedQuestions(sessionQuiz()).get(b.dataset.question);
        await changeQuiz(
          {
            type: 'answer',
            questionId: q.id,
            answer: questionModel.toggleAnswer(q, s.answers[q.id], Number(b.dataset.index))
          },
          b
        );
        break;
      }
      case 'navigationHelp':
        navigationHelp();
        break;
      case 'advance':
        if (!(await revealCurrent())) {
          await changeQuiz({type: 'position', position: Number(b.dataset.index)}, b);
        }
        break;
      case 'flagQuestion':
        await changeQuiz(
          {type: 'flag', questionId: data.activeSession.questionIds[data.activeSession.position]},
          b
        );
        break;
      case 'reviewFlags': {
        const s = data.activeSession,
          flags = sectionFlags(s),
          next = flags.find(id => s.questionIds.indexOf(id) > s.position) || flags[0];
        if (next) {
          closeModal();
          await changeQuiz({type: 'position', position: s.questionIds.indexOf(next)}, b);
        }
        break;
      }
      case 'showPresetSave':
        $('.preset-save').hidden = false;
        $('#preset-name').disabled = false;
        $('#preset-name').focus();
        break;
      case 'savePreset': {
        readStart();
        const name = $('#preset-name').value;
        await change({type: 'savePreset', name, practice: startDraft.options, shuffle: startDraft.shuffle});
        startDraft.profileId = data.practicePresets.find(
          p => p.name.toLowerCase() === name.trim().toLowerCase()
        ).id;
        renderStart();
        toast(tr('Preset saved.'));
        break;
      }
      case 'deletePreset': {
        readStart();
        await change({type: 'deletePreset', id: startDraft.profileId});
        startDraft.profileId = 'custom';
        renderStart();
        break;
      }
      case 'position':
        await changeQuiz({type: 'position', position: Number(b.dataset.index)}, b);
        break;
      case 'finish': {
        if (data.activeSession.exam) {
          confirmExamSubmission();
          break;
        }
        if (await revealCurrent()) break;
        const s = data.activeSession,
          quiz = sessionQuiz(),
          missing = firstIncompleteQuestion(quiz, s);
        if (missing >= 0) {
          await changeQuiz({type: 'position', position: missing}, b);
          toast(
            s.practice?.feedback === 'instant'
              ? tr('Answer every question and use Next to view feedback.')
              : tr('Answer every question.')
          );
        } else if (s.flaggedQuestionIds?.length) {
          showModal(
            tr('Flagged questions'),
            `<p>${trHtml('{value0} flagged for review.', {value0: plural(s.flaggedQuestionIds.length, 'question')})}</p>`,
            `${button(tr('Review flags'), 'reviewFlags', 'secondary')}${submit(tr('Finish quiz'))}`,
            completeQuiz
          );
        } else await completeQuiz();
        break;
      }
      case 'discard':
        showModal(
          tr('Discard attempt?'),
          `<p>${trHtml('Your saved answers for', {})} <strong>${esc(sessionQuiz()?.title)}</strong> ${trHtml('will be discarded. The quiz stays in your library.', {})}</p>`,
          `${button(tr('Cancel'), 'closeModal', 'secondary')}${submit(tr('Discard attempt'), 'danger')}`,
          async () => {
            await change({type: 'discard'});
            await navigate('library');
          }
        );
        break;
      case 'result':
        view = {page: 'result', attemptId: b.dataset.id};
        render();
        break;
      case 'studyReport':
        await studyReportDialog(b.dataset.id);
        break;
      case 'saveInstructions':
      case 'copyInstructions':
      case 'previewInstructions':
        await exportInstructions(a);
        break;
      case 'import':
        await importQuestions();
        break;
      case 'exportQuiz':
        if (await api.exportQuiz(b.dataset.id)) toast(tr('Exported.'));
        break;
      case 'backup':
        if (await api.backup()) toast(tr('Backup saved.'));
        break;
      case 'openData':
        await api.openData();
        break;
      case 'restore': {
        const p = await api.restorePreview();
        if (p) restoreConfirmation(p);
        break;
      }
      case 'backupHistory':
        await backupHistory();
        break;
      case 'createSnapshot':
        await api.createSnapshot();
        await backupHistory();
        toast(tr('Recovery backup saved.'));
        break;
      case 'restoreSnapshot':
        restoreConfirmation(await api.snapshotPreview(b.dataset.id));
        break;
      case 'checkLibrary': {
        const checks = await api.checkLibrary();
        showModal(
          tr('Library check'),
          `<p class="muted">${trHtml('This reads the current library and rolling backup without changing either file. It checks stored structure, references, and attempts; it does not test disk hardware or verify answers.', {})}</p><div class="import-preview">${checks.map(c => `<div><strong>${esc(c.name)} · ${esc(c.status)}</strong><span>${c.status === 'valid' ? `${plural(c.courses, 'course')} · ${plural(c.quizzes, 'quiz')} · ${plural(c.questions, 'question')} · ${plural(c.attempts, 'saved attempt')}` : esc(c.detail)}</span></div>`).join('')}</div>`,
          button(tr('Close'), 'closeModal', 'primary')
        );
        break;
      }
      case 'editorPage':
        editor.page = Number(b.dataset.index);
        renderEditor(true);
        break;
      case 'reviewPage':
        view.reviewPage = Number(b.dataset.index);
        render();
        $('#main').scrollTop = 0;
        break;
      default:
        if (editor) await editQuestionStructure(a, b.dataset);
    }
  } catch (error) {
    toast(error.message);
  } finally {
    unlockResponseControls(responseLocks);
    busy = false;
    setTimeout(maybeShowUpdate, 0);
  }
});
async function jumpToQuestion(position, trigger) {
  const session = data.activeSession;
  if (busy || !session || session.exam?.waiting) return;
  const {start, end} = quizRange(session);
  if (!Number.isInteger(position) || position < start || position >= end) return;
  busy = true;
  const locks = lockResponseControls();
  try {
    await changeQuiz({type: 'position', position}, trigger);
  } catch (error) {
    const jump = $('#question-jump');
    if (jump) jump.value = String(data.activeSession.position);
    toast(error.message);
  } finally {
    unlockResponseControls(locks);
    busy = false;
  }
}
document.addEventListener('keydown', e => {
  if (view.page === 'settings' && !modal && !menu && !busy && handleSettingsKeys(e)) return;
  if (e.ctrlKey && (e.code === 'KeyK' || e.key.toLowerCase() === 'k')) {
    e.preventDefault();
    if (!busy && !modal && view.page !== 'quiz') search();
    return;
  }
  if (menu) {
    if (e.key === 'Escape') {
      const trigger = menu.trigger;
      closeMenu();
      trigger?.focus();
      e.preventDefault();
      return;
    }
    const items = [...document.querySelectorAll('.popover-menu button')],
      index = items.indexOf(document.activeElement);
    if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
      items[(index + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
      e.preventDefault();
      return;
    }
    if (e.key === 'Tab') closeMenu();
  }
  if (modal) {
    if (e.key === 'Escape' && !busy) closeModal();
    if (e.key === 'Tab') {
      const items = [
        ...document.querySelectorAll(
          '.modal button, .modal input, .modal textarea, .modal select, .modal a[href], .modal summary, .modal [tabindex]'
        )
      ].filter(el => !el.disabled && el.tabIndex >= 0 && el.offsetParent !== null);
      const first = items[0],
        last = items.at(-1);
      if (e.shiftKey && (document.activeElement === first || !items.includes(document.activeElement))) {
        last?.focus();
        e.preventDefault();
      } else if (!e.shiftKey && (document.activeElement === last || !items.includes(document.activeElement))) {
        first?.focus();
        e.preventDefault();
      }
    }
    return;
  }
  if (
    view.page === 'quiz' &&
    data.activeSession &&
    !data.activeSession.exam?.waiting &&
    !busy &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.metaKey &&
    !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)
  ) {
    if (i18n.digit(e.key)) {
      const b = document.querySelectorAll('[data-action="answer"]')[i18n.digit(e.key) - 1];
      if (b) {
        e.preventDefault();
        b.click();
      }
    }
    if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
      const forward = e.key === (i18n.direction() === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
      e.preventDefault();
      jumpToQuestion(data.activeSession.position + (forward ? 1 : -1), e.target);
    }
  }
});
api
  .get()
  .then(async result => {
    data = result.library;
    meta = result.meta;
    updateState = meta.updates;
    let languageNotice = '';
    try {
      await loadLanguage(meta.display.language || 'en');
    } catch {
      languageNotice = 'The language file could not be loaded. English is in use; your preferences are preserved.';
    }
    receiveDisplayPreferences(meta.display, true);
    if (meta.expiredExamOnLaunch) showQuizResult(meta.expiredExamOnLaunch);
    else render();
    if (languageNotice || meta.notice) toast(languageNotice || meta.notice);
  })
  .catch(error => {
    $('#main').innerHTML =
      `<div class="empty-state"><h1>${trHtml('We couldn’t open your library.', {})}</h1><p>${esc(error.message)}</p></div>`;
  });

function settingsSections(){return [['appearance',tr("Appearance")],['language',tr('Language')],['study',tr("Study")],['learning',tr("Infinite Learning")],['history',tr("History")],['data',tr("Data & recovery")],['help',tr("Help")],['about',tr("About")]];}
let settingsSection='appearance',settingsQuery='',storageState=null,historyManager=null;
function settingsCatalog(){return [['language',tr('Interface language'),tr('Language, Arabic, Spanish, English and reading direction'),'language-search'],
 ['appearance',tr("Review appearance"),tr("Daily review, saved practice, results, text, colors and cards"),'qa-reviewQuestionSize'],
 ['appearance',tr("Quiz reading"),tr("Question and answer text size, font, colors, layout and spacing"),'qa-questionSize'],['appearance',tr("Question markers"),tr("Circles, squares, navigation numbers and progress colors"),'qa-markerShape'],['appearance',tr("Quiz editor appearance"),tr("Editor font, size, colors, question number shapes, code font and wrapping"),'qa-editorSize'],
 ['appearance',tr("Theme"),tr("Dark, light, or follow Windows"),'setting-theme'],['appearance',tr("Accent color"),tr("Sage, blue, violet, amber"),'accent-picker'],['appearance',tr("Text size"),tr("Larger reading text"),'setting-textScale'],['appearance',tr("Spacing"),tr("Compact or comfortable density"),'setting-density'],['appearance',tr("Interface size"),tr("Resize text and controls, zoom"),'interface-scale'],['appearance',tr("Library view"),tr("Cards, names only, details, remember layout"),'library-view-preference'],
 ['learning',tr("Infinite Learning"),tr("Learning settings"),'learning-settings'],
 ['study',tr("Quiz defaults"),tr("Feedback, shuffle questions and answers, timers, navigation, flags"),'study-defaults'],['study',tr("Daily review"),tr("Daily limit and quizzes to review"),'settings-review-limit'],
 ['history',tr("Remember History"),tr("Save filters, default view, group by course or collection"),'setting-rememberHistory'],['history',tr("Manage history"),tr("Select, export CSV, remove sessions with a recovery copy"),'manage-history-button'],
 ['data',tr("Backups"),tr("Save, restore, recovery points and retention limits"),'recovery-count'],['data',tr("Storage"),tr("Study files, disk usage, data folder"),'storage-summary'],['data',tr("Library health"),tr("Check the library and recovery copy"),'library-health-button'],
 ['help',tr("Guides and FAQs"),tr("Questions, answers, quizzes, imports, keyboard shortcuts, offline help"),'help-topics'],['about',tr("Updates"),tr("Check for updates, automatic checking"),'update-settings'],['about','GitHub',tr("Repository, source code, project"),'support-links'],['about',tr("App information"),tr("Version, MIT license, copyright, privacy and local storage"),'app-information'],['help',tr("Report a problem"),tr("Bug reports and suggestions"),'help-support']
];}
function helpTopics(){return [
 [tr("Written answers and matching"),tr("Written answers are checked against accepted answers set by the author. Extra spaces are ignored; letter case is optional. Matching questions connect every item with one shuffled answer. Both save your progress and work in quizzes and review.")],
 [tr("Create a quiz"),tr("Choose + → New quiz in Library, or New quiz on another browsing page. Write manually, prepare instructions for an external AI, or import a local JSON/CSV file. The course and unit are chosen when saving.")],
 [tr("Prepare a quiz with AI"),tr("Choose New quiz → Prepare with an agent. Set your preferences and copy or save the instructions. Give them and your study material to your AI chat, then import the complete quiz file it returns. Quiznet itself does not upload your study material.")],
 [tr("Question types and answer choices"),tr("A quiz can mix single answer, multiple answers, and true/false. Multiple answers require every correct choice and no incorrect choices. Use Preview when editing formatted questions.")],
 [tr("Import formats"),tr("A JSON quiz has course, unit, title and questions. Choice questions use options with correctAnswer or correctAnswers. Written answers use acceptedAnswers; matching uses pairs of left/right text. Open the full reference for examples.")],
 [tr("Save and copy questions"),tr("Use the star to save a separate question copy. Saved questions can be filtered by course, unit and quiz. Copy question includes its prompt and all answer choices, without revealing answers or explanations.")],
 [tr("Daily review and difficult questions"),tr("Choose the quizzes you want to review. Answer and check, then rate Again, Hard, Good or Easy. Repeated ratings count toward the daily limit, which resets at local midnight. Changing the limit keeps today’s progress.")],
 [tr("Collections and course focus"),tr("Collections group courses. Course options let you change icons, emoji, colors, collection, pins and order. Study focus labels are Long-term focus, For now, Low priority and Not set; they organize History without changing the review schedule.")],
 [tr("Unfinished attempts and editor drafts"),tr("Answers save as you study. Resume continues the same attempt and answer order. Closing an editor keeps its recovery draft; Cancel discards that draft. Recover or discard it before beginning another edit.")],
 [tr("History and cleanup"),tr("History shows completed quiz sessions; daily, saved and mistake practice have separate progress. Manage history selects session summaries for CSV export or previewed removal. Removal preserves quizzes and saves a recovery point first. Results needed by an unfinished retry cannot be removed.")],
 [tr("Backups and restoring"),tr("Save a full backup to another drive occasionally. Restore previews the file before replacing the library and preserves a recovery copy of the current state. Library backups include study history and unfinished progress; device appearance preferences stay on this computer.")],
 [tr("Does Quiznet work offline?"),tr("Yes. Courses, questions, images, practice and backups stay local. Optional update checks contact GitHub for release information. Repository and issue buttons open your browser only when clicked.")],
 [tr("Keyboard shortcuts"),tr("Ctrl+K opens library search. Tab moves through controls; Enter or Space activates them. Escape closes a dialog or menu. In menus use the Up/Down arrows. During a quiz, 1–9 selects the visible answer choice; Left/Right moves between questions.")]
];}
function settingsOptions(id,choices,value,attrs=''){return `<select id="${id}" ${attrs}>${choices.map(([v,label])=>`<option value="${v}" ${v===value?'selected':''}>${esc(tr(label))}</option>`).join('')}</select>`;}
function settingsRow(label,id,control,description=''){return `<div class="setting-row"><div><label for="${id}">${label}</label>${description?`<p class="muted">${description}</p>`:''}</div><div class="setting-control">${control}</div></div>`;}
function settingsAction(title,description,label,action,id=''){return `<div class="settings-row"><div><h3>${title}</h3><p class="muted">${description}</p></div>${button(label,action,'secondary',id?`id="${id}"`:'')}</div>`;}
function settingsSearchResults() {
  const sections = new Map(settingsSections());
  const words = i18n.searchText(settingsQuery).trim().split(/\s+/);
  const matches = settingsCatalog().filter(item => {
    const text = i18n.searchText(item.map(value => value + ' ' + i18n.source(value)).join(' '));
    return words.every(word => text.includes(word));
  });
  const heading = `<h2 class="settings-section-title" tabindex="-1">${trHtml("Search results",{})}</h2>`;
  if (!matches.length) {
    return heading + `<p class="muted" role="status">${trHtml("No settings match. Try “theme”, “backup”, or “history”.",{})}</p>`;
  }
  return heading + matches.map(([section, title, description, target]) => button(
    `${icon(settingsIcons[section])}<span><strong>${title}</strong><small>${sections.get(section)} · ${description}</small></span>${icon('chevron')}`,
    'settingsTab', 'settings-search-result', `data-section="${section}" data-target="${target}"`
  )).join('');
}
function appAppearanceFields(){return `${settingsRow(tr("Theme"),'setting-theme',settingsOptions('setting-theme',[['dark',tr("Dark")],['light',tr("Light")],['system',tr("Follow Windows")]],displayPrefs.theme,'data-setting="theme"'))}<div class="setting-row"><div><span id="accent-label">${trHtml("Accent color",{})}</span></div><div id="accent-picker" class="accent-picker" role="group" aria-labelledby="accent-label">${[['sage',tr("Sage")],['blue',tr("Blue")],['violet',tr("Violet")],['amber',tr("Amber")]].map(([value,label])=>button(`<span class="accent-swatch ${value}" aria-hidden="true">${icon("check")}</span><span class="sr-only">${label}</span>`,'settingsAccent','accent-option',`data-accent="${value}" aria-pressed="${displayPrefs.accent===value}" title="${label}"`)).join('')}</div></div>${settingsRow(tr("Text size"),'setting-textScale',settingsOptions('setting-textScale',[[100,tr("Standard")],[115,tr("Large")],[130,tr("Larger")]],displayPrefs.textScale,'data-setting="textScale"'),tr("Adjusts reading text without enlarging the entire window."))}${settingsRow(tr("Spacing"),'setting-density',settingsOptions('setting-density',[['compact',tr("Compact")],['comfortable',tr("Comfortable")]],displayPrefs.density,'data-setting="density"'))}${displaySettings()}`;}
function studySettings(){const s=displayPrefs.study;return `<form id="study-defaults"><p class="settings-intro muted">${trHtml("Defaults apply to new quiz attempts. You can change them before starting; unfinished attempts keep their own choices.",{})}</p>${settingsRow(tr("Answer feedback"),'study-feedback',settingsOptions('study-feedback',[['review',tr("Review after finishing")],['instant',tr("Instant feedback")]],s.feedback,'name="feedback"'))}<div class="settings-checkboxes">${[...practice.displays.map(([key,label])=>[key,tr(label)]),['shuffleAnswers',tr("Shuffle answer choices")],['shuffleQuestions',tr("Shuffle questions")]].map(([key,label])=>`<label><input name="${key}" type="checkbox" ${s[key]?'checked':''}>${label}</label>`).join('')}</div>${submit(tr("Save study defaults"))}</form><section class="settings-subsection"><h3>${trHtml("Daily review",{})}</h3><form id="settings-review-form"><label for="settings-review-limit">${trHtml("Daily review limit",{})}</label><div class="button-row"><input id="settings-review-limit" name="limit" type="number" min="1" max="1000" step="1" required value="${data.dailyReview?.limit||dailyReview.defaults().limit}">${submit(tr("Save daily limit"))}</div><p class="muted">${trHtml("Maximum rated answers each day, including repeats. Today’s count and existing schedules are kept.",{})}</p></form>${button(tr("Choose review quizzes"),'reviewSettings','secondary')}</section>`;}
function historySettings(){return `${settingsRow(tr("Remember History filters"),'setting-rememberHistory',`<input id="setting-rememberHistory" type="checkbox" data-setting="rememberHistory" ${displayPrefs.rememberHistory?'checked':''}>`,tr("Keep your selected courses, dates and session filters between launches."))}${settingsRow(tr("Default History view"),'setting-historyTab',settingsOptions('setting-historyTab',Object.entries(window.QuiznetHistory.tabs).map(([id,label])=>[id,tr(label)]),displayPrefs.historyTab,'data-setting="historyTab"'))}${settingsRow(tr("Group sessions"),'setting-historyGroup',settingsOptions('setting-historyGroup',[['none',tr("Most recent first")],['course',tr("By course")],['collection',tr("By collection")]],displayPrefs.historyGroup,'data-setting="historyGroup"'))}${settingsAction(tr("Browse History"),tr("Scores, recorded study time and saved results."),tr("Open History"),'history')}${settingsAction(tr("Manage sessions"),tr("Select sessions by course, collection or date. Export summaries or preview removal."),tr("Manage history…"),'manageHistory','manage-history-button')}<p class="settings-note muted">${trHtml("Daily review, saved questions and mistake practice keep separate progress.",{})}</p>`;}
function storageSummary(){return !storageState?`<p class="muted" role="status">${trHtml("Loading study-file sizes…",{})}</p>`:storageState.error?`<p role="status">${esc(storageState.error)}</p>${button(tr("Try again"),'refreshStorage','secondary')}`:`<p class="storage-total"><strong>${formatBytes(storageState.total)}</strong> ${trHtml("in study and preference files",{})}</p><dl class="storage-breakdown">${storageState.entries.map(e=>`<div><dt>${esc(tr(e.name))}</dt><dd>${formatBytes(e.bytes)}</dd></div>`).join('')}</dl><p class="muted">${plural(storageState.courses,'course')} · ${plural(storageState.quizzes,'quiz')} · ${plural(storageState.questions,'question')} · ${plural(storageState.sessions,'completed session')}</p>`;}
function formatBytes(bytes){return bytes<1024?`${bytes} B`:bytes<1024*1024?`${(bytes/1024).toFixed(1)} KB`:`${(bytes/1024/1024).toFixed(1)} MB`;}
function dataSettings(){return `<div id="storage-summary" class="storage-summary" tabindex="-1">${storageSummary()}</div>${settingsAction(tr("Save a backup"),tr("Export your complete study library to a local file."),tr("Save backup"),'backup')}${settingsAction(tr("Restore a backup"),tr("Preview a saved library before replacing the current one."),tr("Restore"),'restore')}${settingsAction(tr("Recovery points"),tr("Browse saved copies, make one now, or preview a restore."),tr("Backup history"),'backupHistory')}${settingsRow(tr("Recovery copies to keep"),'recovery-count',settingsOptions('recovery-count',[3,7,14,30].map(n=>[n,String(n)]),displayPrefs.recoveryCount,'data-setting="recoveryCount"'))}${settingsRow(tr("Recovery storage budget"),'recovery-budget',settingsOptions('recovery-budget',[64,128,256,512].map(n=>[n,`${n} MB`]),displayPrefs.recoveryMiB,'data-setting="recoveryMiB"'))}<p class="settings-note muted">${trHtml("Limits apply when the next recovery point is created. The newest copy is kept even if it exceeds the budget. Exported backups are kept separately.",{})}</p>${settingsAction(tr("Library health"),tr("Check the database and recovery copy without changing them."),tr("Check library"),'checkLibrary','library-health-button')}${settingsAction(tr("Data folder"),tr("Open the folder containing your local study files."),tr("Open folder"),'openData')}<details class="storage-details"><summary>${trHtml("Storage location",{})}</summary><code>${esc(meta.dataPath)}</code></details>${button(tr("Refresh sizes"),'refreshStorage','text')}`;}
function helpSettings(){return `<p class="settings-intro muted">${trHtml("Guides, common questions and shortcuts are available offline.",{})}</p><label class="help-search-label" for="help-search">${trHtml("Search help",{})}</label><input id="help-search" type="search" placeholder="${trHtml("For example: imports or backups",{})}"><div id="help-topics">${helpTopicList('')}</div><section class="settings-subsection"><h3>${trHtml("Quiz-file reference",{})}</h3><p class="muted">${trHtml("Open the full guide for JSON examples, CSV columns, media and code.",{})}</p>${button(tr("Open help"),'help','secondary')}</section><section class="settings-subsection" id="help-support"><h3>${trHtml("Report a problem",{})}</h3><p class="muted">${trHtml("Use sample questions when reporting a bug. Include the app version from About.",{})}</p>${button(tr("Report an issue"),'openSupport','secondary','data-page="issues"')}</section>`;}
function helpTopicList(query){const words=query.toLowerCase().trim().split(/\s+/).filter(Boolean),topics=helpTopics().filter(t=>words.every(w=>t.join(' ').toLowerCase().includes(w)));return topics.length?topics.map(([title,body])=>`<details class="help-topic" ${query?'open':''}><summary>${title}</summary><p>${body}</p></details>`).join(''):`<p class="muted" role="status">${trHtml("No help topics match.",{})}</p>`;}
function aboutSettings(){return `<section class="about-overview" id="app-information"><div class="about-brand"><img src="../../assets/brand/mark.svg" alt=""><div><h3>Quiznet</h3><p class="muted">${trHtml("Your study library, on your computer.",{})}</p></div></div><dl class="about-facts"><div><dt>${trHtml("Version",{})}</dt><dd class="version-label">${trHtml("Quiznet {value0}",{value0:esc(meta.version)})}</dd></div><div><dt>${trHtml("Platform",{})}</dt><dd>Windows · x64</dd></div><div><dt>${trHtml("License",{})}</dt><dd>${trHtml("MIT · Free and open source",{})}</dd></div><div><dt>${trHtml("Maintainer",{})}</dt><dd>${trHtml("iSariiSA",{})}</dd></div></dl></section><section class="settings-subsection about-privacy"><h3>${trHtml("Privacy & local data",{})}</h3><p>${trHtml("Courses, questions, history and unfinished attempts are stored on this computer. Quiznet does not send your study material to AI services.",{})}</p><p class="muted">${trHtml("Optional update checks contact GitHub for public release information. Project links open your browser without attaching study files. Device preferences stay separate from library backups.",{})}</p></section><section class="settings-subsection" id="support-links"><h3>${trHtml("Project",{})}</h3><p class="muted">${trHtml("View the source, suggest improvements, or contribute.",{})}</p>${button(tr("GitHub repository"),'openSupport','secondary','data-page="repository"')}</section><section class="settings-subsection about-license"><h3>${trHtml("License & credits",{})}</h3><p class="muted">${trHtml("Copyright © 2026 iSariiSA. You can use, modify and share Quiznet under the MIT license.",{})}</p><details><summary>${trHtml("Read the MIT license",{})}</summary><pre>${esc(window.QuiznetAppInformation.license)}</pre></details><p class="muted">${trHtml("Built with Electron. Offline formatting uses Markdown-it, KaTeX and Highlight.js; their bundled licenses are included with the app.",{})}</p><p class="muted">${trHtml("Learning Loop uses ts-fsrs under the MIT license. Copyright © 2025 OpenSpacedRepetition.",{})}</p></section><section class="settings-subsection update-settings" id="update-settings">${updateSettings()}</section>`;}

function settingsPane(){if(settingsQuery.trim())return settingsSearchResults();return `<h2 class="settings-section-title" tabindex="-1">${settingsSections().find(([id])=>id===settingsSection)[1]}</h2>${({appearance:appearanceStudio,language:languageSettings,study:studySettings,learning:learningSettings,history:historySettings,data:dataSettings,help:helpSettings,about:aboutSettings})[settingsSection]()}`;}
const settingsIcons = {
  appearance: 'palette', language: 'globe', study: 'book', learning: 'leaf',
  history: 'history', data: 'shield', help: 'help', about: 'info'
};

function settingsView() {
  const search = trHtml("Search settings", {});
  const tabs = settingsSections().map(([id, label]) => button(
    icon(settingsIcons[id]) + label, 'settingsTab', 'settings-tab',
    `data-section="${id}" aria-label="${trHtml("{value1} settings",{value1:label})}" ${id === settingsSection && !settingsQuery.trim() ? 'aria-current="page"' : ''}`
  ));
  return `${draftBanner()}<section class="settings-workspace">
    <header class="settings-workspace-heading">
      <h1>${trHtml("Settings",{})}</h1>
      <label class="settings-finder">${icon('search')}
        <input id="settings-search" type="search" aria-label="${search}" placeholder="${search}" value="${esc(settingsQuery)}" aria-controls="settings-pane" aria-keyshortcuts="Control+f">
        <kbd aria-hidden="true" dir="ltr">Ctrl F</kbd>
      </label>
    </header>
    <div class="settings-layout">
      <nav class="settings-navigation" aria-label="${trHtml("Settings sections",{})}">${tabs.join('')}</nav>
      <div id="settings-pane" class="settings-panel">${settingsPane()}</div>
    </div>
  </section>`;
}

function refreshSettingsPane() {
  rememberAppearanceGroups();
  const searching = !!settingsQuery.trim();
  for (const tab of document.querySelectorAll('.settings-tab')) {
    if (!searching && tab.dataset.section === settingsSection) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  document.getElementById('settings-pane').innerHTML = settingsPane();
  if (!searching && settingsSection === 'data') loadStorage();
}

function openSettingsSection(section, target) {
  if (section === 'quizAppearance') {
    section = 'appearance';
    appearanceTab = 'quiz';
  }
  if (!settingsSections().some(([id]) => id === section)) return;
  settingsSection = section;
  settingsQuery = '';
  document.getElementById('settings-search').value = '';
  if (section === 'appearance' && target) {
    const key = target.startsWith('qa-') ? target.slice(3) : '';
    appearanceTab = !key ? 'app' : key.startsWith('review') ? 'review'
      : quizAppearanceModel.groups.editor.includes(key) ? 'editor' : 'quiz';
  }
  refreshSettingsPane();
  document.getElementById('main').scrollTop = 0;
  const destination = document.getElementById(target);
  if (destination) {
    if (destination.tabIndex < 0) destination.tabIndex = -1;
    destination.focus();
  } else document.querySelector('.settings-section-title')?.focus();
}

function handleSettingsKeys(event) {
  if (event.isComposing || event.altKey || event.shiftKey || event.metaKey) return false;
  const search = document.getElementById('settings-search');
  if (event.ctrlKey && event.code === 'KeyF') {
    search.focus();
    search.select();
  } else if (!event.ctrlKey && event.target === search && ['Enter', 'ArrowDown'].includes(event.key)) {
    const first = document.querySelector('.settings-search-result');
    if (!first) return false;
    if (event.key === 'Enter') first.click();
    else first.focus();
  } else if (event.key === 'Escape' && event.target.closest('.settings-search-result')) {
    search.focus();
  } else return false;
  event.preventDefault();
  return true;
}

function loadStorage(){api.storageInfo().then(value=>{storageState=value;const el=document.getElementById('storage-summary');if(el)el.innerHTML=storageSummary();}).catch(error=>{storageState={error:error.message};const el=document.getElementById('storage-summary');if(el)el.innerHTML=storageSummary();});}
function persistHistoryView(){if(displayPrefs.rememberHistory)saveDisplayPreferences({historyFilter:historyState.filter,historyTab:historyState.tab}).catch(error=>toast(tr("History preferences could not be saved. {message}",{message:tr(error.message)})));}
document.addEventListener('input', event => {
  const {id, value} = event.target;
  if (id === 'settings-search') {
    settingsQuery = value;
    refreshSettingsPane();
  }
  if (id === 'help-search') document.getElementById('help-topics').innerHTML = helpTopicList(value);
});
document.addEventListener('change',async e=>{
 const key=e.target.dataset.setting;if(!key||busy)return;const control=e.target;busy=true;control.disabled=true;
 try{let value=control.type==='checkbox'?control.checked:['textScale','recoveryCount','recoveryMiB'].includes(key)?Number(control.value):control.value;const patch={[key]:value};if(key==='rememberHistory'&&value)patch.historyFilter=historyState.filter;await saveDisplayPreferences(patch);if(key==='historyTab')historyState.tab=value;render();document.getElementById(control.id)?.focus();}catch(error){render();toast(error.message);}finally{busy=false;}
});
document.addEventListener('submit',async e=>{
 if(!['study-defaults','settings-review-form'].includes(e.target.id))return;e.preventDefault();if(busy)return;busy=true;const form=e.target,values=new FormData(form),controls=[...form.elements];controls.forEach(c=>c.disabled=true);
 try{if(form.id==='study-defaults'){const study={feedback:values.get('feedback'),...Object.fromEntries([...practice.displays,['shuffleAnswers'],['shuffleQuestions']].map(([key])=>[key,values.has(key)]))};await saveDisplayPreferences({study});toast(tr("Study defaults saved for new attempts."));}else{await change({type:'reviewSettings',limit:Number(values.get('limit')),quizIds:data.dailyReview?.quizIds||[]});toast(tr("Daily limit saved."));}render();}catch(error){toast(error.message);}finally{busy=false;controls.forEach(c=>{if(c.isConnected)c.disabled=false;});}
});


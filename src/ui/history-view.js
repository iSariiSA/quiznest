let historyState={filter:window.QuiznetHistory.defaults(),tab:'overview',page:0,quizPage:0,coursePage:0,mistakePage:0};
const historyPercent=value=>value===null?'—':`${value}%`;
const courseFocusInfo=c=>window.QuiznetCourseFocus.of(c);
function courseFocusBadge(c){const focus=courseFocusInfo(c);return `<span class="course-focus-badge focus-${focus.id}">${esc(tr(focus.label))}</span>`;}
function courseFocusBanner(c){return courseFocusInfo(c).id==='unset'?'':`<section class="course-focus-banner" aria-label="${trHtml("Course study focus",{})}"><span class="muted">${trHtml("Study focus",{})}</span>${courseFocusBadge(c)}</section>`;}
function editCourseFocus(courseId){
  const c=courseBy(courseId);if(!c)throw new Error(tr("Course not found."));const catalog=window.QuiznetCourseFocus;
  showModal(tr("Course study focus"),`<p class="modal-intro"><strong>${esc(c.title)}</strong></p><label>${trHtml("Importance to me",{})}<select name="studyFocus" aria-label="${trHtml("Importance to me",{})}">${catalog.choices.map(f=>`<option value="${f.id}" ${courseFocusInfo(c).id===f.id?'selected':''}>${esc(tr(f.label))}</option>`).join('')}</select></label><div class="course-focus-explanations">${catalog.choices.map(f=>`<p><strong>${esc(tr(f.label))}</strong><span>${esc(tr(f.description))}</span></p>`).join('')}</div><p class="muted">${trHtml("Use these labels to organize your courses and History dashboard. Daily review continues using the quizzes in its review settings.",{})}</p>`,modalButtons(tr("Save focus")),async values=>{
    await change({type:'courseStudyFocus',courseId,focus:values.get('studyFocus')});closeModal();render();toast(tr("Course study focus saved."));
  });
}
function historyFilterControls(report){
  const f=report.filter,select=(field,label,all,items,disabled=false)=>`<label>${label}<select data-history-filter="${field}" ${disabled?'disabled':''}><option value="">${all}</option>${items.map(o=>`<option value="${esc(o.id)}" ${f[field]===o.id?'selected':''}>${esc(o.title||tr(o.label))}</option>`).join('')}${f[field]&&!items.some(o=>o.id===f[field])?`<option value="${esc(f[field])}" selected>${trHtml("Selection unavailable",{})}</option>`:''}${field==='courseId'&&(report.unlinkedCount||f.unlinked)?`<option value="@unlinked" data-unlinked="true" ${f.unlinked?'selected':''}>${trHtml("Unlinked history",{})}</option>`:''}</select></label>`;
  const fixed=(field,label,options)=>`<label>${label}<select data-history-filter="${field}">${options.map(([value,text])=>`<option value="${value}" ${f[field]===value?'selected':''}>${text}</option>`).join('')}</select></label>`;
  return `<section class="history-filters" aria-label="${trHtml("Filter history",{})}"><div class="history-filter-grid">${select('courseId',tr("Course"),tr("All courses"),report.options.courses)}${select('unitId',tr("Unit"),tr("All units"),report.options.units,!f.courseId)}${select('quizId',tr("Quiz"),tr("All quizzes"),report.options.quizzes,!f.unitId)}${select('focus',tr("Course focus"),tr("All focus levels"),window.QuiznetCourseFocus.choices)}${fixed('period',tr("Period"),[['all',tr("All time")],['7',tr("Last 7 days")],['30',tr("Last 30 days")],['90',tr("Last 90 days")],['custom',tr("Choose dates")]])}${fixed('mode',tr("Session type"),[['all',tr("All sessions")],['full',tr("Full quizzes")],['missed',tr("Missed-question practice")],['focused',tr("Selected questions")],['mixed',tr("Mixed practice")],['exam',tr("Timed exam")]])}</div>${f.period==='custom'?`<div class="history-date-fields"><label>${trHtml("From",{})}<input type="date" data-history-filter="from" value="${esc(f.from)}"></label><label>${trHtml("Through",{})}<input type="date" data-history-filter="to" value="${esc(f.to)}"></label></div>`:''}<div class="history-filter-footer"><p role="status">${trHtml("{value7} of {value8} saved",{value7:plural(report.entries.length,'matching session'),value8:report.total})}</p>${button(tr("Clear filters"),'historyClear','text')}</div></section>`;
}
function historyMetric(label,value,detail){return `<article class="history-metric"><h2>${label}</h2><strong>${value}</strong><p>${detail}</p></article>`;}
function historyModeCounts(stats){
  const {sessions,missed,focused,mixed=0,exam=0}=stats;
  const full=sessions-missed-focused-mixed-exam;
  return esc(Object.entries({full,missed,focused,mixed,exam}).filter(([,count])=>count)
    .map(([type,count])=>`${tr(practice.scopeLabels[type])} · ${i18n.number(count)}`).join(' / '));
}
function historyStats(report){const s=report.stats;return `<div class="history-metrics">${historyMetric(tr("Sessions finished"),s.sessions,s.mixed||s.exam?historyModeCounts(s):s.focused?tr("{full} full · {missed} missed-question · {selected} selected-question",{full:s.sessions-s.missed-s.focused,missed:s.missed,selected:s.focused}):tr("{value0} full quizzes · {value1} missed-question sessions",{value0:s.sessions-s.missed,value1:s.missed}))}${historyMetric(tr("Answer accuracy"),historyPercent(s.accuracy),tr("{value0} / {value1} answers correct, including repeats",{value0:s.correct,value1:s.answers}))}${historyMetric(tr("Recorded active time"),s.fullTime||s.partialTime?timing.duration(s.activeMs):'—',tr("{value0} fully timed · {value1} partially timed · {value2} untracked",{value0:s.fullTime,value1:s.partialTime,value2:s.untracked}))}${historyMetric(tr("Study days"),s.days,tr("Local calendar days with a completed quiz session"))}</div>`;}
function historyPagination(page,total,size,action,label){const pages=Math.max(1,Math.ceil(total/size));if(pages<2)return '';return `<div class="button-row history-pagination">${button(tr("Previous {value0}",{value0:label}),action,'secondary',`data-page="${page-1}" ${page===0?'disabled':''}`)}<span>${trHtml("Page {value1} / {value2}",{value1:page+1,value2:pages})}</span>${button(tr("Next {value0}",{value0:label}),action,'secondary',`data-page="${page+1}" ${page===pages-1?'disabled':''}`)}</div>`;}
function historySessionRows(entries){
 const row=e=>{const a=e.attempt,c=e.place?.course,path=e.place?.unit?[c.title,e.place.unit.title].join(' / '):c?.title||tr(a.mixed?.combined?"Multiple courses":"Unlinked history");return `<button class="history-row" ${act('result',`data-id="${esc(a.id)}"`)}><div><strong>${esc(a.title)}</strong><span>${esc(path)} · ${esc(tr(window.QuiznetCourseFocus.choices.find(f=>f.id===e.focus).label))}</span><span>${trHtml("{value4} · {value5} / {value6} correct · {value7}{value8} · {value9}",{value4:esc(date(a.completedAt)),value5:a.score,value6:a.total,value7:tr(practice.scopeLabels[practice.attemptScope(a)]),value8:a.practice?.feedback==='instant'?tr(" · Instant feedback"):'',value9:a.timingMode==='active'?timing.duration(a.elapsedSeconds*1000):a.timingMode==='active-partial'?tr('{duration} recorded (partial)',{duration:timing.duration(a.elapsedSeconds*1000)}):tr("Active time not tracked")})}</span></div><span class="history-score">${historyPercent(window.QuiznetHistory.percent(a))}</span>${icon('chevron')}</button>`;};
 if(!displayPrefs.historyGroup||displayPrefs.historyGroup==='none')return entries.map(row).join('');
 const groups=new Map();for(const e of entries){const c=e.place?.course,g=data.collections?.find(g=>g.id===c?.collectionId),key=JSON.stringify(displayPrefs.historyGroup==='course'?['course',c?.id]:['collection',g?.id,c?Boolean(g):null]);if(!groups.has(key))groups.set(key,{title:displayPrefs.historyGroup==='course'?c?.title||tr(e.attempt.mixed?.combined?"Multiple courses":"Unlinked history"):g?.title||(c?tr("Unsorted courses"):tr(e.attempt.mixed?.combined?"Multiple courses":"Unlinked history")),entries:[]});groups.get(key).entries.push(e);}
 return [...groups.values()].map(g=>`<h3 class="history-session-group">${esc(g.title)}</h3>${g.entries.map(row).join('')}`).join('');
}
function historySessions(entries,overview=false){
  const size=overview?10:30,page=overview?0:Math.min(historyState.page,Math.max(0,Math.ceil(entries.length/size)-1));
  return `<section class="history-panel history-sessions"><div class="history-panel-heading"><h2>${overview?tr("Recent sessions"):tr("Completed sessions")}</h2>${overview&&entries.length>10?button(tr("All sessions"),'historyTab','text','data-tab="sessions"'):''}</div><p class="muted">${trHtml("Open a session for its saved answers, question timings, comparisons, and study-report export.",{})}</p><div class="history-list">${historySessionRows(entries.slice(page*size,(page+1)*size))}</div>${!overview?historyPagination(page,entries.length,size,'historyPage','sessions'):''}</section>`;
}
function historyCharts(report){
  return `<div class="history-dashboard-grid"><section class="history-panel"><h2>${trHtml("Recent scores",{})}</h2><p class="muted">${trHtml("Up to 12 sessions matching these filters. Different quizzes and practice modes can vary.",{})}</p><div class="history-score-chart" aria-label="${trHtml("Recent session scores",{})}">${report.trend.length?report.trend.map((e,i)=>{const a=e.attempt,p=window.QuiznetHistory.percent(a),label=`${a.title}, ${date(a.completedAt)}, ${p}%${practice.attemptScope(a)==='full'?'':', '+tr(practice.scopeLabels[practice.attemptScope(a)])}`;return `<button ${act('result',`data-id="${esc(a.id)}"`)} class="history-chart-column" title="${esc(label)}" aria-label="${esc(label)}"><span class="history-chart-value">${p}%</span><span class="history-chart-track"><span style="height:${Math.max(2,p)}%"></span></span><small>${i+1}</small></button>`;}).join(''):`<p class="muted">${trHtml("Finish a quiz to start your score history.",{})}</p>`}</div></section><section class="history-panel"><h2>${trHtml("Effort by course focus",{})}</h2><p class="muted">${trHtml("Your current course labels, applied to the sessions in this view.",{})}</p><div class="history-focus-list">${report.focus.map(f=>`<button ${act('historyFocus',`data-focus="${f.id}"`)} class="history-focus-row"><span class="course-focus-badge focus-${f.id}">${esc(tr(f.label))}</span><span>${plural(f.stats.sessions,'session')}<small>${f.stats.fullTime||f.stats.partialTime?tr("{value0} active time recorded",{value0:timing.duration(f.stats.activeMs)}):tr("No active time recorded")}</small></span>${icon('chevron')}</button>`).join('')}</div></section></div>`;
}
function historyCourses(report){
  const page=Math.min(historyState.coursePage,Math.max(0,Math.ceil(report.courses.length/10)-1));
  return `<section class="history-panel"><h2>${trHtml("Course progress",{})}</h2><p class="muted">${trHtml("Full quiz coverage within these filters. Course focus can be changed whenever your interests change.",{})}</p><div class="history-course-list">${report.courses.slice(page*10,page*10+10).map(c=>`<article class="history-course-row"><div><h3 class="history-course-identity">${libraryIdentity(courseBy(c.courseId))}</h3>${courseFocusBadge({studyFocus:c.focus})}<p class="muted">${trHtml("{value2} / {value3} full quizzes practised · {value4} · {value5} answer accuracy",{value2:c.practised,value3:c.available,value4:plural(c.stats.sessions,'session'),value5:historyPercent(c.stats.accuracy)})}</p></div><div class="button-row">${button(tr("View history"),'historyCourse','secondary',`data-course="${esc(c.courseId)}"`)}${button(tr("Study focus…"),'courseStudyFocus','text',`data-course="${esc(c.courseId)}"`)}</div></article>`).join('')||`<p class="muted">${trHtml("No courses match these filters.",{})}</p>`}</div>${historyPagination(page,report.courses.length,10,'historyCoursePage','courses')}</section>`;
}
function historyQuizzes(report){
  const page=Math.min(historyState.quizPage,Math.max(0,Math.ceil(report.quizzes.length/20)-1));
  return `<section class="history-panel"><h2>${trHtml("Quiz details",{})}</h2><p class="muted">${trHtml("Latest and best scores use full-quiz sessions within these filters. Missed-question sessions remain available in the session list.",{})}</p><div class="history-quiz-list">${report.quizzes.slice(page*20,page*20+20).map(q=>`<article class="history-quiz-row"><div><h3>${esc(q.title)}</h3><p class="muted">${esc(q.courseTitle)} / ${esc(q.unitTitle)}</p><p>${trHtml("{value3} · Latest full {value4} · Best full {value5}",{value3:plural(q.stats.sessions,'session'),value4:historyPercent(window.QuiznetHistory.percent(q.latestFull)),value5:historyPercent(q.bestFull)})}</p><p class="muted">${q.latest?tr("Last studied {value0}",{value0:esc(date(q.latest.completedAt))}):tr("No completed session in this selection")}</p></div><div class="button-row">${q.latest?button(tr("View latest result"),'result','secondary',`data-id="${esc(q.latest.id)}"`):''}${button(tr("Practice"),'start','text',`data-id="${esc(q.quizId)}" aria-label="${trHtml("Practice {value1}",{value1:esc(q.title)})}"`)}</div></article>`).join('')||`<p class="muted">${trHtml("No current quizzes match these filters.",{})}</p>`}</div>${historyPagination(page,report.quizzes.length,20,'historyQuizPage','quizzes')}</section>`;
}
function historyView(){
  const report=window.QuiznetHistory.analyze(data,historyState.filter);
  const tabs=Object.entries(window.QuiznetHistory.tabs).map(([id,label])=>button(tr(label),'historyTab',`secondary ${historyState.tab===id?'active':''}`,`data-tab="${id}" aria-pressed="${historyState.tab===id}"`)).join('');
  const header=`${historyFilterControls(report)}<nav class="history-tabs" aria-label="${trHtml("History views",{})}">${tabs}</nav>`;
  if(historyState.tab==='mistakes'){
    return `<section class="history-workspace">${header}<section class="history-panel"><h2>${trHtml("Repeated mistakes",{})}</h2><p class="muted">${trHtml("Questions you missed in at least two completed sessions that match these filters.",{})}</p><div id="repeated-mistakes"></div></section></section>`;
  }
  return `<section class="history-workspace">${header}${historyStats(report)}<p class="history-scope-note muted">${trHtml("Completed quiz sessions only. Daily review and saved/mistake practice have separate progress. Older or partial timing is labelled explicitly.",{})}</p>${!report.entries.length?`<div class="history-empty"><h2>${data.attempts.length?tr("No sessions match these filters"):tr("No completed quizzes yet")}</h2><p class="muted">${data.attempts.length?tr("Change the filters to explore another part of your history."):tr("Finish a quiz to see scores, study time, and progress here.")}</p></div>`:''}${historyState.tab==='overview'?`${historyCharts(report)}${historyCourses(report)}${report.entries.length?historySessions(report.entries,true):''}`:historyState.tab==='sessions'?(report.entries.length?historySessions(report.entries):''):historyQuizzes(report)}</section>`;
}

async function loadRepeatedMistakes(){
  const root=$('#repeated-mistakes');
  root.setAttribute('aria-busy','true');
  root.innerHTML=`<p class="muted" role="status">${trHtml("Loading repeated mistakes…",{})}</p>`;
  try{
    const result=await api.historyMistakes(historyState.filter,historyState.mistakePage);
    if(!root.isConnected)return;
    historyState.mistakePage=result.page;
    if(!result.total){
      root.innerHTML=`<p class="muted" role="status">${trHtml("No repeated mistakes match these filters.",{})}</p>`;
      return;
    }
    const rows=result.rows.map(row=>{
      const prompt=content.plain(row.prompt,row.format).trim();
      const title=prompt.length>180?prompt.slice(0,179)+'…':prompt||tr("Question {value0}",{value0:row.questionIndex+1});
      const rate=new Intl.NumberFormat(i18n.info().locale,{style:'percent'}).format(row.rate/100);
      return `<button class="history-row" ${act('historyMistakeResult',`data-id="${esc(row.attemptId)}" data-index="${row.questionIndex}"`)}><div><strong dir="auto">${esc(title)}</strong><span dir="auto">${esc(row.quizTitle)}</span><span>${trHtml("{misses} of {responses} answers incorrect",{misses:i18n.number(row.mistakes),responses:i18n.number(row.responses)})}</span></div><span class="history-score">${esc(rate)}</span>${icon('chevron')}</button>`;
    }).join('');
    root.innerHTML=`<div class="history-list">${rows}</div>${historyPagination(result.page,result.total,result.pageSize,'historyMistakePage','questions')}`;
  }catch(error){
    if(root.isConnected)root.innerHTML=`<p role="status">${esc(tr(error.message))}</p>${button(tr("Try again"),'historyMistakeRetry','secondary')}`;
  }finally{
    root.removeAttribute('aria-busy');
  }
}
function setHistoryFilter(field,value,unlinked=false){
  const next=field==='clear'?window.QuiznetHistory.defaults():{...historyState.filter};
  if(field==='courseId'){next.courseId=unlinked?'':value;next.unlinked=unlinked;next.unitId='';next.quizId='';}
  else if(field==='unitId'){next.unitId=value;next.quizId='';}
  else if(field!=='clear')next[field]=value;
  window.QuiznetHistory.filters(next);historyState.filter=next;historyState.page=historyState.quizPage=historyState.coursePage=historyState.mistakePage=0;render();persistHistoryView();document.querySelector(`[data-history-filter="${field==='clear'?'courseId':field}"]`)?.focus();
}
document.addEventListener('change',e=>{
  if(!e.target.dataset.historyFilter||busy)return;
  try{setHistoryFilter(e.target.dataset.historyFilter,e.target.value,Boolean(e.target.selectedOptions?.[0]?.dataset.unlinked));}catch(error){render();toast(error.message);}
});


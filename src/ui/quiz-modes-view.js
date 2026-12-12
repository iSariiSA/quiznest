const quizModes=window.QuiznetQuizModes;
const startModeInfo={
  mixed:['grid','Mixed practice','Build a session across units. Prioritizes recent mistakes and unseen questions.'],
  confidence:['shield','Answer confidence','Mark how sure you are before seeing the answer.'],
  exam:['clock','Timed exam','Set a countdown that keeps running when you leave. Saved answers are submitted when time runs out.']
};
const confidenceIcons={sure:'shield',unsure:'help',guess:'spark'};

function modeTool(key,active,action,attributes=''){
  const [mark,label,description]=startModeInfo[key];
  const tip=action+'-'+key+'-tip';
  return `<span class="mode-tool">${button(`${icon(mark)}<span class="mode-label">${esc(tr(label))}</span>`,action,'secondary icon-button mode-button',
    `data-mode="${key}" aria-label="${esc(tr(label))}" aria-describedby="${tip}" ${active===null?'':`aria-pressed="${active}"`} ${attributes}`)}
    <span class="mode-tooltip" role="tooltip" id="${tip}">${esc(tr(description))}</span></span>`;
}

function setupStartModes(d,course,unitId,quiz){
  const sections=!d.attemptId&&quiz?.sections?.map(({title,count,durationSeconds})=>({title,count,minutes:(durationSeconds ?? quizModes.titleDuration(title) ?? Math.min(count,240)*60)/60}));
  d.examination={enabled:Boolean(sections?.length),minutes:30,count:null,sections,transition:'auto'};
  const units=course?.units.filter(unit=>unit.quizzes.some(quiz=>quiz.questions.length))||[];
  if(units.length)d.mix={enabled:!d.quizId&&!d.attemptId,courseId:course.id,units,
    unitIds:unitId&&units.some(unit=>unit.id===unitId)?[unitId]:units.map(unit=>unit.id),count:15};
}

function startModeTotals(d){
  const ordinary=d.groups?practice.selectedIndices(d.groups,d.scopes).length:d.count;
  let plan=null,available=ordinary;
  if(d.mix?.enabled){
    if(d.mix.unitIds.length&&Number.isInteger(d.mix.count)&&d.mix.count>=1&&d.mix.count<=quizModes.mixLimit){
      plan=quizModes.mixPlan(data,d.mix.courseId,d.mix.unitIds,d.mix.count);
    }
    available=plan?.selected.length??0;
  }
  if(d.options.learningLoop&&!d.examination.enabled){
    const ids=d.mix?.enabled?flatten().filter(item=>item.course.id===d.mix.courseId&&d.mix.unitIds.includes(item.unit.id)).map(item=>item.quiz.id):[d.quizId];
    const selected=window.QuiznetLearningLoop.batch(data,Date.now(),undefined,ids);
    const count=d.mix?.enabled?Math.min(d.mix.count,selected.length):selected.length;
    return {plan,available:selected.length,count};
  }
  const count=d.examination.enabled&&d.examination.count!==null&&!d.mix?.enabled?
    Math.max(0,Math.min(d.examination.count,available)):available;
  return {plan,available,count};
}

function mixBreakdown(plan){
  if(!plan?.selected.length)return tr("No questions in the selected units.");
  return Object.entries(quizModes.mixLabels).filter(([key])=>plan.counts[key])
    .map(([key,label])=>`${i18n.number(plan.counts[key])} ${tr(label)}`).join(' · ');
}

function configuredSections(d){
  return !d.mix?.enabled && d.examination.enabled ? d.examination.sections : null;
}

function sectionDurationLabel(minutes) {
  const seconds = Math.round(minutes * 60);
  return seconds % 60 ? timing.duration(seconds * 1000) : tr("{minutes} min",{minutes:i18n.number(minutes)});
}
function startSummaryDetails(d){
  const exam=d.examination,sections=configuredSections(d);
  const minutes=sections?sections.reduce((sum,section)=>sum+section.minutes,0):exam.minutes;
  const feedback=tr(exam.enabled||d.options.feedback==='review'?'Review after finishing':'Instant feedback');
  const duration=exam.enabled?(Number.isFinite(minutes)?sectionDurationLabel(minutes):'—'):tr("Untimed");
  return [duration,feedback].join(' · ');
}

function sectionSetup(d){
  const exam=d.examination;
  return `<fieldset class="exam-sections"><legend>${trHtml("Exam sections",{})}</legend>
    ${exam.sections.map((section,index)=>`<div class="exam-section-row"><span><strong dir="auto">${esc(section.title)}</strong>
      <small>${esc(plural(section.count,'question'))}</small></span><span><label>${trHtml("Minutes",{})}
      <input type="number" name="sectionMinutes" data-section="${index}" aria-label="${esc(section.title)} · ${trHtml("Minutes",{})}" min="0" max="240" value="${Math.floor(Math.round(section.minutes*60)/60)}" required></label><label>${trHtml("Seconds",{})}<input type="number" name="sectionSeconds" data-section="${index}" aria-label="${esc(section.title)} · ${trHtml("Seconds",{})}" min="0" max="59" value="${Math.round(section.minutes*60)%60}" required></label></span></div>`).join('')}
    <label>${trHtml("When a section ends",{})}<select name="sectionTransition"><option value="auto" ${exam.transition==='auto'?'selected':''}>${trHtml("Start the next section automatically",{})}</option><option value="manual" ${exam.transition==='manual'?'selected':''}>${trHtml("Wait for me to start the next section",{})}</option></select></label>
    <p class="mode-breakdown">${trHtml("Finished sections are locked.",{})}</p></fieldset>`;
}

function startModeControls(d,totals){
  const {mix,examination}=d;
  const tools=[
    modeTool('mixed',Boolean(mix?.enabled),'toggleQuizMode',`aria-controls="start-mixed-options" ${mix?'':'disabled'}`),
    modeTool('confidence',Boolean(d.options.trackConfidence),'toggleQuizMode',d.options.learningLoop?'disabled':''),
    modeTool('exam',examination.enabled,'toggleQuizMode','aria-controls="start-exam-options"')
  ].join('');
  const mixedPanel=mix?`<div class="start-mode-panel" id="start-mixed-options" ${mix.enabled?'':'hidden'}>
    <div class="mode-input-row"><details class="mix-units"><summary id="mix-unit-count">${esc(plural(mix.unitIds.length,'unit'))}</summary>
      <div class="mix-unit-list" role="group" aria-label="${trHtml("Units",{})}">${mix.units.map(unit=>`<label>
        <input type="checkbox" name="mixUnit" value="${esc(unit.id)}" ${mix.unitIds.includes(unit.id)?'checked':''} ${mix.enabled?'':'disabled'}>${esc(unit.title)}</label>`).join('')}</div></details>
      <label>${trHtml("Questions",{})}<input type="number" name="mixCount" min="1" max="${quizModes.mixLimit}" value="${mix.count}" ${mix.enabled?'required':'disabled'}></label></div>
    <p class="mode-breakdown" id="mix-breakdown" role="status">${esc(mixBreakdown(totals.plan))}</p>
  </div>`:'<div id="start-mixed-options" hidden></div>';
  const examPanel=`<div class="start-mode-panel" id="start-exam-options" ${examination.enabled?'':'hidden'}>${configuredSections(d)?sectionSetup(d):`<div class="mode-input-row">
    <label>${trHtml("Minutes",{})}<input type="number" name="examMinutes" min="1" max="240" value="${examination.minutes}" ${examination.enabled?'required':'disabled'}></label>
    ${mix?.enabled?'':`<label>${trHtml("Questions",{})}<input type="number" name="examCount" min="1" max="${Math.max(1,totals.available)}" value="${totals.count||1}" ${examination.enabled?'required':'disabled'}></label>`}
  </div>`}</div>`;
  return `<div class="start-modes"><div class="start-mode-tools" role="group" aria-label="${trHtml("Quiz modes",{})}">${tools}</div>
    <div class="start-mode-panels${mix?.enabled&&examination.enabled?' combined':''}">${mixedPanel}${examPanel}</div></div>`;
}

function updateStartModeTotals(){
  const d=startDraft,totals=startModeTotals(d);
  $('#start-question-count').textContent=plural(totals.count,'question');
  $('#start-summary-details').textContent=startSummaryDetails(d);
  const form=$('#modal-form');
  const count=form.elements.examCount;
  if(count){
    count.max=String(Math.max(1,totals.available));
    if(d.examination.enabled&&count.valueAsNumber>0)count.value=String(totals.count||1);
  }
  if(d.mix){
    $('#mix-unit-count').textContent=plural(d.mix.unitIds.length,'unit');
    $('#mix-breakdown').textContent=mixBreakdown(totals.plan);
  }
  form.querySelector('button[type=submit]').disabled=!totals.count;
}

function readModeControl(el){
  const d=startDraft;
  if(!modal?.startOptions||!d)return false;
  if(['examMinutes','sectionMinutes','sectionSeconds'].includes(el.name)){
    if(el.name==='examMinutes')d.examination.minutes=el.valueAsNumber;
    else {
      const row = el.closest('.exam-section-row');
      const minutes = row.querySelector('[name=sectionMinutes]').valueAsNumber;
      const seconds = row.querySelector('[name=sectionSeconds]').valueAsNumber;
      const total = minutes * 60 + seconds;
      el.setCustomValidity(total > 14400 || total < 1 ? tr('Section duration must be 1 to 14400 whole seconds.') : '');
      const other = row.querySelector(el.name === 'sectionMinutes' ? '[name=sectionSeconds]' : '[name=sectionMinutes]');
      other.setCustomValidity('');
      d.examination.sections[Number(el.dataset.section)].minutes = total / 60;
    }
    $('#start-summary-details').textContent=startSummaryDetails(d);
    return true;
  }
  if(el.name==='mixUnit')d.mix.unitIds=[...$('#modal-form').querySelectorAll('[name=mixUnit]:checked')].map(input=>input.value);
  else if(el.name==='mixCount')d.mix.count=el.valueAsNumber;
  else if(el.name==='sectionTransition')d.examination.transition=el.value;
  else if(el.name==='examCount')d.examination.count=Number.isInteger(el.valueAsNumber)?el.valueAsNumber:null;
  else return false;
  updateStartModeTotals();
  return true;
}

function toggleQuizMode(control){
  const key=control.dataset.mode,d=startDraft;
  readStart();
  if(key==='mixed')d.mix.enabled=!d.mix.enabled;
  else if(key==='exam')d.examination.enabled=!d.examination.enabled;
  else{
    d.options.trackConfidence=!d.options.trackConfidence;
    d.profileId='custom';
  }
  const scroll=$('.modal-body').scrollTop;
  renderStart();
  setTimeout(()=>{
    $('[data-action="toggleQuizMode"][data-mode="'+key+'"]')?.focus({preventScroll:true});
    if(modal?.startOptions)$('.modal-body').scrollTop=scroll;
  },0);
}

function startFeedbackNote(d){
  if(d.examination.enabled)return tr("The countdown continues when you leave the quiz.");
  const message=d.options.feedback==='instant'?
    (d.options.trackConfidence?tr("Choose confidence before you check an answer."):tr("Answers lock on feedback. For multiple answers, use Next.")):
    tr("Answers stay editable until you finish.");
  return tr("{value0} Timers record even when hidden.",{value0:message});
}

function confidenceControl(session,question){
  if(!session.practice?.trackConfidence)return '';
  const selected=session.confidence?.[session.position],checked=session.checkedQuestionIds?.includes(question.id);
  return `<div class="confidence-control" role="group" aria-label="${trHtml("Answer confidence",{})}">
    ${Object.entries(quizModes.confidence).map(([key,label])=>button(icon(confidenceIcons[key]),'rateConfidence','secondary icon-button confidence-button',
      `data-value="${key}" aria-label="${esc(tr(label))}" title="${esc(tr(label))}" aria-pressed="${selected===key}" ${checked?'disabled':''}`)).join('')}
  </div>`;
}

function updateConfidenceControls(root,session,checked){
  for(const control of root.querySelectorAll('.confidence-button')){
    control.setAttribute('aria-pressed',String(session.confidence?.[session.position]===control.dataset.value));
    control.disabled=checked;
  }
}

function examClockMarkup(){
  return `<span class="quiz-timer exam-timer" id="exam-timer" role="timer" aria-label="${trHtml("Exam time remaining",{})}" title="${trHtml("The countdown continues when you leave the quiz.",{})}">${icon('clock')}<span></span></span>`;
}

function updateExamClock(session,now){
  const clock=$('#exam-timer');
  if(!clock||!session?.exam)return;
  const remaining=Math.max(0,session.exam.deadlineAt-now);
  const value=timing.duration(Math.ceil(remaining/1000)*1000);
  if(clock.lastElementChild.textContent!==value)clock.lastElementChild.textContent=value;
  clock.classList.toggle('exam-urgent',remaining<=60000);
}

function examResultSummary(attempt,groups){
  if(!attempt.exam)return '';
  const format=attempt.exam.expired?'Time expired · {count} unanswered':'Submitted · {count} unanswered';
  return `<p class="exam-result-detail">${icon('clock')} ${esc(tr(format,{count:i18n.number(groups.unanswered.length)}))}</p>`;
}

function confirmExamSubmission(){
  const session=data.activeSession;
  const left=quizQuestions(sessionQuiz(),session).filter(q=>!questionModel.validAnswer(q,session.answers[q.id])).length;
  const message=left?tr("{count} unanswered. Submit the saved answers?",{count:i18n.number(left)}):tr("Submit your exam now?");
  showModal(tr("Submit exam"),`<p>${esc(message)}</p>`,modalButtons(tr("Submit exam")),completeQuiz);
}

function confirmSectionEnd(){
  const session=data.activeSession,sectionIndex=session.exam.sectionIndex;
  const {start,end}=quizRange(session);
  const questions=quizQuestions(sessionQuiz(),session).slice(start,end);
  const left=questions.filter(q=>!questionModel.validAnswer(q,session.answers[q.id])).length;
  const pending=left?tr("{count} unanswered in this section.",{count:i18n.number(left)}):'';
  showModal(tr("End section"),`<p>${trHtml("End this section and lock its answers?",{})} ${esc(pending)}</p>`,modalButtons(tr("End section")),async()=>{
    await changeQuiz({type:'nextSection',sectionIndex});
    closeModal();
    const focus=$('[data-action="beginSection"], .question-prompt');
    focus?.focus({preventScroll:true});
  });
}

function reviewConfidence(attempt,index){
  const value=attempt.confidence?.[index];
  return value?`<span class="review-signal confidence-result">${icon(confidenceIcons[value])} ${esc(tr(quizModes.confidence[value]))}</span>`:'';
}

let pendingExamResult=null;
function initializeExamResults(){
  api.onExamFinished((id,details)=>{pendingExamResult={id,background:details?.background===true};refreshExamResult();});
}

async function refreshExamResult(){
  if(!pendingExamResult||!data||busy)return;
  const event=pendingExamResult,{id,background}=event;
  busy=true;
  try{
    if(background)await flushResponses();
    else await responseOperation.catch(()=>{});
    const refreshed=await api.get();
    if(pendingResponse?.context==='quiz'){
      const active=refreshed.library.activeSession,range=active&&quizRange(active);
      const position=active?.questionIds.indexOf(pendingResponse.questionId);
      if(!active||active.exam?.waiting||position<range.start||position>=range.end){
        pendingResponse=null;
        clearTimeout(responseTimer);
      }
    }
    data=refreshed.library;
    if(background){
      if(view.page!=='quiz'&&!modal)render();
    }else if(!id){
      if(view.page==='quiz'){
        closeModal();
        render();
        const focus=$('[data-action="beginSection"], .question-prompt');
        if(focus){if(!focus.matches('button'))focus.tabIndex=-1;focus.focus({preventScroll:true});}
      }else if(!modal)render();
    }else if(view.page==='quiz'||view.page==='home'&&!modal)showQuizResult(id);
    else{
      if(!modal)render();
      toast("Time is up. Your exam was saved.");
    }
    if(modal?.savedAttempts)savedAttempts();
    if(pendingExamResult===event)pendingExamResult=null;
  }catch(error){toast(error.message);}
  finally{busy=false;}
}

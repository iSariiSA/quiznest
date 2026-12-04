function retryPicker(groups,selection){
  const choices=Object.entries(practice.scopes).filter(([key])=>!['guessed','overconfident','unanswered'].includes(key)||groups[key].length).map(([key,label])=>{
    const count=groups[key].length;
    return `<label class="retry-option"><input type="checkbox" name="retryScope" value="${key}" ${selection.includes(key)?'checked':''} ${count?'':'disabled'}><span>${esc(tr(label))}</span><span class="retry-count">${i18n.number(count)}</span></label>`;
  }).join('');
  return `<fieldset class="start-option-group retry-picker"><legend>${trHtml("Questions to retry",{})}</legend><div class="retry-grid">${choices}</div><p class="muted retry-help">${trHtml("Combine groups to practice each matching question once.",{})}</p></fieldset>`;
}

function updateRetrySelection(changed){
  const controls=[...$('#modal-form').querySelectorAll('[name="retryScope"]')];
  if(changed.checked){
    for(const control of controls){
      if(control!==changed&&(changed.value==='all'||control.value==='all'))control.checked=false;
    }
  }
  startDraft.scopes=controls.filter(control=>control.checked).map(control=>control.value);
  updateStartModeTotals();
}

function quizNoteLabel(session){
  return session.questionNotes?.[session.position]?tr("Edit note"):tr("Add note");
}

function quizNoteControl(session){
  if(session.practice?.allowNotes!==true)return '';
  return button(icon('edit')+`<span>${esc(quizNoteLabel(session))}</span>`,'quizNote',
    `text question-note ${session.questionNotes?.[session.position]?'has-note':''}`);
}

function openQuizNote(){
  const session=data.activeSession;
  if(view.page!=='quiz'||session?.practice?.allowNotes!==true)return;
  const questionId=session.questionIds[session.position];
  const question=sessionQuiz()?.questions.find(item=>item.id===questionId);
  if(!question)return;
  const context=content.plain(question.prompt,question.format).replace(/\s+/g,' ').trim();
  const text=session.questionNotes?.[session.position]||'';
  const footer=`${text?button(tr("Remove note"),'removeQuizNote','text'):''}${modalButtons(tr("Save note"))}`;
  showModal(tr("Question note"),`<div class="note-context"><span class="muted">${trHtml("Question {value0} of {value1}",{value0:session.position+1,value1:session.questionIds.length})}</span><strong dir="auto">${esc(context)}</strong></div><p class="modal-intro muted">${trHtml("This note appears with the question in your results and study report.",{})}</p><label>${trHtml("Your note",{})}<textarea name="note" class="question-note-input" rows="6" dir="auto" maxlength="${practice.noteLimit}" placeholder="${trHtml("What would you like to remember?",{})}">${esc(text)}</textarea></label>`,footer,
    values=>saveQuizNote(values.get('note')));
  modal.noteQuestionId=questionId;
}

async function saveQuizNote(text){
  const questionId=modal?.noteQuestionId;
  if(!questionId)return;
  await changeQuiz({type:'note',questionId,text});
  const control=$('#content [data-action="quizNote"]');
  control.querySelector('span').textContent=quizNoteLabel(data.activeSession);
  control.classList.toggle('has-note',Boolean(data.activeSession.questionNotes?.[data.activeSession.position]));
  closeModal();
  toast(text.trim()?tr("Question note saved."):tr("Question note removed."));
}

function reviewFilters(groups,active){
  const buttons=[
    ['all',tr("All questions")],['incorrect',tr("Incorrect ({value0})",{value0:groups.incorrect.length})],
    ['starred',tr("Starred ({count})",{count:groups.starred.length})],['flagged',tr("Flagged ({count})",{count:groups.flagged.length})],
    ['longest',tr("Most time spent ({count})",{count:groups.longest.length})],['noted',tr("With notes ({count})",{count:groups.noted.length})],
    ['guessed',tr("Correct by guessing ({count})",{count:groups.guessed.length})],
    ['overconfident',tr("Incorrect with confidence ({count})",{count:groups.overconfident.length})],
    ['unanswered',tr("Unanswered ({count})",{count:groups.unanswered.length})]
  ];
  return `<div class="review-filters" role="group" aria-label="${trHtml("Review filter",{})}">${buttons
    .filter(([key])=>key==='incorrect'||key===active||groups[key].length)
    .map(([key,label])=>button(esc(label),'filterReview',`secondary${active===key?' selected':''}`,`data-filter="${key}" aria-pressed="${active===key}"`)).join('')}</div>`;
}

function reviewSignals(index,marks,extra=''){
  const tags=[['starred','Starred'],['flagged','Flagged'],['longest','Most time spent']]
    .filter(([key])=>marks?.[key].has(index));
  return tags.length||extra?`<div class="review-signals">${tags.map(([key,label])=>`<span class="review-signal signal-${key}">${esc(tr(label))}</span>`).join('')}${extra}</div>`:'';
}

function reviewNote(attempt,index){
  const note=attempt.questionNotes?.[index];
  return note?`<section class="review-note"><h3>${trHtml("Your note",{})}</h3><p dir="auto">${esc(note)}</p></section>`:'';
}

function reportIncluded(scope,info){
  return tr("{value0} will be included, across all result pages.",{value0:plural(scope==='focus'?info.focus:info.total,'question')});
}

async function studyReportDialog(id){
  const info=await api.studyReportInfo(id);
  const timeNote=info.coverage==='legacy'?tr("This older attempt has no per-question timing. Missing times will be labelled."):
    info.coverage==='partial'?tr("Timing is partial. The report labels recorded time and leaves missing times unknown."):
      tr("Recorded times include revisits and exclude pauses and time outside the app.");
  const metrics=[
    ['Incorrect answers',info.incorrect],['Most time spent',info.longest],['Starred',info.starred],
    ['Flagged',info.flagged],['Question notes',info.noted]
  ];
  showModal(tr("Study report"),`<div class="start-summary"><h3>${esc(info.title)}</h3><span>${plural(info.total,'question')}</span></div><dl class="report-metrics">${metrics.map(([label,count])=>`<div><dt>${esc(tr(label))}</dt><dd>${i18n.number(count)}</dd></div>`).join('')}</dl><label>${trHtml("Include",{})}<select name="scope" id="study-report-scope" aria-label="${trHtml("Include",{})}"><option value="all">${trHtml("All questions",{})}</option><option value="focus" ${info.focus?'':'disabled'}>${trHtml("Review priorities only",{})}</option></select></label><p id="study-report-count" class="muted" role="status">${esc(reportIncluded('all',info))}</p><p class="muted">${esc(timeNote)} ${info.longest?trHtml("Most time spent selects the top 20% by recorded time, up to five questions.",{}):''}</p><p class="muted">${trHtml("The Markdown file includes answers, explanations, and any notes you wrote. It is saved locally.",{})}</p>`,modalButtons(tr("Save Markdown")),async values=>{
    const current=modal;
    if(await api.exportStudyReport(id,values.get('scope'))){
      if(modal===current)closeModal();
      toast(tr("Study report saved."));
    }
  });
  modal.studyReport=info;
}

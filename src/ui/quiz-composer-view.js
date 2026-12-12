let composerDraft=null;
const quizComposer=window.QuiznetComposer;
const attemptKey=window.QuiznetLibrary.sessionKey;
const unfinishedAttempts=()=>[data.activeSession,...(data.pausedSessions||[])].filter(Boolean);

function savedAttempts(){
  const cards=unfinishedAttempts().map(session=>{
    const quiz=practice.sessionQuiz(data,session);
    const questions=window.QuiznetLibrary.questionIndex(quiz);
    const answered=session.questionIds.filter(id=>questionModel.validAnswer(questions.get(id),session.answers[id])).length;
    return `<article class="saved-attempt-row"><div><strong dir="auto">${esc(quiz.title)}</strong><small>${esc(i18n.date(session.startedAt,{dateStyle:"short",timeStyle:"short"}))}</small><p>${trHtml("{answered} of {total} answered",{answered:i18n.number(answered),total:i18n.number(session.questionIds.length)})}</p>${session.exam?`<small>${trHtml("Timed exam continues while you study elsewhere.",{})}</small>`:''}</div><div class="button-row">${button(tr("Resume"),'resumeSession','secondary',`data-id="${esc(attemptKey(session))}"`)}${button(icon('trash'),'discardSession','text icon-button',`data-id="${esc(attemptKey(session))}" aria-label="${trHtml("Discard attempt",{})}"`)}</div></article>`;
  }).join('');
  showModal(tr("Saved attempts"),cards||`<p>${trHtml("No unfinished attempts.",{})}</p>`,button(tr("Close"),'closeModal','secondary'));
  modal.savedAttempts=true;
}

async function openComposer(){
  composerDraft??={title:tr("Combined quiz"),sources:[],query:'',open:new Set()};
  await navigate('compose');
}
function rememberComposerOpen(){
  composerDraft.open=new Set([...document.querySelectorAll('.composer-source[open]')].map(el=>el.dataset.id));
}
function sourceOptions(source,bank,history){
  let status;
  try{status=quizComposer.inspect(data,source,history);}catch(error){status={eligible:0,capacity:0};}
  const activeFilters=new Set(quizComposer.selectedFilters(source));
  const counts=quizComposer.filterCounts(quizComposer.bankItems(bank.quiz,history));
  const select=(name,labels)=>`<select data-source-field="${name}">${Object.entries(labels).map(([value,label])=>`<option value="${value}" ${name==='distribution'&&value==='sections'&&!bank.quiz.sections?.length?'disabled':''} ${source[name]===value?'selected':''}>${esc(tr(label))}</option>`).join('')}</select>`;
  const filterControls=Object.entries(quizComposer.filters).map(([key,label])=>'<label class="composer-filter"><input type="checkbox" data-source-field="filter" value="'+key+'" '+(activeFilters.has(key)?'checked':'')+'><span>'+esc(tr(label))+'</span><b class="composer-filter-count" data-filter-count="'+key+'" aria-hidden="true">'+i18n.number(counts[key])+'</b></label>').join('');
  const range=source.distribution==='ranges'?`<div class="composer-range"><label>${trHtml("Range size",{})}<input data-source-field="blockSize" type="number" min="1" max="10000" value="${source.blockSize}"></label><label>${trHtml("Maximum from each range",{})}<input data-source-field="take" type="number" min="1" max="${source.blockSize}" value="${source.take}"></label></div><p class="muted">${trHtml("Ranges follow the original question numbers, including the last shorter range.",{})}</p>`:'';
  let offset=0;
  const groups=source.distribution==='sections'?`<div class="composer-groups">${(bank.quiz.sections||[]).map((group,index)=>{
    const start=offset+1;offset+=group.count;
    return `<label><span dir="auto">${esc(group.title)}<small>${start}–${offset}</small></span><input data-source-field="group" data-group="${index}" type="number" aria-label="${esc(group.title)}" min="0" max="${group.count}" value="${source.groupCounts[index]}"></label>`;
  }).join('')}</div>`:'';
  return `<fieldset class="composer-filter-set"><legend>${trHtml("Choose questions from",{})}</legend><div class="composer-filter-grid">${filterControls}</div><p class="composer-filter-help muted">${trHtml("A question can match more than one filter. The total counts it once.",{})} <span>${trHtml("Longest time uses the slowest 20% of timed questions, up to 5 per bank.",{})}</span></p></fieldset><div class="composer-fields"><label>${trHtml("Distribution",{})}${select('distribution',quizComposer.distributions)}</label><label>${trHtml("Questions from this bank",{})}<input data-source-field="count" type="number" min="1" max="${Math.max(1,status.capacity)}" value="${source.count}" ${source.distribution==='sections'?'readonly':''}></label></div>${range}${groups}<p class="muted" data-source-capacity>${trHtml("{matching} matching · {capacity} available with this distribution",{matching:i18n.number(status.eligible),capacity:i18n.number(status.capacity)})}</p>`;
}
function composerBankList(banks) {
  const selected = new Set(composerDraft.sources.map(source=>source.quizId));
  const query = i18n.searchText(composerDraft.query);
  const byCourse = new Map();
  for (const bank of banks) {
    const {course,unit,quiz} = bank;
    if (query && !i18n.searchText([course.title,unit.title,quiz.title].join(' ')).includes(query)) continue;
    if (!byCourse.has(course)) byCourse.set(course,[]);
    byCourse.get(course).push(bank);
  }
  return [...byCourse].map(([course,rows])=>{
    return `<details class="composer-course" open><summary>${esc(course.title)}</summary><label class="composer-select-course"><input type="checkbox" data-composer-course="${esc(course.id)}" ${rows.every(bank=>selected.has(bank.quiz.id))?'checked':''}>${trHtml("Select course banks",{})}</label>${rows.map(({quiz,unit})=>`<label class="composer-bank"><input type="checkbox" data-composer-bank="${esc(quiz.id)}" ${selected.has(quiz.id)?'checked':''}><span><strong dir="auto">${esc(quiz.title)}</strong><small dir="auto">${esc(unit.title)} · ${plural(quiz.questions.length,'question')}</small></span></label>`).join('')}</details>`;
  }).join('') || `<p class="muted">${trHtml("No matching banks.",{})}</p>`;
}
function composerView(){
  const d=composerDraft,banks=quizComposer.banks(data);
  const history=d.sources.length?quizComposer.signals(data):undefined;
  const courses=composerBankList(banks);
  const sources=d.sources.map((source,index)=>{
    const bank=banks.find(bank=>bank.quiz.id===source.quizId);
    if(!bank)return '';
    return `<details class="composer-source" data-id="${esc(source.quizId)}" ${d.open.has(source.quizId)?'open':''}><summary><span><strong dir="auto">${esc(bank.quiz.title)}</strong><small dir="auto">${esc(bank.course.title)} / ${esc(bank.unit.title)}</small></span><b data-source-count>${i18n.number(source.count)}</b>${icon("down")}</summary><div class="composer-source-body">${sourceOptions(source,bank,history)}${button(tr("Remove bank"),'composerRemove','text',`data-index="${index}"`)}</div></details>`;
  }).join('');
  return `<section class="composer-page"><header class="composer-heading"><div><h1>${trHtml("Combined quiz",{})}</h1><p>${trHtml("Choose banks across your courses, then set each bank’s questions and distribution.",{})}</p></div>${button(tr("Saved attempts"),'savedAttempts','secondary')}</header><div class="composer-layout"><aside class="composer-banks"><h2>${trHtml("Question banks",{})}</h2><input type="search" id="composer-search" aria-label="${trHtml("Find a bank",{})}" placeholder="${trHtml("Find a bank",{})}" value="${esc(d.query)}"><div id="composer-bank-list">${courses||`<p class="muted">${trHtml("No matching banks.",{})}</p>`}</div></aside><div class="composer-plan"><label>${trHtml("Quiz title",{})}<input id="composer-title" maxlength="200" value="${esc(d.title)}"></label>${sources||`<div class="composer-empty">${icon('book')}<p>${trHtml("Select your first bank to configure it here.",{})}</p></div>`}</div></div><footer class="composer-footer"><div><label>${trHtml("Total questions",{})}<input id="composer-total" type="number" min="1" max="10000" value="${d.sources.reduce((sum,source)=>sum+source.count,0)}"></label>${button(tr("Distribute total"),'composerDistribute','secondary')}<small>${trHtml("Distribute total updates the counts across your selected banks.",{})}</small></div><p id="composer-status" role="status"></p>${button(tr("Review & start"),'composerReview','primary')}</footer></section>`;
}
function updateComposerStatus(){
  const total=composerDraft.sources.reduce((sum,source)=>sum+source.count,0);
  $('#composer-total').value=total;
  let valid=true,message=plural(total,'question');
  try{quizComposer.plan(data,composerDraft.sources,{sample:false});}
  catch(error){valid=false;message=tr(error.message);}
  const status=$('#composer-status');status.textContent=message;status.classList.toggle('composer-error',!valid);
  $('[data-action=composerReview]').disabled=!valid;
}
function addComposerBank(id,checked){
  const d=composerDraft;
  if(!checked){d.sources=d.sources.filter(source=>source.quizId!==id);return;}
  if(d.sources.some(source=>source.quizId===id))return;
  const bank=quizComposer.banks(data).find(bank=>bank.quiz.id===id);
  if(!bank?.quiz.questions.length)return;
  d.sources.push({quizId:id,count:Math.min(10,bank.quiz.questions.length),preferredCount:Math.min(10,bank.quiz.questions.length),filters:['all'],distribution:'random',blockSize:10,take:1,groupCounts:(bank.quiz.sections||[]).map(section=>Math.min(1,section.count))});
  d.open.add(id);
}
function composerControl(el){
  if(view.page!=='compose')return false;
  if(el.id==='composer-search'){
    composerDraft.query=el.value;
    $('#composer-bank-list').innerHTML=composerBankList(quizComposer.banks(data));
    return true;
  }
  if(el.id==='composer-total'){
    const total=composerDraft.sources.reduce((sum,source)=>sum+source.count,0);
    if(el.valueAsNumber!==total){
      $('#composer-status').textContent=tr("Use Distribute total to apply this number.");
      $('[data-action=composerReview]').disabled=true;
    }else updateComposerStatus();
    return true;
  }
  if(el.id==='composer-title'){composerDraft.title=el.value;return true;}
  if(el.dataset.composerBank!==undefined||el.dataset.composerCourse!==undefined){
    rememberComposerOpen();
    const banks=el.dataset.composerBank?[el.dataset.composerBank]:quizComposer.banks(data).filter(bank=>bank.course.id===el.dataset.composerCourse).map(bank=>bank.quiz.id);
    banks.forEach(id=>addComposerBank(id,el.checked));render();updateComposerStatus();return true;
  }
  if(el.dataset.sourceField){
    const id=el.closest('.composer-source').dataset.id,source=composerDraft.sources.find(source=>source.quizId===id);
    const field=el.dataset.sourceField;
    if(field==='filter'){
      const keys=new Set(quizComposer.selectedFilters(source));
      keys.delete('all');
      if(el.value==='all')keys.clear();
      else if(el.checked)keys.add(el.value);
      else keys.delete(el.value);
      source.filters=keys.size?[...keys]:['all'];
    }else if(field==='group')source.groupCounts[Number(el.dataset.group)]=el.valueAsNumber;
    else {
      source[field]=el.type==='number'?el.valueAsNumber:el.value;
      if(field==='count')source.preferredCount=source.count;
    }
    if(source.distribution==='sections')source.count=source.groupCounts.reduce((sum,count)=>sum+count,0);
    if(['filter','distribution','blockSize','take'].includes(field)){
      try{const status=quizComposer.inspect(data,source);if(source.distribution!=='sections')source.count=Math.max(1,Math.min(Math.max(1,source.preferredCount||source.count),status.capacity));}
      catch{}
      rememberComposerOpen();render();
      const replacement=[...document.querySelectorAll('.composer-source')].find(row=>row.dataset.id===id)?.querySelector('[data-source-field="'+field+'"]'+(field==='filter'?'[value="'+el.value+'"]':''));
      replacement?.focus({preventScroll:true});
    }else{
      el.closest('.composer-source').querySelector('[data-source-count]').textContent=i18n.number(source.count);
    }
    updateComposerStatus();return true;
  }
  return false;
}
function distributeComposerTotal(){
  const total=$('#composer-total').valueAsNumber,sources=composerDraft.sources;
  const history=sources.some(source=>quizComposer.selectedFilters(source)[0]!=='all')?quizComposer.signals(data):undefined;
  const capacities=sources.map(source=>quizComposer.inspect(data,source,history).capacity);
  if(!Number.isInteger(total)||total<sources.length||total>10000||total>capacities.reduce((sum,count)=>sum+count,0)||capacities.some(count=>count===0))throw new Error('Choose a total that fits the selected banks.');
  const counts=sources.map(()=>1);
  for(let remaining=total-counts.length;remaining>0;){
    for(let i=0;i<counts.length&&remaining>0;i++)if(counts[i]<capacities[i]){counts[i]++;remaining--;}
  }
  sources.forEach((source,index)=>{
    source.count=counts[index];
    source.preferredCount=source.count;
    if(source.distribution==='sections'){
      const limits=[...source.groupCounts];source.groupCounts=limits.map(()=>0);
      for(let left=source.count;left>0;){for(let i=0;i<limits.length&&left>0;i++)if(source.groupCounts[i]<limits[i]){source.groupCounts[i]++;left--;}}
    }
  });
  rememberComposerOpen();render();updateComposerStatus();
}
function reviewComposer(){
  const draft=structuredClone({...composerDraft,open:undefined}),preview=quizComposer.plan(data,draft.sources,{sample:false});
  if(!draft.title.trim())throw new Error('Quiz title is required.');
  showModal(tr("Before you start"),`<h3 dir="auto">${esc(draft.title)}</h3><p>${plural(preview.total,'question')}</p><div class="composer-review">${preview.rows.map((row,index)=>`<div><strong dir="auto">${esc(row.quiz.title)}</strong><span>${plural(row.count,'question')} · ${row.filters.map(key=>esc(tr(quizComposer.filters[key]))).join(' + ')} · ${esc(tr(quizComposer.distributions[draft.sources[index].distribution]))}</span></div>`).join('')}</div><label>${trHtml("Answer feedback",{})}<select name="combinedFeedback"><option value="review">${trHtml("Review after finishing",{})}</option><option value="instant">${trHtml("Instant feedback",{})}</option></select></label><label class="composer-check"><input type="checkbox" name="combinedShuffle" checked>${trHtml("Shuffle questions",{})}</label><label class="composer-check"><input type="checkbox" name="combinedAnswers">${trHtml("Shuffle answer choices",{})}</label>`,modalButtons(tr("Start quiz")),async()=>{
    const form=$('#modal-form');
    await change({type:'startCombined',title:draft.title,sources:draft.sources,shuffle:form.elements.combinedShuffle.checked,practice:{...practice.defaults,feedback:form.elements.combinedFeedback.value,shuffleAnswers:form.elements.combinedAnswers.checked}});
    await navigate('quiz');
  });
}

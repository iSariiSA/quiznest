let appearanceSample='text',appearanceReviewMode='daily',appearanceDemo=null,appearancePreviewSerial=0;
const appearanceClosedGroups=new Set();
function appearanceQuestions(){
 const question={id:'appearance-sample-0',prompt:tr("Which part of a robot interprets sensor data?"),options:[tr("The controller"),tr("The wheels"),tr("The frame"),tr("The power supply")],correctAnswer:0,explanation:tr("The controller reads sensor signals and decides how the robot should respond."),format:'text'};
 if(appearanceSample==='code')Object.assign(question,{prompt:tr("What happens when the sensor is ready?"),code:'if sensor.ready:\n    move_forward()\nelse:\n    wait_for_signal()',codeLanguage:'python',options:[tr("The robot moves forward"),tr("The robot turns left"),tr("The program stops"),tr("The sensor switches off")]});
 if(appearanceSample==='math')Object.assign(question,{prompt:'A robot travels at $v = 2\\,\\mathrm{m/s}$ for $t = 3\\,\\mathrm{s}$. What distance does it cover?',format:'markdown',options:['$6\\,\\mathrm{m}$','$5\\,\\mathrm{m}$','$1.5\\,\\mathrm{m}$','$9\\,\\mathrm{m}$'],explanation:'Use $d = vt = 2 \\times 3 = 6\\,\\mathrm{m}$.'});
 if(appearanceSample==='written'){delete question.options;delete question.correctAnswer;Object.assign(question,{type:'written-answer',prompt:tr('Type the part that reads sensor signals.'),acceptedAnswers:[...new Set([tr('Controller'),tr('The controller')])],caseSensitive:false});}
 if(appearanceSample==='matching'){delete question.options;delete question.correctAnswer;Object.assign(question,{type:'matching',prompt:tr('Match each robot part to its job.'),pairs:[{left:tr('Controller'),right:tr('Makes decisions')},{left:tr('Sensor'),right:tr('Measures the surroundings')},{left:tr('Motor'),right:tr('Creates movement')}],explanation:tr('The controller interprets input, sensors measure, and motors move.')});}
 return Array.from({length:6},(_,i)=>({...question,id:'appearance-sample-'+i}));
}
function resetAppearanceSample(){const q=appearanceQuestions()[0];appearanceDemo={position:1,answers:{[q.id]:questionModel.correctValue(q)},checkedQuestionIds:[],flaggedQuestionIds:['appearance-sample-3'],reviewAnswer:null,reviewChecked:false,reviewDone:4};}
function previewSession(){if(!appearanceDemo)resetAppearanceSample();return {...appearanceDemo,questionIds:appearanceQuestions().map(q=>q.id),practice:{...practice.defaults,feedback:'review',showNavigator:true,showProgress:true,allowFlags:true,showTotalTimer:false}};}
// Route every sample control locally before it enters the document. Real study actions,
// editor bindings and copy controls can never escape this synthetic presentation.
function isolateAppearanceMarkup(markup){
 const template=document.createElement('template'),prefix='appearance-sample-'+(++appearancePreviewSerial)+'-';template.innerHTML=markup;
 for(const element of template.content.querySelectorAll('[data-action]')){element.dataset.previewAction=element.dataset.action;element.dataset.action='appearancePreview';element.type='button';if(!['answer','position','advance','finish','flagQuestion','reviewChoice','reviewCheck','reviewRate'].includes(element.dataset.previewAction))element.disabled=true;}
 for(const element of template.content.querySelectorAll('[data-editor]')){element.dataset.previewEditor=element.dataset.editor;delete element.dataset.editor;if(element.tagName==='TEXTAREA'||element.tagName==='INPUT'&&!['checkbox','radio'].includes(element.type))element.readOnly=true;else element.disabled=true;}
 for(const element of template.content.querySelectorAll('[data-response-context]'))element.dataset.responseContext='preview';
 for(const element of template.content.querySelectorAll('[data-response-root]'))element.dataset.responseRoot='preview';
 for(const element of template.content.querySelectorAll('[data-copy-source],[data-preview]')){delete element.dataset.copySource;delete element.dataset.preview;}
 for(const element of template.content.querySelectorAll('[id]')){if(element.id==='question-jump')element.dataset.previewJump='true';const old=element.id;element.id=prefix+old;for(const reference of template.content.querySelectorAll('[aria-describedby],[for]'))for(const attr of ['aria-describedby','for'])if(reference.getAttribute(attr)===old)reference.setAttribute(attr,element.id);}
 return template.innerHTML;
}
function appearancePreviewMarkup(){
 if(!appearanceDemo)resetAppearanceSample();const questions=appearanceQuestions(),q=questions[0];let markup;
 if(appearanceTab==='quiz')markup=quizSurface({title:tr("Robotics · Signals"),questions},questions,previewSession());
 else if(appearanceTab==='review'&&appearanceReviewMode==='daily')markup=dailyReviewSurface({question:q,course:{title:tr("Robotics")},unit:{title:tr("Control systems")},quiz:{title:tr("Signals")}},{answer:appearanceDemo.reviewAnswer,checked:appearanceDemo.reviewChecked},{done:appearanceDemo.reviewDone,state:{limit:20}},{hard:1,good:3,easy:7});
 else if(appearanceTab==='review'){const answer=questionModel.isChoice(q)?1:q.type==='written-answer'?tr('The wheels'):q.pairs.map((_,index)=>(index+1)%q.pairs.length);markup=`<p class="eyebrow">${trHtml("Quiz complete",{})}</p><section class="result-summary"><div><h1>${trHtml("Robotics · Signals",{})}</h1><span>${trHtml("4 / 6 correct · Time 03:42",{})}</span></div><strong class="score-value">67%</strong></section><div class="review-list">${reviewCard(q,0,{id:'appearance-result',answers:[answer],questionTimesMs:[42000],timingMode:'active'})}</div>`;}
 else if(appearanceTab==='editor')markup=`<div class="appearance-preview-editor"><label>${trHtml("Quiz title",{})}<input data-editor="title" value="${esc(tr("Robotics · Signals"))}" readonly></label>${editorQuestion({...q,code:q.code||'if sensor.ready:\n    move_forward()',codeLanguage:q.codeLanguage||'python'},0,1,true)}</div>`;
 else markup=`<div class="appearance-library-sample"><h1>${trHtml("Library",{})}</h1><nav class="library-collections" aria-label="${trHtml("Sample collections",{})}"><span class="sample-collection active">${trHtml("All",{})}</span><span class="sample-collection">${trHtml("Interests",{})}</span><span class="sample-collection">${trHtml("University",{})}</span></nav><h2>${trHtml("Robotics",{})}</h2>${quizRow({id:'appearance-quiz-a',title:tr("Signals & sensors"),questions},{id:'appearance-course'},{id:'appearance-unit'})}${quizRow({id:'appearance-quiz-b',title:tr("Control systems"),questions:questions.slice(0,4)},{id:'appearance-course'},{id:'appearance-unit'})}<h2>Python</h2>${quizRow({id:'appearance-quiz-c',title:tr("Functions & loops"),questions},{id:'appearance-course'},{id:'appearance-unit'})}</div>`;
 return isolateAppearanceMarkup(markup);
}
function appearancePreviewStage(){return `<div class="appearance-preview-canvas" data-preview-kind="${appearanceTab}"><div class="appearance-preview-surface">${appearancePreviewMarkup()}</div></div>`;}
function appearancePreviewHint(){return appearanceTab==='quiz'?tr("Try the answers, numbered markers and flag button. Expand for a full-window view."):appearanceTab==='review'?appearanceReviewMode==='results'?tr("The same result cards used by completed quizzes."):tr("Try an answer, check it, then rate your recall."):appearanceTab==='editor'?tr("Read-only sample of the real quiz editor."):tr("Your theme and interface settings apply throughout the app.");}
function refreshAppearancePreview(resetScroll=false){for(const stage of document.querySelectorAll('.appearance-preview-canvas')){const scroll=resetScroll?0:stage.scrollTop;stage.querySelector('.appearance-preview-surface').innerHTML=appearancePreviewMarkup();stage.scrollTop=scroll;}const hint=document.querySelector('.appearance-preview-panel>footer');if(hint)hint.textContent=appearancePreviewHint();}
function appearancePreviewAction(control){
 const action=control.dataset.previewAction,index=Number(control.dataset.index),s=appearanceDemo,questions=appearanceQuestions();
 if(action==='answer')s.answers[questions[s.position].id]=index;
 else if(action==='position'||action==='advance')s.position=Math.max(0,Math.min(questions.length-1,index));
 else if(action==='finish')s.position=0;
 else if(action==='flagQuestion'){const id=questions[s.position].id;s.flaggedQuestionIds=s.flaggedQuestionIds.includes(id)?s.flaggedQuestionIds.filter(flag=>flag!==id):[...s.flaggedQuestionIds,id];}
 else if(action==='reviewChoice')s.reviewAnswer=index;
 else if(action==='reviewCheck')s.reviewChecked=true;
 else if(action==='reviewRate'){s.reviewAnswer=null;s.reviewChecked=false;s.reviewDone=Math.min(s.reviewDone+1,20);}
 refreshAppearancePreview();const next=document.querySelector('.appearance-preview-canvas [data-preview-action="'+action+'"]:not([disabled])');next?.focus({preventScroll:true});
}
function appearanceResponseInput(control){
 if(control.dataset.responseContext!=='preview')return false;
 if(!appearanceDemo)resetAppearanceSample();const q=appearanceQuestions().find(question=>question.id===control.dataset.responseQuestion);if(!q)return true;
 const review=appearanceTab==='review'&&appearanceReviewMode==='daily',answer=responseValue(q,review?appearanceDemo.reviewAnswer:appearanceDemo.answers[q.id],control);
 if(review)appearanceDemo.reviewAnswer=answer;else appearanceDemo.answers[q.id]=answer;
 const matching=control.dataset.responseKind==='matching';
 if(matching&&!review){
   // The quiz sample also has a progress bar, numbered markers and a jump list.
   const stage=control.closest('.appearance-preview-canvas'),row=control.dataset.responseRow;
   refreshAppearancePreview();
   stage?.querySelector('[data-response-row="'+row+'"]')?.focus({preventScroll:true});
   return true;
 }
 for(const stage of document.querySelectorAll('.appearance-preview-canvas')){
   const group=stage.querySelector('[data-response-root="preview"]');
   const field=group?.querySelector('[data-response-question]');
   if(field?.dataset.responseQuestion!==q.id)continue;
   if(matching)updateMatchingControls(group,q,answer);
   else if(field!==control)field.value=answer;
   const check=stage.querySelector('[data-preview-action="reviewCheck"]');
   if(check)check.disabled=!questionModel.validAnswer(q,answer);
 }
 return true;
}
function expandAppearancePreview(){showModal(tr("{value0} appearance preview",{value0:appearanceTabs().find(([id])=>id===appearanceTab)[1]}),appearancePreviewStage(),button(tr("Close preview"),'closeModal','secondary'),null,true);document.querySelector('.modal').classList.add('appearance-preview-dialog');}
function rememberAppearanceGroups(){for(const group of document.querySelectorAll('.appearance-control-group[data-studio-group]')){if(group.open)appearanceClosedGroups.delete(group.dataset.studioGroup);else appearanceClosedGroups.add(group.dataset.studioGroup);}}
function appearanceGroup(title,body){const key=appearanceTab+':'+title;return `<details class="appearance-control-group" data-studio-group="${esc(key)}" ${appearanceClosedGroups.has(key)?'':'open'}><summary>${esc(tr(title))}</summary><div>${body}</div></details>`;}
function appearanceStudioFields(){
 if(appearanceTab==='app')return appAppearanceFields();
 if(appearanceTab==='quiz')return appearanceGroup("Text & layout",`${qaSize('questionSize',tr("Question text size"))}${qaSize('answerSize',tr("Answer text size"))}${qaFont('readingFont',tr("Reading font"))}${qaLine('readingLine',tr("Reading line spacing"))}${qaSelect('layout',tr("Quiz layout"),[['auto',tr("Automatic")],['split',tr("Side by side")],['stacked',tr("Question above answers")]])}${qaSelect('answerSpacing',tr("Answer spacing"),[['app',tr("Follow app")],['compact',tr("Compact")],['comfortable',tr("Comfortable")],['roomy',tr("Roomy")]])}${qaSelect('answerCorners',tr("Answer card corners"),[['app',tr("Follow app")],['square',tr("Square")],['rounded',tr("Rounded")],['pill',tr("Pill")]])}${qaShape('answerMarker',tr("Answer letter shape"))}`)+appearanceGroup("Question markers",`${qaShape('markerShape',tr("Question marker shape"))}${qaSize('markerSize',tr("Question marker size"))}${qaColor('currentColor',tr("Current question color"))}${qaColor('answeredColor',tr("Answered question color"))}${qaColor('flaggedColor',tr("Flagged question color"))}${qaColor('unansweredColor',tr("Unanswered question color"))}${button(tr("Reset markers"),'resetQuizAppearanceGroup','text','data-group="markers"')}`)+appearanceGroup("Colors",`${qaColor('questionColor',tr("Question text color"))}${qaColor('answerColor',tr("Answer text color"))}${qaColor('quizBackground',tr("Quiz background"))}${qaColor('answerBackground',tr("Answer card background"))}`);
 if(appearanceTab==='review')return appearanceGroup("Reading & cards",`${qaSize('reviewQuestionSize',tr("Review question size"))}${qaSize('reviewAnswerSize',tr("Review answer size"))}${qaFont('reviewFont',tr("Review font"))}${qaLine('reviewLine',tr("Review line spacing"))}${qaSelect('reviewWidth',tr("Review width"),[['app',tr("Follow app")],['focused',tr("Focused")],['wide',tr("Wide")]])}${qaSelect('reviewSpacing',tr("Review spacing"),[['app',tr("Follow app")],['compact',tr("Compact")],['roomy',tr("Roomy")]])}${qaSelect('reviewCorners',tr("Review card corners"),[['app',tr("Follow app")],['square',tr("Square")],['rounded',tr("Rounded")]])}`)+appearanceGroup("Colors",`${qaColor('reviewTextColor',tr("Review question color"))}${qaColor('reviewAnswerColor',tr("Review answer color"))}${qaColor('reviewBackground',tr("Review card background"))}${qaColor('reviewCorrectColor',tr("Correct answer color"))}${qaColor('reviewWrongColor',tr("Incorrect answer color"))}`);
 return appearanceGroup("Writing",`${qaSize('editorSize',tr("Editor text size"))}${qaFont('editorFont',tr("Editor font"))}${qaLine('editorLine',tr("Editor line spacing"))}${qaSelect('editorLayout',tr("Editor layout"),[['auto',tr("Automatic columns")],['stacked',tr("One column")]])}${qaShape('editorNumberShape',tr("Editor question number shape"))}${qaColor('editorColor',tr("Editor text color"))}${qaColor('editorBackground',tr("Editor field background"))}`)+appearanceGroup("Code",`${qaSize('codeSize',tr("Code text size"))}${qaSelect('codeFont',tr("Code font"),[['app',tr("Follow app")],['consolas','Consolas'],['cascadia','Cascadia Mono'],['courier','Courier New']])}${settingsRow(tr("Wrap code lines"),'qa-codeWrap',`<input type="checkbox" id="qa-codeWrap" data-qa-field="codeWrap" ${currentQuizAppearance().codeWrap?'checked':''}>`,tr("Display only; saved source keeps its line breaks."))}`);
}
function appearanceStudio(){
 const label=appearanceTabs().find(([id])=>id===appearanceTab)[1];
 return `<nav class="appearance-categories" aria-label="${trHtml("Appearance categories",{})}">${appearanceTabs().map(([id,title])=>button(title,'appearanceTab','appearance-category',`data-tab="${id}" aria-pressed="${appearanceTab===id}"`)).join('')}</nav><div class="appearance-studio"><aside class="appearance-controls" aria-label="${trHtml("{value1} appearance controls",{value1:label})}"><header><h3>${trHtml("{value2} appearance",{value2:label})}</h3>${appearanceTab!=='app'?button(tr("Large-text preset"),'quizAppearancePreset','text'):''}</header>${appearanceStudioFields()}${appearanceTab!=='app'?`<div class="appearance-resets">${button(tr("Reset {value0} appearance",{value0:appearanceTabs().find(([id])=>id===appearanceTab)[1]}),'resetQuizAppearanceGroup','secondary')}${button(tr("Reset all study appearance"),'resetQuizAppearance','text')}</div>`:''}</aside><section class="appearance-preview-panel"><header class="appearance-preview-toolbar"><div><strong>${trHtml("Live preview",{})}</strong><span>${trHtml("Actual text size · Sample content",{})}</span></div><div class="appearance-preview-tools">${appearanceTab==='review'?`<select id="appearance-review-mode" aria-label="${trHtml("Review preview",{})}"><option value="daily" ${appearanceReviewMode==='daily'?'selected':''}>${trHtml("Daily review",{})}</option><option value="results" ${appearanceReviewMode==='results'?'selected':''}>${trHtml("Quiz results",{})}</option></select>`:''}${appearanceTab!=='app'?`<select id="appearance-sample" aria-label="${trHtml("Preview content",{})}">${[['text',tr("Question")],['code',tr("Code")],['math',tr("Math")],['written',tr('Written answer')],['matching',tr('Matching')]].map(([id,title])=>`<option value="${id}" ${appearanceSample===id?'selected':''}>${title}</option>`).join('')}</select>`:''}${button(icon('refresh'),'resetAppearanceSample','text icon-button',`aria-label="${trHtml("Reset sample",{})}" title="${trHtml("Reset sample",{})}"`)}${button(icon('expand')+' '+tr('Expand'),'expandAppearancePreview','secondary',`aria-label="${trHtml("Expand preview",{})}" title="${trHtml("Expand preview",{})}"`)}</div></header>${appearancePreviewStage()}<footer>${appearancePreviewHint()}</footer></section></div>`;
}
async function updateQuizAppearance(patch){await saveDisplayPreferences({quizAppearance:quizAppearanceModel.validate({...currentQuizAppearance(),...patch})});}
document.addEventListener('toggle',event=>{const key=event.target.dataset.studioGroup;if(key){if(event.target.open)appearanceClosedGroups.delete(key);else appearanceClosedGroups.add(key);}},true);
document.addEventListener('change',async event=>{
 const control=event.target;if(control.dataset.previewJump){appearanceDemo.position=Number(control.value);refreshAppearancePreview();return;}
 if(control.id==='appearance-sample'){appearanceSample=control.value;resetAppearanceSample();refreshAppearancePreview(true);return;}
 if(control.id==='appearance-review-mode'){appearanceReviewMode=control.value;refreshAppearancePreview(true);return;}
 const key=control.dataset.qaField||control.dataset.qaDefault;if(!key||busy)return;busy=true;
 const positions=[...document.querySelectorAll('.appearance-controls,.appearance-preview-canvas')].map(el=>[el.className,el.scrollTop]);
 try{let value;if(control.dataset.qaDefault)value=control.checked?'':document.getElementById('qa-'+key).value;else value=control.type==='checkbox'?control.checked:Object.hasOwn(quizAppearanceModel.numbers,key)?Number(control.value):control.value;await updateQuizAppearance({[key]:value});render();for(const [className,top] of positions)document.getElementsByClassName(className)[0]?.scrollTo(0,top);document.getElementById(control.id)?.focus({preventScroll:true});}catch(error){render();toast(error.message);}finally{busy=false;}
});

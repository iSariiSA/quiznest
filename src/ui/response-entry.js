let pendingResponse=null,responseTimer=null,responseOperation=Promise.resolve(),responseRevision=0;
function unlockResponseControls(controls){
 for(const control of controls){
   if(!control.isConnected)continue;
   const checked=control.dataset.responseContext==='quiz'&&data.activeSession?.checkedQuestionIds?.includes(control.dataset.responseQuestion);
   control.disabled=Boolean(checked);
 }
}
function responseState(context){
 if(context==='quiz'){const s=data.activeSession,q=sessionQuiz()?.questions.find(q=>q.id===s?.questionIds[s.position]);return s&&q?{q,answer:s.answers[q.id],action:'answer',questionId:q.id}:null;}
 if(context==='daily'){const s=data.dailyReview?.active,q=window.QuiznetDailyReview.current(data)?.question;return s&&q?{q,answer:s.answer,action:'reviewAnswer',token:s.token}:null;}
 if(context==='saved'){const s=data.savedQuestions?.session,q=savedPracticeItem()?.question;return s&&q?{q,answer:s.answer,action:'savedAnswer',token:s.token}:null;}
 if(context==='mistake'){const s=notebookState?.session;return s?{q:s.item.question,answer:s.answer,action:'mistakeAnswer',token:s.token}:null;}
 return null;
}
function applyResponseValue(pending){const state=responseState(pending.context);if(!state||state.q.id!==pending.questionId||state.token!==pending.token)return;if(pending.context==='quiz')data.activeSession.answers[state.q.id]=structuredClone(pending.answer);else if(pending.context==='daily')data.dailyReview.active.answer=structuredClone(pending.answer);else if(pending.context==='saved')data.savedQuestions.session.answer=structuredClone(pending.answer);else {notebookState.session.answer=structuredClone(pending.answer);if(data.mistakeNotebook?.session)data.mistakeNotebook.session.answer=structuredClone(pending.answer);}}
function responseStatus(context,message){for(const control of document.querySelectorAll('[data-response-context]'))if(control.dataset.responseContext===context)control.closest('[data-response-root]')?.querySelector('[data-response-save-state]')?.replaceChildren(document.createTextNode(tr(message)));}
function responseCheckState(context,q,answer){const action={daily:'reviewCheck',saved:'savedCheck',mistake:'mistakeCheck'}[context];if(action)for(const control of document.querySelectorAll('[data-action="'+action+'"]'))control.disabled=!questionModel.validAnswer(q,answer);}
async function saveQuizSession(action){
 const {mixedQuestions}=data.activeSession;
 const saved=await api.changeQuiz({...action,sessionId:data.activeSession.id||data.activeSession.quizId+'/'+data.activeSession.startedAt});
 if(mixedQuestions)saved.mixedQuestions=mixedQuestions;
 return saved;
}
function flushResponses(){
 clearTimeout(responseTimer);
 const operation=responseOperation.catch(()=>{}).then(async()=>{
   while(pendingResponse){
     const pending=pendingResponse;
     const previous=data.activeSession;
     try{
       if(pending.context==='quiz')data.activeSession=await saveQuizSession(pending.action);
       else data=await api.change(pending.action);
       if(pending.context==='quiz'&&view.page==='quiz'){
         updateQuizNavigation($('#content'),data.activeSession,quizQuestions(sessionQuiz(),data.activeSession),previous);
       }
       if(pendingResponse===pending){pendingResponse=null;responseStatus(pending.context,'Answer saved on this device');}
       else applyResponseValue(pendingResponse);
     }catch(error){
       const deadline=data.activeSession?.exam?.deadlineAt;
       if(pending.context==='quiz'&&deadline!==undefined&&(Date.now()>=deadline||error.message.includes('Time is up.'))){
         pendingResponse=null;
         break;
       }
       responseStatus(pending.context,'Answer not saved. Try again before leaving.');
       throw error;
     }
   }
 });
 responseOperation=operation;
 return operation;
}
function receiveResponseInput(control){
 const context=control.dataset.responseContext;if(context==='preview'){appearanceResponseInput(control);return;}
 const state=responseState(context);if(!state||state.q.id!==control.dataset.responseQuestion||questionModel.isChoice(state.q))return;
 const answer=responseValue(state.q,state.answer,control),action={type:state.action,...(state.token?{token:state.token}:{questionId:state.q.id}),answer:structuredClone(answer)};
 pendingResponse={context,questionId:state.q.id,token:state.token,answer:structuredClone(answer),action,revision:++responseRevision};applyResponseValue(pendingResponse);
 if(control.dataset.responseKind==='matching'){
   if(context==='quiz')updateQuizMatching(control.closest('[data-response-root]'),state.q,answer);
   else{
     const row=control.dataset.responseRow;
     render();
     [...document.querySelectorAll('[data-response-context]')].find(el=>el.dataset.responseContext===context&&el.dataset.responseRow===row)?.focus({preventScroll:true});
   }
 }
 responseStatus(context,'Saving answer…');responseCheckState(context,state.q,answer);clearTimeout(responseTimer);responseTimer=setTimeout(()=>flushResponses().catch(error=>toast(error.message)),context==='quiz'&&data.activeSession?.exam?0:250);
}
document.addEventListener('input',event=>{if(event.target.dataset.responseKind==='written')receiveResponseInput(event.target);});
document.addEventListener('change',event=>{if(event.target.dataset.responseKind==='matching')receiveResponseInput(event.target);});

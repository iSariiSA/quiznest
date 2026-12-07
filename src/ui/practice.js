/* Optional per-attempt presentation and feedback choices; legacy attempts use these defaults. */
(function(root,factory){
  const api=typeof module==='object'&&module.exports
    ?factory(require('./question-types.js'),require('./study-aids.js'),require('./timing.js'),require('./question-identity.js'),require('./quiz-modes.js'))
    :factory(root.QuiznetQuestions,root.QuiznetStudyAids,root.QuiznetTiming,root.QuiznetQuestionIdentity,root.QuiznetQuizModes);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.QuiznetPractice=api;
})(globalThis,(questions,aids,timing,identity,modes)=>{
  const defaults=Object.freeze({showTotalTimer:true,showQuestionTimer:false,feedback:'review',showNavigator:true,showProgress:true,allowFlags:true,allowNotes:false});
  const displays=[['showTotalTimer','Show total timer'],['showQuestionTimer','Show question timer'],['showNavigator','Question squares'],['showProgress','Progress bar'],['allowFlags','Flag for review']];
  const builtins=[{id:'test',name:'Test yourself',options:{...defaults},shuffle:false},{id:'practice',name:'Practice',options:{...defaults,feedback:'instant',showTotalTimer:false},shuffle:false}];
  function validate(value){
    if(!value||typeof value!=='object'||Array.isArray(value)||typeof value.showTotalTimer!=='boolean'||typeof value.showQuestionTimer!=='boolean'||!['review','instant'].includes(value.feedback))throw new Error('Choose valid quiz practice options.');
    const result={showTotalTimer:value.showTotalTimer,showQuestionTimer:value.showQuestionTimer,feedback:value.feedback};
    for(const key of ['showNavigator','showProgress','allowFlags','shuffleAnswers','allowNotes','trackConfidence','learningLoop'])if(value[key]!==undefined){if(typeof value[key]!=='boolean')throw new Error('Choose valid quiz display options.');result[key]=value[key];}
    return result;
  }
  function validatePresets(value){
    if(!Array.isArray(value)||value.length>50)throw new Error('Save up to 50 practice presets.');
    const ids=new Set(),names=new Set(builtins.map(p=>p.name.toLowerCase()));
    return value.map(p=>{
      if(!p||typeof p.id!=='string'||!p.id||builtins.some(b=>b.id===p.id)||p.id==='custom'||ids.has(p.id)||typeof p.name!=='string'||!p.name.trim()||p.name.length>60||names.has(p.name.trim().toLowerCase())||typeof p.shuffle!=='boolean')throw new Error('Use a unique preset name (up to 60 characters).');
      ids.add(p.id);names.add(p.name.trim().toLowerCase());return {id:p.id,name:p.name.trim(),options:validate(p.options),shuffle:p.shuffle};
    });
  }
  const missed=attempt=>attempt.questions.filter((q,i)=>modes.answered(attempt,i)&&!questions.resultCorrect(attempt,i));
  const missedTitle=title=>`${title.slice(0,180)} · Missed questions`;
  const scopes=Object.freeze({
    all:'All questions',incorrect:'Incorrect answers',starred:'Starred questions',
    flagged:'Flagged questions',longest:'Most time spent',guessed:'Correct by guessing',overconfident:'Incorrect with confidence',unanswered:'Unanswered questions'
  });
  const scopeKeys=Object.keys(scopes);
  const noteLimit=2000;
  function noteText(value){
    if(typeof value!=='string'||value.length>noteLimit)throw new Error('Enter a note of up to 2,000 characters.');
    return value.replace(/\r\n?/g,'\n').trim();
  }
  function validateNotes(value,total){
    if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Backup contains invalid question notes.');
    const notes={};
    for(const [key,note] of Object.entries(value)){
      const index=Number(key),text=noteText(note);
      if(!Number.isInteger(index)||index<0||index>=total||String(index)!==key||!text)throw new Error('Backup contains invalid question notes.');
      notes[index]=text;
    }
    return notes;
  }
  function validateFlags(indices,total){
    if(!Array.isArray(indices)||new Set(indices).size!==indices.length||Array.from(indices).some(i=>!Number.isInteger(i)||i<0||i>=total))throw new Error('Backup has invalid review flags.');
    return [...indices];
  }
  function validateScopes(selection){
    if(!Array.isArray(selection)||!selection.length||selection.length>scopeKeys.length||new Set(selection).size!==selection.length||
      Array.from(selection).some(key=>typeof key!=='string'||!Object.hasOwn(scopes,key))||
      (selection.includes('all')&&selection.length!==1))throw new Error('Choose at least one question group to retry.');
    return scopeKeys.filter(key=>selection.includes(key));
  }
  function reviewGroups(attempt,savedItems=[]){
    const groups={all:[],incorrect:[],starred:[],flagged:attempt.flaggedIndices||[],longest:[],noted:[],guessed:[],overconfident:[],unanswered:[]};
    const signatures=new Set(savedItems.map(item=>identity.signature(item.question)));
    const positive=[];
    attempt.questions.forEach((q,index)=>{
      groups.all.push(index);
      const correct=questions.resultCorrect(attempt,index,q);
      if(!modes.answered(attempt,index))groups.unanswered.push(index);
      else if(!correct)groups.incorrect.push(index);
      if(correct&&attempt.confidence?.[index]==='guess')groups.guessed.push(index);
      if(!correct&&modes.answered(attempt,index)&&attempt.confidence?.[index]==='sure')groups.overconfident.push(index);
      if(signatures.size&&signatures.has(identity.signature(q)))groups.starred.push(index);
      if(attempt.questionNotes?.[index])groups.noted.push(index);
      const ms=attempt.questionTimesMs?.[index];
      if(timing.validMs(ms)&&ms>0)positive.push({index,ms});
    });
    groups.longest=positive.sort((a,b)=>b.ms-a.ms||a.index-b.index)
      .slice(0,Math.min(5,Math.ceil(positive.length*.2))).map(row=>row.index);
    return groups;
  }
  function selectedIndices(groups,selection){
    const selected=new Set(selection.flatMap(key=>groups[key]));
    return groups.all.filter(index=>selected.has(index));
  }
  const baseScope=attempt=>attempt.missedOnly?'missed':attempt.focusedOnly?'focused':'full';
  const attemptScope=attempt=>attempt.exam?'exam':attempt.mixed?'mixed':baseScope(attempt);
  const scopeLabels=Object.freeze({full:'Full quiz',missed:'Missed questions',focused:'Selected questions',mixed:'Mixed practice',exam:'Timed exam'});
  function retryScope(session,source){
    if(!session.sourceAttemptId)return 'full';
    if(!session.retryScopes||session.retryScopes.length===1&&session.retryScopes[0]==='incorrect')return 'missed';
    return session.retryScopes[0]==='all'?baseScope(source):'focused';
  }
  function retryQuiz(source,selected,scope){
    const reference=aids.remap(source.reference,source.questions,selected);
    const title=scope==='missed'&&!source.missedOnly?missedTitle(source.title):source.title;
    return {id:source.quizId,title,questions:selected,...(reference?{reference}:{})};
  }
  function sessionQuiz(data,s){
    if(!s)return undefined;
    if(s.mixedQuestions)return {id:s.quizId,title:s.mixedTitle,questions:s.mixedQuestions};
    if(s.sourceAttemptId!==undefined){
      const source=data.attempts.find(a=>a.id===s.sourceAttemptId&&a.quizId===s.quizId);
      if(!source)return undefined;
      if(!s.retryScopes)return retryQuiz(source,missed(source),'missed');
      const ids=new Set(s.questionIds);
      const selected=s.retryScopes[0]==='all'?source.questions:source.questions.filter(q=>ids.has(q.id));
      return retryQuiz(source,selected,retryScope(s,source));
    }
    for(const c of data.courses)for(const u of c.units){const q=u.quizzes.find(q=>q.id===s.quizId);if(q)return q;}
  }
  const answered=(session,q)=>session.practice?.feedback==='instant'?session.checkedQuestionIds.includes(q.id):questions.validAnswer(q,session.answers[q.id]);
  const autoCheck=(settings,question)=>settings?.feedback==='instant'&&!settings.trackConfidence&&questions.typeOf(question).selection==='single';
  return {defaults,displays,builtins,validate,validatePresets,missed,missedTitle,sessionQuiz,answered,
    scopes,scopeLabels,attemptScope,retryScope,retryQuiz,reviewGroups,selectedIndices,validateScopes,validateFlags,noteLimit,noteText,validateNotes,autoCheck};
});

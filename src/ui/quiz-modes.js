/* Shared rules for mixed practice, confidence and timed attempts. */
(function(root,factory){
  const api=typeof module==='object'&&module.exports
    ?factory(require('./question-types.js'),require('./question-identity.js'),require('./study-aids.js'))
    :factory(root.QuiznetQuestions,root.QuiznetQuestionIdentity,root.QuiznetStudyAids);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.QuiznetQuizModes=api;
})(globalThis,(questions,identity,aids)=>{
  const mixLimit=100;
  const mixLabels={missed:'Recent mistakes',fresh:'Unseen questions',other:'Previously correct'};
  const confidence={sure:'Confident',unsure:'Unsure',guess:'Guessed'};
  const mixId=courseId=>'@quiznet-mixed:'+courseId;
  const answered=(attempt,index)=>attempt.answers[index]!==null;
  const origin=(attempt,index)=>attempt.mixed?.quizIds[index]??attempt.quizId;
  function confidenceMarks(raw,items,enabled){
    if(!enabled||!raw||typeof raw!=='object'||Array.isArray(raw))throw new Error('Backup contains invalid confidence ratings.');
    const allowed=new Set(items);
    for(const [key,value] of Object.entries(raw)){
      if(!allowed.has(key)||typeof value!=='string'||!Object.hasOwn(confidence,value))throw new Error('Backup contains invalid confidence ratings.');
    }
    return {...raw};
  }
  function validSeconds(seconds) {
    return Number.isInteger(seconds) && seconds >= 1 && seconds <= 14400;
  }
  // Older generated files put an Arabic duration after the final middle dot.
  function titleDuration(title) {
    const suffix = title.split('·');
    if (suffix.length < 2) return undefined;
    const normalized = suffix.pop().trim().replace(/[\u0660-\u0669]/g, digit => digit.charCodeAt(0) - 0x660);
    const match = /^(\d+)\s+(?:\u062f\u0642\u064a\u0642\u0629|\u062f\u0642\u0627\u0626\u0642)(?:\s+\u0648\s*(\d+)\s+(?:\u062b\u0627\u0646\u064a\u0629|\u062b\u0648\u0627\u0646\u064d|\u062b\u0648\u0627\u0646))?$/u.exec(normalized);
    if (!match) return undefined;
    const seconds = Number(match[1]) * 60 + Number(match[2] || 0);
    return validSeconds(seconds) ? seconds : undefined;
  }
  function sectionDefinitions(raw,count){
    if(!Array.isArray(raw)||!raw.length||raw.length>10000)throw new Error('Choose between 1 and 10,000 sections.');
    const sections=Array.from(raw,section=>{
      if(typeof section?.title!=='string'||!section.title.trim()||section.title.length>200||
        !Number.isInteger(section.count)||section.count<1||section.count>10000){
        throw new Error('Each section needs a title and a positive question count.');
      }
      const durationSeconds = section.durationSeconds;
      if (durationSeconds !== undefined && !validSeconds(durationSeconds)) throw new Error('Section duration must be 1 to 14400 whole seconds.');
      return {title:section.title.trim(),count:section.count,...(durationSeconds === undefined ? {} : {durationSeconds})};
    });
    if(sections.reduce((total,section)=>total+section.count,0)!==count)throw new Error('Section counts must cover every question exactly once.');
    return sections;
  }
  function retainedSections(quiz,questions){
    if(quiz?.sections&&quiz.questions.length===questions.length&&questions.every((q,i)=>q?.id===quiz.questions[i].id))return quiz.sections;
  }
  function sectionRange(exam){
    const start=exam.sections.slice(0,exam.sectionIndex).reduce((offset,item)=>offset+item.count,0);
    return {start,end:start+exam.sections[exam.sectionIndex].count};
  }
  const sectionMillis = minutes => Math.round(minutes * 60) * 1000;
  function examOptions(raw,count){
    if(raw?.sections!==undefined){
      if(raw.count!==count||!['auto','manual'].includes(raw.transition))throw new Error('Choose a valid section transition and question count.');
      const sections=sectionDefinitions(raw.sections,count);
      sections.forEach((section,i)=>{
        const minutes=raw.sections[i].minutes;
        const seconds = Math.round(minutes * 60);
        if (!validSeconds(seconds) || seconds / 60 !== minutes) throw new Error('Section duration must be 1 to 14400 whole seconds.');
        section.minutes=minutes;
      });
      return {sections,count,transition:raw.transition,minutes:sections.reduce((sum,section)=>sum+section.minutes,0)};
    }
    if(!raw||!Number.isInteger(raw.minutes)||raw.minutes<1||raw.minutes>240||
      !Number.isInteger(raw.count)||raw.count<1||raw.count>count)throw new Error('Choose a valid time limit and question count.');
    return {minutes:raw.minutes,count:raw.count};
  }
  function validateExam(raw,count,startedAt,finished){
    const result=examOptions(raw,count);
    if(result.sections){
      const {sectionIndex,waiting,deadlineAt}=raw;
      if(!Number.isInteger(sectionIndex)||sectionIndex<0||sectionIndex>=result.sections.length||typeof waiting!=='boolean'||raw.minutes!==result.minutes||
        (waiting?(result.transition!=='manual'||sectionIndex===0||deadlineAt!==null):
          !Number.isSafeInteger(deadlineAt)||deadlineAt<0||!Number.isFinite(new Date(deadlineAt).getTime()))||
        (finished&&(sectionIndex!==result.sections.length-1||waiting||typeof raw.expired!=='boolean'))){
        throw new Error('Backup contains invalid section exam settings.');
      }
      const sectionStart=deadlineAt-sectionMillis(result.sections[sectionIndex].minutes);
      if(!finished&&!waiting&&(sectionStart<Date.parse(startedAt)||(sectionIndex===0&&sectionStart!==Date.parse(startedAt)))){
        throw new Error('Backup contains invalid section timing.');
      }
      return {...result,sectionIndex,waiting,deadlineAt,...(finished?{expired:raw.expired}:{})};
    }
    if(result.count!==count||!Number.isSafeInteger(raw.deadlineAt)||
      (finished?typeof raw.expired!=='boolean':raw.deadlineAt!==Date.parse(startedAt)+result.minutes*60000)){
      throw new Error('Backup contains invalid exam settings.');
    }
    return {...result,deadlineAt:raw.deadlineAt,...(finished?{expired:raw.expired}:{})};
  }
  function validateMix(raw,count,quizId){
    if(!raw||raw.combined!==undefined&&typeof raw.combined!=='boolean'||typeof raw.courseId!=='string'||!raw.courseId||quizId!==mixId(raw.courseId)||count>(raw.combined===true?10000:mixLimit)||
      !Array.isArray(raw.quizIds)||raw.quizIds.length!==count||Array.from(raw.quizIds).some(id=>typeof id!=='string'||!id)){
      throw new Error('Backup contains invalid mixed quiz sources.');
    }
    return {courseId:raw.courseId,quizIds:[...raw.quizIds],...(raw.combined===true?{combined:true}:{})};
  }
  function mixPlan(data,courseId,unitIds,count){
    const course=data.courses.find(course=>course.id===courseId);
    if(!course||!Array.isArray(unitIds)||!unitIds.length||new Set(unitIds).size!==unitIds.length||
      Array.from(unitIds).some(id=>!course.units.some(unit=>unit.id===id))||!Number.isInteger(count)||count<1||count>mixLimit){
      throw new Error('Choose units and a valid number of questions.');
    }
    const candidates=new Map(),sourceIds=new Set();
    for(const unit of course.units){
      if(!unitIds.includes(unit.id))continue;
      for(const quiz of unit.quizzes){
        sourceIds.add(quiz.id);
        for(const q of quiz.questions){
          const key=identity.signature(q);
          if(!candidates.has(key))candidates.set(key,{q,quiz});
        }
      }
    }
    const latest=new Map();
    for(const attempt of data.attempts){
      if(!attempt.mixed&&!sourceIds.has(attempt.quizId))continue;
      const time=Date.parse(attempt.completedAt);
      attempt.questions.forEach((q,index)=>{
        if(!answered(attempt,index)||!sourceIds.has(origin(attempt,index)))return;
        const key=identity.signature(q);
        if(candidates.has(key)&&(!latest.has(key)||latest.get(key).time<=time)){
          latest.set(key,{time,correct:questions.resultCorrect(attempt,index,q)});
        }
      });
    }
    const groups={missed:[],fresh:[],other:[]};
    for(const [key,item] of candidates){
      const previous=latest.get(key);
      groups[!previous?'fresh':previous.correct?'other':'missed'].push({...item,time:previous?.time});
    }
    groups.missed.sort((a,b)=>b.time-a.time);
    groups.other.sort((a,b)=>a.time-b.time);
    const selected=[],counts={missed:0,fresh:0,other:0};
    while(selected.length<count&&selected.length<candidates.size){
      const preferred=counts.missed<=counts.fresh?'missed':'fresh';
      const group=[preferred,preferred==='missed'?'fresh':'missed','other'].find(key=>counts[key]<groups[key].length);
      selected.push(groups[group][counts[group]++]);
    }
    return {selected,counts,available:candidates.size};
  }
  function mixQuiz(courseId,title,selected){
    return {id:mixId(courseId),title,questions:selected.map(({q,quiz})=>aids.capture(q,quiz)),
      mixed:{courseId,quizIds:selected.map(({quiz})=>quiz.id)}};
  }
  return {mixLimit,mixLabels,confidence,mixId,answered,origin,confidenceMarks,titleDuration,sectionMillis,sectionDefinitions,retainedSections,sectionRange,examOptions,validateExam,validateMix,mixPlan,mixQuiz};
});

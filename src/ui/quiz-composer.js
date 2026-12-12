/* Shared preview and sampling rules for cross-course practice. */
(function(root,factory){
  const api=typeof module==='object'&&module.exports
    ?factory(require('./question-identity.js'),require('./question-types.js'))
    :factory(root.QuiznetQuestionIdentity,root.QuiznetQuestions);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.QuiznetComposer=api;
})(globalThis,(identity,questions)=>{
  const filters={all:'All questions',mistakes:'Incorrect answers',flagged:'Flagged questions',starred:'Starred questions',longest:'Longest time'};
  const distributions={random:'Across the bank',ranges:'By question ranges',sections:'By imported groups'};
  function banks(data){
    return data.courses.flatMap(course=>course.units.flatMap(unit=>unit.quizzes.map(quiz=>({course,unit,quiz}))));
  }
  function signals(data){
    const result=new Map();
    function entry(quizId,q){
      if (!result.has(quizId)) result.set(quizId,new Map());
      const bank = result.get(quizId), key = identity.signature(q);
      if (!bank.has(key)) bank.set(key,{flagged:false,time:0,latest:-Infinity,incorrect:false});
      return bank.get(key);
    }
    for(const attempt of data.attempts){
      const flags=new Set(attempt.flaggedIndices||[]),completed=Date.parse(attempt.completedAt);
      attempt.questions.forEach((q,index)=>{
        const state=entry(attempt.mixed?.quizIds[index]||attempt.quizId,q);
        state.flagged ||= flags.has(index);
        state.time=Math.max(state.time,attempt.questionTimesMs?.[index]||0);
        if(attempt.answers[index]!==null&&completed>=state.latest){
          state.latest=completed;
          state.incorrect=!questions.resultCorrect(attempt,index,q);
        }
      });
    }
    const byId=new Map(banks(data).map(({quiz})=>[quiz.id,quiz]));
    for(const session of [data.activeSession,...(data.pausedSessions||[])].filter(Boolean)){
      const snapshot=session.mixedQuestions||data.attempts.find(a=>a.id===session.sourceAttemptId)?.questions||byId.get(session.quizId)?.questions||[];
      const flags=new Set(session.flaggedQuestionIds);
      const positions=new Map(session.questionIds.map((id,index)=>[id,index]));
      for(const q of snapshot){
        const index=positions.get(q.id);
        if(index===undefined)continue;
        const state=entry(session.mixed?.quizIds[index]||session.quizId,q);
        state.flagged ||= flags.has(q.id);
        state.time=Math.max(state.time,session.timing?.questionMs?.[q.id]||0);
      }
    }
    const starred=new Set((data.savedQuestions?.items||[]).map(item=>identity.signature(item.question)));
    return {get(quizId,q) {
      const key = identity.signature(q);
      return {...result.get(quizId)?.get(key),starred:starred.has(key)};
    }};
  }
  function integer(value,min,max){return Number.isInteger(value)&&value>=min&&value<=max;}
  const noSignals={get:()=>({})};
  function inspect(data,source,history){
    const bank=banks(data).find(({quiz})=>quiz.id===source?.quizId);
    if(!bank||!Object.hasOwn(filters,source.filter)||!Object.hasOwn(distributions,source.distribution))throw new Error('Choose an available bank and a selection method.');
    const {quiz}=bank;
    history??=source.filter==='all'?noSignals:signals(data);
    const items=quiz.questions.map((q,index)=>({q,quiz,index,...history.get(quiz.id,q)}));
    const eligible=items.filter(item=>source.filter==='all'||source.filter==='mistakes'&&item.incorrect||source.filter==='flagged'&&item.flagged||source.filter==='starred'&&item.starred||source.filter==='longest'&&item.time>0);
    const allowed=new Set(eligible.map(item=>item.index));
    let buckets;
    if(source.distribution==='ranges'){
      if(!integer(source.blockSize,1,10000)||!integer(source.take,1,source.blockSize))throw new Error('Enter a valid range size and questions per range.');
      buckets=[];
      for(let start=0;start<items.length;start+=source.blockSize){
        const end=Math.min(start+source.blockSize,items.length);
        buckets.push({title:(start+1)+'–'+end,items:items.slice(start,end).filter(item=>allowed.has(item.index)),limit:source.take});
      }
    }else if(source.distribution==='sections'){
      if(!quiz.sections?.length)throw new Error('This bank has no imported groups.');
      if(!Array.isArray(source.groupCounts)||source.groupCounts.length!==quiz.sections.length||source.groupCounts.some(value=>!integer(value,0,10000)))throw new Error('Set the number of questions for each group.');
      let start=0;
      buckets=quiz.sections.map((section,index)=>{
        const group={title:section.title,items:items.slice(start,start+section.count).filter(item=>allowed.has(item.index)),limit:source.groupCounts[index]};
        start+=section.count;
        if(group.limit>group.items.length)throw new Error('A group has fewer matching questions than requested.');
        return group;
      });
    }else buckets=[{title:quiz.title,items:eligible,limit:eligible.length}];
    const capacity=buckets.reduce((total,bucket)=>total+Math.min(bucket.limit,bucket.items.length),0);
    return {...bank,eligible:eligible.length,capacity,buckets};
  }
  function shuffled(items,random){
    const result=[...items];
    for(let i=result.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[result[i],result[j]]=[result[j],result[i]];}
    return result;
  }
  function plan(data,sources,{sample=true,random=Math.random}={}){
    if(!Array.isArray(sources)||!sources.length||sources.length>10000||new Set(sources.map(source=>source?.quizId)).size!==sources.length)throw new Error('Select each bank once.');
    const history=sources.some(source=>source?.filter!=='all')?signals(data):noSignals,rows=sources.map(source=>{
      const row=inspect(data,source,history);
      if(!integer(source.count,1,10000)||source.count>row.capacity)throw new Error('A bank has fewer matching questions than requested.');
      if(source.distribution==='sections'&&source.count!==row.capacity)throw new Error('The bank count must match its group counts.');
      return {...row,count:source.count};
    });
    const total=rows.reduce((sum,row)=>sum+row.count,0);
    if(total>10000)throw new Error('A combined quiz can contain up to 10,000 questions.');
    if(!sample)return {total,rows};
    const selected=[];
    rows.forEach((row,index)=>{
      const source=sources[index];
      const buckets=row.buckets.map(bucket=>{
        const items=source.filter==='longest'?[...bucket.items].sort((a,b)=>b.time-a.time||a.index-b.index):shuffled(bucket.items,random);
        return items.slice(0,bucket.limit);
      }).filter(bucket=>bucket.length);
      // Round-robin sampling spreads a reduced count across the source ranges.
      const order=source.distribution==='ranges'?shuffled(buckets,random):buckets;
      let count=0;
      for(let offset=0;count<row.count;offset++){
        for(const bucket of order){if(bucket[offset]&&count<row.count){selected.push(bucket[offset]);count++;}}
      }
    });
    return {total,rows,selected};
  }
  return {filters,distributions,banks,signals,inspect,plan};
});

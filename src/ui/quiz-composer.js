/* Shared preview and sampling rules for cross-course practice. */
(function(root,factory){
  const api=typeof module==='object'&&module.exports
    ?factory(require('./question-identity.js'),require('./question-types.js'),require('./library-access.js'))
    :factory(root.QuiznetQuestionIdentity,root.QuiznetQuestions,root.QuiznetLibrary);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.QuiznetComposer=api;
})(globalThis,(identity,questions,library)=>{
  const filters={all:'All questions',mistakes:'Incorrect answers',flagged:'Flagged questions',starred:'Starred questions',longest:'Longest time'};
  const filterOrder=Object.keys(filters);
  function selectedFilters(source){
    const keys=source?.filters??[source?.filter];
    if(!Array.isArray(keys)||!keys.length||keys.some(key=>typeof key!=='string'||!Object.hasOwn(filters,key))||keys.includes('all')&&keys.length!==1)throw new Error('Choose an available bank and a selection method.');
    return filterOrder.filter(key=>keys.includes(key));
  }
  function matches(item,key){
    return key==='all'||key==='mistakes'&&item.incorrect||key==='flagged'&&item.flagged||key==='starred'&&item.starred||key==='longest'&&item.slow;
  }
  const distributions={random:'Across the bank',ranges:'By question ranges',sections:'By imported groups'};
  const {banks}=library;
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
  function bankItems(quiz,history){
    const items=quiz.questions.map((q,index)=>({q,quiz,index,...history.get(quiz.id,q)}));
    const timed=items.filter(item=>Number.isFinite(item.time)&&item.time>0)
      .sort((a,b)=>b.time-a.time||a.index-b.index);
    // Match Results: the slowest fifth of observed questions, rounded up, at most five.
    for(const item of timed.slice(0,Math.min(5,Math.ceil(timed.length*.2))))item.slow=true;
    return items;
  }
  function filterCounts(items){
    const counts=Object.fromEntries(filterOrder.map(key=>[key,0]));
    for(const item of items)for(const key of filterOrder)if(matches(item,key))counts[key]++;
    return counts;
  }
  function inspect(data,source,history){
    const bank=library.findQuiz(data,source?.quizId);
    if(!bank||!Object.hasOwn(distributions,source.distribution))throw new Error('Choose an available bank and a selection method.');
    const {quiz}=bank;
    const keys=selectedFilters(source);
    history??=keys[0]==='all'?noSignals:signals(data);
    const items=bankItems(quiz,history);
    const eligible=items.filter(item=>keys.some(key=>matches(item,key)));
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
    return {...bank,filters:keys,eligible:eligible.length,capacity,buckets};
  }
  function shuffled(items,random){
    const result=[...items];
    for(let i=result.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[result[i],result[j]]=[result[j],result[i]];}
    return result;
  }
  function sampleBucket(bucket,keys,random){
    const queues=keys.map(key=>{
      const items=bucket.items.filter(item=>matches(item,key));
      return key==='longest'?items.sort((a,b)=>b.time-a.time||a.index-b.index):shuffled(items,random);
    });
    if(queues.length===1)return queues[0].slice(0,bucket.limit);
    const seen=new Set(),result=[],offsets=queues.map(()=>0);
    // Alternate categories when capped, without counting overlapping candidates twice.
    while(result.length<bucket.limit&&result.length<bucket.items.length){
      for(let i=0;i<queues.length&&result.length<bucket.limit;i++){
        const queue=queues[i];
        while(offsets[i]<queue.length&&seen.has(queue[offsets[i]].index))offsets[i]++;
        if(offsets[i]<queue.length){const item=queue[offsets[i]++];seen.add(item.index);result.push(item);}
      }
    }
    return result;
  }
  function plan(data,sources,{sample=true,random=Math.random}={}){
    if(!Array.isArray(sources)||!sources.length||sources.length>10000||new Set(sources.map(source=>source?.quizId)).size!==sources.length)throw new Error('Select each bank once.');
    const history=sources.some(source=>selectedFilters(source)[0]!=='all')?signals(data):noSignals,rows=sources.map(source=>{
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
      const buckets=row.buckets.map(bucket=>sampleBucket(bucket,row.filters,random)).filter(bucket=>bucket.length);
      // Round-robin sampling spreads a reduced count across the source ranges.
      const order=source.distribution==='ranges'?shuffled(buckets,random):buckets;
      let count=0;
      for(let offset=0;count<row.count;offset++){
        for(const bucket of order){if(bucket[offset]&&count<row.count){selected.push(bucket[offset]);count++;}}
      }
    });
    return {total,rows,selected};
  }
  return {filters,selectedFilters,distributions,banks,signals,bankItems,filterCounts,inspect,plan};
});

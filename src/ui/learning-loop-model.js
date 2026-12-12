/* Read-only Learning Loop views. FSRS scheduling runs in the main process. */
(function(root,factory){
  const api=typeof module==='object'&&module.exports?factory(require('./question-identity.js')):factory(root.QuiznetQuestionIdentity);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.QuiznetLearningLoop=api;
})(globalThis,identity=>{
  const settings=()=>({retention:0.9,newLimit:10,reviewLimit:30,slowSeconds:60,timeInfluence:true,confidenceInfluence:true,shuffle:true,retryMinutes:2,retryGap:3,retryLimit:2,maximumInterval:36500});
  const courseSettings=()=>({mode:'off',priority:3,graduateReviews:3,graduateDays:14});
  const defaults=()=>({version:1,algorithm:'FSRS-6',engine:'ts-fsrs@5.2.3',settings:settings(),courses:[],cards:[],days:[],receipts:[],sequence:0,migratedDaily:false});
  const dayKey=value=>{const date=new Date(value);return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;};
  const catalog=data=>data.courses.flatMap(course=>course.units.flatMap(unit=>unit.quizzes.flatMap(quiz=>quiz.questions.map(question=>({course,unit,quiz,question,signature:identity.signature(question)})))));
  function summary(data,now=Date.now()){
    const state=data.learningLoop||defaults(),today=dayKey(now),day=state.days.find(entry=>entry.date===today)||{new:0,reviews:0};
    const enrolled=new Map(state.courses.map(entry=>[entry.courseId,entry]));
    const indexed=new Map();
    const rows=data.courses.map(course=>({course,config:enrolled.get(course.id)||{courseId:course.id,...courseSettings()},due:[],fresh:[],graduated:0,nextDue:null,todayReviews:0,lastStudied:0}));
    const byCourse=new Map(rows.map(row=>[row.course.id,row]));
    for(const card of state.cards){
      if (!indexed.has(card.quizId)) indexed.set(card.quizId,new Map());
      indexed.get(card.quizId).set(card.signature,card);
      const row=byCourse.get(card.courseId);
      if(!row)continue;
      if(card.lastDay===today)row.todayReviews+=card.reviewsToday;
      row.lastStudied=Math.max(row.lastStudied,Date.parse(card.fsrs.last_review)||0);
    }
    const items=catalog({...data,courses:data.courses.filter(course=>enrolled.get(course.id)?.mode&&enrolled.get(course.id).mode!=='off')});
    const reservedKeys=new Set();
    let liveKeys;
    let reservedNew=0,reservedReviews=0;
    for(const session of [data.activeSession,...(data.pausedSessions||[])]){
      if(!session?.practice?.learningLoop)continue;
      liveKeys??=new Set(items.map(item=>JSON.stringify([item.quiz.id,item.signature])));
      const checked=new Set([...(session.checkedQuestionIds||[]),...(session.loopProcessed||[])]);
      const snapshots=new Map((session.mixedQuestions||[]).map(question=>[question.id,question]));
      for(const [index,id] of session.questionIds.entries()){
        if(checked.has(id))continue;
        const quizId=session.mixed?.quizIds[index]||session.quizId;
        const question=snapshots.get(id)||items.find(item=>item.quiz.id===quizId&&item.question.id===id)?.question;
        if(!question)continue;
        const signature=identity.signature(question);
        const key=JSON.stringify([quizId,signature]);
        if(!liveKeys.has(key))continue;
        reservedKeys.add(key);reservedReviews++;
        if(!indexed.get(quizId)?.has(signature))reservedNew++;
      }
    }
    for(const item of items){
      const row=byCourse.get(item.course.id);
      if(row.config.mode==='off')continue;
      const card=indexed.get(item.quiz.id)?.get(item.signature);
      if(!card){row.fresh.push(item);continue;}
      if(card.graduated&&row.config.mode==='temporary'){row.graduated++;continue;}
      const due=Math.max(Date.parse(card.fsrs.due),card.availableAt||0);
      if(due<=now&&(card.lastDay!==today||card.reviewsToday<state.settings.retryLimit+1))row.due.push({...item,card,due});
      else row.nextDue=row.nextDue===null?due:Math.min(row.nextDue,due);
    }
    for(const row of rows)row.due.sort((a,b)=>a.due-b.due);
    return {state,rows,day,reservedKeys,reservedNew,reservedReviews,newRemaining:Math.max(0,state.settings.newLimit-day.new-reservedNew),reviewRemaining:Math.max(0,state.settings.reviewLimit-day.reviews-reservedReviews),due:rows.reduce((n,row)=>n+row.due.length,0),fresh:rows.reduce((n,row)=>n+row.fresh.length,0)};
  }
  function batch(data,now=Date.now(),courseId,quizIds,info=summary(data,now)){
    const scope=quizIds?new Set(quizIds):null;
    const available=item=>(!scope||scope.has(item.quiz.id))&&
      (!info.reservedKeys.size||!info.reservedKeys.has(JSON.stringify([item.quiz.id,item.signature])));
    const rows=info.rows.filter(row=>row.config.mode!=='off'&&(!courseId||row.course.id===courseId)).map(row=>({...row,due:row.due.filter(available),fresh:row.fresh.filter(available)})).sort((a,b)=>a.todayReviews/a.config.priority-b.todayReviews/b.config.priority||a.lastStudied-b.lastStudied||b.config.priority-a.config.priority);
    const result=[],deferred=rows.flatMap(row=>row.due.filter(item=>item.card.afterSequence>info.state.sequence));
    function take(queues,limit){
      const rounds=Math.max(0,...queues.map(queue=>queue.length));
      for(let round=0;round<rounds&&limit>0&&result.length<20;round++){
        for(const queue of queues){
          if(limit===0||result.length>=20)break;
          const item=queue[round];
          if(item){result.push(item);limit--;}
        }
      }
    }
    take(rows.map(row=>row.due.filter(item=>item.card.afterSequence<=info.state.sequence)),info.reviewRemaining);
    take(rows.map(row=>row.fresh),Math.min(info.newRemaining,info.reviewRemaining-result.length,Math.max(0,100000-info.state.cards.length-info.reservedNew)));
    // A solitary failed question is eligible only after its time cooldown, when
    // no due or permitted new alternative exists. Daily retry bounds still apply.
    if(!result.length&&info.reviewRemaining>0&&deferred.length)result.push(deferred[0]);
    return result;
  }
  return {settings,courseSettings,defaults,dayKey,catalog,summary,batch};
});

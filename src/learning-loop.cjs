const {createHash}=require('node:crypto');
const {fsrs,createEmptyCard,Rating}=require('ts-fsrs');
const model=require('./ui/learning-loop-model.js');
const questions=require('./ui/question-types.js');
const identity=require('./ui/question-identity.js');
const practice=require('./ui/practice.js');
const digest=value=>createHash('sha256').update(value).digest('hex');
const integer=(value,min,max)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const validDate=value=>typeof value==='string'&&Number.isFinite(Date.parse(value));
function validateSettings(raw){
  const value={...model.settings(),...raw};
  if(!Number.isFinite(value.retention)||value.retention<0.8||value.retention>0.97||!integer(value.newLimit,0,100)||!integer(value.reviewLimit,1,500)||!integer(value.slowSeconds,5,600)||!integer(value.retryMinutes,1,60)||!integer(value.retryGap,1,20)||!integer(value.retryLimit,0,5)||!integer(value.maximumInterval,30,36500)||['timeInfluence','confidenceInfluence','shuffle'].some(key=>typeof value[key]!=='boolean'))throw new Error('Choose valid Learning Loop settings.');
  return Object.fromEntries(Object.keys(model.settings()).map(key=>[key,value[key]]));
}
function validateCourse(raw){
  const value={...model.courseSettings(),...raw};
  if(typeof value.courseId!=='string'||!value.courseId||!['off','long-term','temporary'].includes(value.mode)||!integer(value.priority,1,5)||!integer(value.graduateReviews,2,20)||!integer(value.graduateDays,1,365))throw new Error('Choose valid course learning settings.');
  return {courseId:value.courseId,mode:value.mode,priority:value.priority,graduateReviews:value.graduateReviews,graduateDays:value.graduateDays};
}
function validate(raw){
  const fail=()=>{throw new Error('Invalid Learning Loop backup.');};
  if(!raw||raw.version!==1||raw.algorithm!=='FSRS-6'||raw.engine!=='ts-fsrs@5.2.3'||!Array.isArray(raw.courses)||!Array.isArray(raw.cards)||raw.cards.length>100000||!Array.isArray(raw.days)||raw.days.length>366||!Array.isArray(raw.receipts)||raw.receipts.length>10000||!integer(raw.sequence,0,Number.MAX_SAFE_INTEGER)||typeof raw.migratedDaily!=='boolean')fail();
  const state=structuredClone(raw);
  state.settings=validateSettings(raw.settings);state.courses=raw.courses.map(validateCourse);
  if(new Set(state.courses.map(course=>course.courseId)).size!==state.courses.length)fail();
  const keys=new Set();
  for(const entry of state.cards){
    const card=entry.fsrs;
    if(!entry||!card||typeof entry.key!=='string'||!/^[a-f0-9]{64}$/.test(entry.key)||keys.has(entry.key)||['courseId','quizId','questionId','signature'].some(key=>typeof entry[key]!=='string'||!entry[key])||entry.key!==digest(JSON.stringify([entry.quizId,entry.signature]))||!validDate(card.due)||card.last_review!==undefined&&!validDate(card.last_review)||!Number.isFinite(card.stability)||card.stability<0||!Number.isFinite(card.difficulty)||card.difficulty<0||card.difficulty>10||!integer(card.state,0,3)||['reps','lapses','learning_steps','elapsed_days','scheduled_days'].some(key=>!Number.isFinite(card[key])||card[key]<0)||!integer(entry.availableAt,0,8640000000000000)||!integer(entry.afterSequence,0,Number.MAX_SAFE_INTEGER)||!integer(entry.strongReviews,0,Number.MAX_SAFE_INTEGER)||!integer(entry.reviewsToday,0,Number.MAX_SAFE_INTEGER)||typeof entry.lastDay!=='string'||typeof entry.graduated!=='boolean'||!integer(entry.rating,0,4)||entry.strongDay!==undefined&&typeof entry.strongDay!=='string')fail();
    keys.add(entry.key);
  }
  const days=new Set();
  for(const day of state.days){if(!day||!/^\d{4}-\d{2}-\d{2}$/.test(day.date)||days.has(day.date)||!integer(day.new,0,Number.MAX_SAFE_INTEGER)||!integer(day.reviews,0,Number.MAX_SAFE_INTEGER))fail();days.add(day.date);}
  if(state.receipts.some(key=>typeof key!=='string'||key.length>300)||new Set(state.receipts).size!==state.receipts.length)fail();
  return state;
}
function grade(correct,{milliseconds,confidence,flagged,question},settings,previous,now){
  if(!correct)return Rating.Again;
  const measured=Number.isFinite(milliseconds)&&milliseconds>=1500&&milliseconds<=600000;
  const uncertain=settings.confidenceInfluence&&(['guess','unsure'].includes(confidence)||flagged);
  const slow=settings.timeInfluence&&measured&&milliseconds>settings.slowSeconds*1000;
  const guess=settings.timeInfluence&&questions.isChoice(question)&&Number.isFinite(milliseconds)&&milliseconds>0&&milliseconds<1500;
  if(uncertain||slow||guess)return Rating.Hard;
  const spaced=previous?.fsrs.last_review&&now-Date.parse(previous.fsrs.last_review)>=86400000;
  if(spaced&&previous.strongReviews>=2&&confidence==='sure'&&settings.confidenceInfluence&&measured&&milliseconds<=settings.slowSeconds*500)return Rating.Easy;
  return Rating.Good;
}
function sourceCourses(data,quizIds){
  const enabled=new Set((data.learningLoop?.courses||[]).filter(course=>course.mode!=='off').map(course=>course.courseId));
  const sources=new Map();
  if(!enabled.size)return sources;
  for(const course of data.courses){
    if(!enabled.has(course.id))continue;
    for(const unit of course.units)for(const quiz of unit.quizzes){
      if(quizIds.has(quiz.id))sources.set(quiz.id,{course,unit,quiz});
    }
  }
  return sources;
}
function recordingContext(data,observations){
  const byQuiz=new Map();
  for(const observation of observations){
    if(!byQuiz.has(observation.quizId))byQuiz.set(observation.quizId,[]);
    byQuiz.get(observation.quizId).push(observation);
  }
  const sources=sourceCourses(data,new Set(byQuiz.keys())),items=new Map(),keys=new Set();
  for(const [quizId,source] of sources){
    const wanted=byQuiz.get(quizId),byId=wanted.length>1?new Map(source.quiz.questions.map(question=>[question.id,question])):null;
    for(const observation of wanted){
      const signature=identity.signature(observation.question);
      let current=byId?byId.get(observation.question.id):source.quiz.questions.find(question=>question.id===observation.question.id);
      if(!current||identity.signature(current)!==signature)current=source.quiz.questions.find(question=>identity.signature(question)===signature);
      if(!current)continue;
      const lookup=JSON.stringify([quizId,signature]);
      items.set(lookup,{...source,question:current,signature});
      keys.add(digest(lookup));
    }
  }
  const cards=new Map();
  if(keys.size===1){
    const key=keys.values().next().value,entry=data.learningLoop.cards.find(card=>card.key===key);
    if(entry)cards.set(key,entry);
  }else if(keys.size>1){
    for(const card of data.learningLoop.cards)if(keys.has(card.key))cards.set(card.key,card);
  }
  const settings=data.learningLoop.settings;
  return {items,cards,engine:items.size?fsrs({request_retention:settings.retention,maximum_interval:settings.maximumInterval,enable_fuzz:false}):null};
}
function mayChange(data,action){
  const session=data.activeSession,state=data.learningLoop;
  if(!state||session?.practice?.feedback!=='instant'||!['answer','checkAnswer'].includes(action?.type)||session.loopProcessed?.includes(action.questionId))return false;
  const index=session.questionIds.indexOf(action.questionId);
  const quizId=session.mixed?.quizIds[index]||session.quizId;
  if(!sourceCourses(data,new Set([quizId])).size)return false;
  const question=practice.sessionQuiz(data,session)?.questions.find(question=>question.id===action.questionId);
  if(!question||action.type==='answer'&&!practice.autoCheck(session.practice,question))return false;
  if(state.cards.length>=100000){
    const key=digest(JSON.stringify([quizId,identity.signature(question)]));
    return state.cards.some(card=>card.key===key);
  }
  return true;
}
function copyForAction(data,action){
  const state=data.learningLoop,session=data.activeSession;
  const index=session.questionIds.indexOf(action.questionId),quizId=session.mixed?.quizIds[index]||session.quizId;
  const question=practice.sessionQuiz(data,session).questions.find(question=>question.id===action.questionId);
  const key=digest(JSON.stringify([quizId,identity.signature(question)]));
  const cards=[...state.cards],position=cards.findIndex(card=>card.key===key);
  if(position>=0)cards[position]=structuredClone(cards[position]);
  return {...state,cards,days:structuredClone(state.days)};
}
function record(data,observation,now,context){
  const state=data.learningLoop;
  if(!state)return false;
  context??=recordingContext(data,[observation]);
  const item=context.items.get(JSON.stringify([observation.quizId,identity.signature(observation.question)]));
  const config=item&&state.courses.find(course=>course.courseId===item.course.id);
  if(!item||!config||config.mode==='off')return false;
  const signature=item.signature,key=digest(JSON.stringify([item.quiz.id,signature]));
  let entry=context.cards.get(key);
  if(entry?.fsrs.last_review&&now<Date.parse(entry.fsrs.last_review))return false;
  const wasNew=!entry;
  const rating=grade(observation.correct,observation,state.settings,entry,now);
  if(!entry){
    if(state.cards.length>=100000)return false;
    entry={key,courseId:item.course.id,quizId:item.quiz.id,questionId:item.question.id,signature,fsrs:createEmptyCard(new Date(now)),availableAt:now,afterSequence:0,strongReviews:0,reviewsToday:0,lastDay:'',graduated:false,rating:0};
    state.cards.push(entry);context.cards.set(key,entry);
  }
  const next=context.engine.next(entry.fsrs,new Date(now),rating);
  entry.fsrs=JSON.parse(JSON.stringify(next.card));
  state.sequence++;
  const day=model.dayKey(now);
  if(observation.loopPractice){entry.reviewsToday=entry.lastDay===day?entry.reviewsToday+1:1;entry.lastDay=day;}
  entry.courseId=item.course.id;entry.questionId=item.question.id;entry.rating=rating;
  entry.availableAt=rating===Rating.Again?now+state.settings.retryMinutes*60000:Date.parse(entry.fsrs.due);
  entry.afterSequence=rating===Rating.Again?state.sequence+state.settings.retryGap:state.sequence;
  if(rating<=Rating.Hard){entry.strongReviews=0;entry.graduated=false;}
  else if(entry.strongDay!==day){entry.strongReviews++;entry.strongDay=day;}
  if(config.mode==='temporary'&&entry.strongReviews>=config.graduateReviews&&entry.fsrs.stability>=config.graduateDays)entry.graduated=true;
  if(config.mode==='long-term')entry.graduated=false;
  if(!observation.loopPractice)return true;
  let tally=state.days.find(value=>value.date===day);
  if(!tally){tally={date:day,new:0,reviews:0};state.days.push(tally);state.days=state.days.slice(-366);}
  tally.reviews++;if(wasNew)tally.new++;
  return true;
}
function ingestSession(data,session,quiz,indices,now){
  if(!data.learningLoop)return;
  const sourceIds=new Set(indices.map(index=>session.mixed?.quizIds[index]||session.quizId));
  const sources=sourceCourses(data,sourceIds);
  if(!sources.size)return;
  const processed=new Set(session.loopProcessed||[]);
  const byId=indices.length>1?new Map(quiz.questions.map(question=>[question.id,question])):null;
  const observations=[];
  for(const index of indices){
    const id=session.questionIds[index],quizId=session.mixed?.quizIds[index]||session.quizId;
    if(processed.has(id)||!sources.has(quizId))continue;
    const question=byId?byId.get(id):quiz.questions.find(question=>question.id===id),answer=session.answers[id];
    if(!question||!questions.validAnswer(question,answer))continue;
    observations.push({id,question,quizId,loopPractice:session.practice?.learningLoop===true,correct:questions.reviewedCorrect(question,answer,session.selfCorrectedIndices?.includes(index)),milliseconds:session.timing?.questionMs?.[id],confidence:session.confidence?.[index],flagged:session.flaggedQuestionIds?.includes(id)});
  }
  if(!observations.length)return;
  const context=recordingContext(data,observations);
  for(const observation of observations)if(record(data,observation,now,context))processed.add(observation.id);
  if(processed.size)session.loopProcessed=[...processed];
}
function detached(data,action){
  if(!data.learningLoop?.courses.some(course=>course.mode!=='off'))return null;
  let active,question,quizId;
  if(action.type==='reviewCheck'){
    active=data.dailyReview?.active;
    const source=sourceCourses(data,new Set([active?.quizId])).get(active?.quizId);
    question=source?.quiz.questions.find(item=>item.id===active?.questionId);quizId=source?.quiz.id;
  }else if(action.type==='savedCheck'||action.type==='mistakeCheck'){
    const state=action.type==='savedCheck'?data.savedQuestions:data.mistakeNotebook;
    active=state?.session;
    const items=state?.items||state?.entries;
    question=items?.find(item=>item.key===active?.keys[active.position])?.question;
    if(question){
      const signature=identity.signature(question);
      const matches=model.catalog(data).filter(item=>item.signature===signature);
      quizId=matches.find(item=>item.question.id===question.id)?.quiz.id;
      if(!quizId&&matches.length===1)quizId=matches[0].quiz.id;
    }
  }
  if(!active||!question||active.token!==action.token)return null;
  return {receipt:active.token,question,quizId,correct:questions.reviewedCorrect(question,active.answer,active.selfCorrected)};
}
function ingestDetached(data,observation,now){
  const state=data.learningLoop;
  if(!state||!observation||state.receipts.includes(observation.receipt))return;
  if(record(data,observation,now))state.receipts.push(observation.receipt);
  const activeTokens=new Set([data.dailyReview?.active?.token,data.savedQuestions?.session?.token,data.mistakeNotebook?.session?.token].filter(Boolean));
  state.receipts=state.receipts.filter(token=>activeTokens.has(token));
}
function mutate(data,action,now){
  const state=data.learningLoop||model.defaults();
  if(action.type==='loopSettings')state.settings=validateSettings(action.settings);
  else if(action.type==='loopCourse'){
    const config=validateCourse(action.config);
    if(!data.courses.some(course=>course.id===config.courseId))throw new Error('Course not found.');
    const index=state.courses.findIndex(course=>course.courseId===config.courseId);
    if(index<0)state.courses.push(config);else state.courses[index]=config;
  }else if(action.type==='loopMigrateDaily'){
    if(state.migratedDaily){data.learningLoop=state;return;}
    const selected=new Set(data.dailyReview?.quizIds||[]),legacy=new Map((data.dailyReview?.cards||[]).map(card=>[card.questionId,card]));
    for(const item of model.catalog(data)){
      if(!selected.has(item.quiz.id))continue;
      if(!state.courses.some(course=>course.courseId===item.course.id))state.courses.push({...model.courseSettings(),courseId:item.course.id,mode:'long-term'});
      const old=legacy.get(item.question.id),key=digest(JSON.stringify([item.quiz.id,item.signature]));
      if(!old||state.cards.some(card=>card.key===key))continue;
      if(state.cards.length>=100000)throw new Error('Learning Loop supports up to 100,000 scheduled questions.');
      state.cards.push({key,courseId:item.course.id,quizId:item.quiz.id,questionId:item.question.id,signature:item.signature,fsrs:JSON.parse(JSON.stringify(createEmptyCard(new Date(old.due)))),availableAt:old.due,afterSequence:0,strongReviews:0,reviewsToday:0,lastDay:'',graduated:false,rating:0,legacy:{...old}});
    }
    state.migratedDaily=true;
  }else throw new Error('Unknown Learning Loop action.');
  data.learningLoop=state;
}
module.exports={...model,validate,validateSettings,validateCourse,grade,record,ingestSession,detached,ingestDetached,mutate,mayChange,copyForAction};

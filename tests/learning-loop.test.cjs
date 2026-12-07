const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const core=require('../src/core.cjs');
const loop=require('../src/learning-loop.cjs');
const practice=require('../src/ui/practice.js');
const {Store}=require('../src/store.cjs');
const base=Date.parse('2026-12-07T12:00:00Z'),day=86400000;
function fixture(){
  const data=core.emptyLibrary();
  for(const course of ['Enabled','Excluded'])core.importPacks(data,core.parseImport(JSON.stringify({course,title:course+' bank',questions:[
    {prompt:course+' choice',options:['Right','Wrong','Other'],correctAnswer:0},
    {type:'multiple-answer',prompt:course+' multiple',options:['One','Wrong','Two'],correctAnswers:[0,2]},
    {prompt:course+' next',options:['Right','Wrong'],correctAnswer:0}
  ]})));
  const course=data.courses[0],quiz=course.units[0].quizzes[0];
  return {data,course,quiz};
}
function enable(data,course,mode='long-term',patch={}){core.mutate(data,{type:'loopCourse',config:{...loop.courseSettings(),courseId:course.id,mode,...patch}},base);}
function answer(data,question,correct=true,now=base+3000){core.mutate(data,{type:'answer',questionId:question.id,answer:question.type==='multiple-answer'?(correct?[2,0]:[0]):correct?0:1},now);}
function observe(data,quiz,patch={},now=base){return loop.record(data,{question:quiz.questions[0],quizId:quiz.id,correct:true,milliseconds:5000,confidence:'sure',...patch},now);}

test('courses are opt-in and viewing the dashboard never changes legacy data',()=>{
  const {data,course,quiz}=fixture(),before=structuredClone(data);
  assert.equal(loop.summary(data,base).fresh,0);assert.deepEqual(loop.batch(data,base),[]);
  assert.equal(observe(data,quiz),false);assert.deepEqual(data,before);
  enable(data,course);assert.equal(loop.summary(data,base).fresh,3);
});
test('actual FSRS distinguishes Again, Hard and fluent recall without changing correctness',()=>{
  const outcomes=[];
  for(const patch of [{correct:false},{confidence:'unsure'},{milliseconds:90000},{}]){
    const {data,course,quiz}=fixture();enable(data,course);observe(data,quiz,patch);
    outcomes.push(data.learningLoop.cards[0]);
    assert.deepEqual(core.validateLibrary(data),data);
  }
  assert.deepEqual(outcomes.map(card=>card.rating),[1,2,2,3]);
  assert.ok(outcomes[0].fsrs.stability<outcomes[3].fsrs.stability);
  assert.ok(outcomes[1].fsrs.difficulty>outcomes[3].fsrs.difficulty);
  assert.ok(Date.parse(outcomes[2].fsrs.due)<Date.parse(outcomes[3].fsrs.due));
});
test('missing time and confidence are neutral and suspect choice speed is conservative',()=>{
  const settings=loop.settings(),question=fixture().quiz.questions[0];
  assert.equal(loop.grade(true,{question},settings,null,base),3);
  assert.equal(loop.grade(true,{question,milliseconds:200},settings,null,base),2);
  assert.equal(loop.grade(true,{question,milliseconds:900000},settings,null,base),3);
  assert.equal(loop.grade(true,{question,flagged:true},settings,null,base),2);
  assert.equal(loop.grade(true,{question,milliseconds:90000,confidence:'unsure'},{...settings,timeInfluence:false,confidenceInfluence:false},null,base),3);
  assert.equal(loop.grade(false,{question,confidence:'sure'},settings,null,base),1);
});
test('a Test schedules only on submission and ignores duplicate persistence or resume',()=>{
  const {data,course,quiz}=fixture();enable(data,course);
  core.mutate(data,{type:'start',quizId:quiz.id,practice:{...practice.defaults}},base);
  quiz.questions.forEach((question,index)=>answer(data,question,true,base+(index+1)*3000));
  assert.equal(data.learningLoop.cards.length,0);
  core.mutate(data,{type:'pause'},base+10000);core.mutate(data,{type:'resume'},base+11000);
  core.mutate(data,{type:'finish'},base+12000);
  assert.equal(data.learningLoop.sequence,3);assert.equal(data.attempts[0].score,3);
  const restored=core.validateLibrary(JSON.parse(JSON.stringify(data)));
  assert.equal(restored.learningLoop.sequence,3);
  assert.throws(()=>core.mutate(restored,{type:'finish'},base+13000));
  assert.equal(restored.learningLoop.sequence,3);
});
test('instant feedback ingests each checked answer once through restart and final completion',()=>{
  const {data,course,quiz}=fixture();enable(data,course);
  core.mutate(data,{type:'start',quizId:quiz.id,practice:{...practice.defaults,feedback:'instant'}},base);
  answer(data,quiz.questions[0],false);
  assert.equal(data.learningLoop.sequence,1);
  const restored=core.validateLibrary(JSON.parse(JSON.stringify(data)));
  core.mutate(restored,{type:'checkAnswer',questionId:quiz.questions[0].id},base+4000);
  assert.equal(restored.learningLoop.sequence,1);
  for(const question of quiz.questions.slice(1)){
    answer(restored,question,true,base+5000);
    core.mutate(restored,{type:'checkAnswer',questionId:question.id},base+6000);
  }
  core.mutate(restored,{type:'finish'},base+7000);
  assert.equal(restored.learningLoop.sequence,3);
});
test('Learning Loop uses existing distinct answer shuffling and original multi-answer grading',()=>{
  const {data,course,quiz}=fixture();enable(data,course);
  const original=structuredClone(quiz.questions);
  const originalRandom=Math.random;
  Math.random=()=>0;
  try{core.mutate(data,{type:'startLoop'},base);}finally{Math.random=originalRandom;}
  const session=data.activeSession;
  assert.deepEqual(session.optionOrders[quiz.questions[1].id],[1,2,0]);
  assert.equal(session.practice.learningLoop,true);assert.equal(session.practice.trackConfidence,true);
  for(const question of session.mixedQuestions){
    assert.deepEqual([...session.optionOrders[question.id]].sort(),question.options.map((_,index)=>index));
    const index=session.questionIds.indexOf(question.id);
    core.mutate(data,{type:'position',position:index},base+2000);
    core.mutate(data,{type:'confidence',questionId:question.id,value:'unsure'},base+3000);
    answer(data,question,true,base+4000);
    core.mutate(data,{type:'checkAnswer',questionId:question.id},base+5000);
  }
  core.mutate(data,{type:'finish'},base+6000);
  assert.equal(data.attempts[0].score,3);
  assert.deepEqual(quiz.questions,original);
  assert.ok(data.learningLoop.cards.every(card=>card.rating===2));
  assert.deepEqual(core.validateLibrary(data),data);
});
test('timed Tests remain review-only, schedule skipped questions neutrally and submit once',()=>{
  const {data,course,quiz}=fixture();enable(data,course);
  core.mutate(data,{type:'start',quizId:quiz.id,exam:{count:3,minutes:1}},base);
  answer(data,quiz.questions[0],true);
  assert.equal(data.activeSession.practice.feedback,'review');
  assert.equal(data.activeSession.practice.trackConfidence,undefined);
  assert.equal(data.learningLoop.sequence,0);
  core.expireExams(data,base+61000);
  assert.equal(data.learningLoop.sequence,1);
  assert.equal(data.attempts[0].answers[1],null);
  core.expireExams(data,base+62000);assert.equal(data.learningLoop.sequence,1);
});
test('an excluded course never schedules from an ordinary attempt',()=>{
  const {data,course}=fixture();enable(data,course);
  const quiz=data.courses[1].units[0].quizzes[0];
  core.mutate(data,{type:'start',quizId:quiz.id},base);
  quiz.questions.forEach(question=>answer(data,question));core.mutate(data,{type:'finish'},base+5000);
  assert.equal(data.learningLoop.sequence,0);
});
test('legacy Daily Review migration preserves exact due dates, active answers and original history',()=>{
  const {data,quiz}=fixture();
  core.mutate(data,{type:'reviewSettings',quizIds:[quiz.id],limit:20},base);
  core.mutate(data,{type:'reviewBegin'},base);
  let token=data.dailyReview.active.token;
  core.mutate(data,{type:'reviewAnswer',token,answer:0},base);
  core.mutate(data,{type:'reviewCheck',token},base);
  core.mutate(data,{type:'reviewRate',token,rating:'good'},base);
  core.mutate(data,{type:'reviewBegin'},base);
  const legacy=structuredClone(data.dailyReview);
  core.mutate(data,{type:'loopMigrateDaily'},base+1000);
  assert.deepEqual(data.dailyReview,legacy);
  assert.equal(data.learningLoop.cards[0].availableAt,legacy.cards[0].due);
  assert.equal(data.learningLoop.cards[0].fsrs.reps,0);
  core.mutate(data,{type:'loopMigrateDaily'},base+2000);
  assert.equal(data.learningLoop.cards.length,1);
  assert.deepEqual(core.validateLibrary(data),data);
});
test('Daily Review checking feeds once and missing timing remains neutral',()=>{
  const {data,course,quiz}=fixture();enable(data,course);
  core.mutate(data,{type:'reviewSettings',quizIds:[quiz.id],limit:20},base);
  core.mutate(data,{type:'reviewBegin'},base);
  const token=data.dailyReview.active.token;
  core.mutate(data,{type:'reviewAnswer',token,answer:0},base+1000);
  core.mutate(data,{type:'reviewCheck',token},base+2000);
  core.mutate(data,{type:'reviewCheck',token},base+3000);
  assert.equal(data.learningLoop.sequence,1);assert.equal(data.learningLoop.cards[0].rating,3);
});
test('daily budgets bound Learning Loop without dropping observations from ordinary Tests',()=>{
  const {data,course,quiz}=fixture();enable(data,course);
  core.mutate(data,{type:'loopSettings',settings:{...loop.settings(),newLimit:1,reviewLimit:1}},base);
  assert.equal(loop.batch(data,base).length,1);
  core.mutate(data,{type:'start',quizId:quiz.id},base);
  quiz.questions.forEach(question=>answer(data,question));core.mutate(data,{type:'finish'},base+5000);
  assert.equal(data.learningLoop.sequence,3);assert.equal(loop.summary(data,base+day/4).day.reviews,0);assert.equal(loop.batch(data,base+day/4).length,1);
  assert.ok(loop.batch(data,base+day).length<=1);
});
test('a lapse returns temporary graduates to review while permanent courses stay enrolled',()=>{
  const {data,course,quiz}=fixture();enable(data,course,'temporary',{graduateReviews:2,graduateDays:1});
  observe(data,quiz,{},base);observe(data,quiz,{},base+day);observe(data,quiz,{},base+2*day);
  const card=data.learningLoop.cards[0];assert.equal(card.graduated,true);
  observe(data,quiz,{correct:false},base+3*day);
  assert.equal(card.graduated,false);assert.equal(card.rating,1);
  assert.ok(card.fsrs.lapses>0);assert.equal(card.strongReviews,0);
  enable(data,course,'long-term');observe(data,quiz,{},base+4*day);
  assert.equal(card.graduated,false);assert.equal(data.learningLoop.courses[0].mode,'long-term');
});
test('same-day repetition cannot graduate a temporary question',()=>{
  const {data,course,quiz}=fixture();enable(data,course,'temporary',{graduateReviews:2,graduateDays:1});
  for(let i=0;i<8;i++)observe(data,quiz,{},base+i*60000);
  assert.equal(data.learningLoop.cards[0].strongReviews,1);
  assert.equal(data.learningLoop.cards[0].graduated,false);
});
test('wrong questions wait for cooldown, with a bounded per-day retry budget',()=>{
  const {data,course,quiz}=fixture();enable(data,course);
  observe(data,quiz,{correct:false,loopPractice:true},base);
  assert.ok(!loop.batch(data,base+1000).some(item=>item.question.id===quiz.questions[0].id));
  const card=data.learningLoop.cards[0];
  for(let i=1;i<=data.learningLoop.settings.retryLimit;i++)observe(data,quiz,{correct:false,loopPractice:true},base+i*3600000);
  assert.ok(!loop.batch(data,base+5*3600000).some(item=>item.question.id===card.questionId));
});
test('malformed future versions, nonfinite FSRS state and invalid settings are rejected',()=>{
  const {data,course,quiz}=fixture();enable(data,course);observe(data,quiz);
  for(const change of [state=>state.version=2,state=>state.cards[0].fsrs.stability=NaN,state=>state.cards.push(state.cards[0]),state=>state.settings.retention=1,state=>state.courses[0].mode='forever']){
    const copy=structuredClone(data);change(copy.learningLoop);assert.throws(()=>core.validateLibrary(copy));
  }
});
test('SQLite stores scheduling with lightweight answers and rolls back failed persistence',async t=>{
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'quiznet-fsrs-'));
  t.after(()=>fs.rm(directory,{recursive:true,force:true}));
  const {data,course,quiz}=fixture();enable(data,course);
  const store=new Store(directory);await store.load(()=>data);
  await store.change(state=>core.mutate(state,{type:'start',quizId:quiz.id,practice:{...practice.defaults,feedback:'instant'}},base));
  const before=structuredClone(store.data),write=store.write;
  store.write=async()=>{throw new Error('Synthetic failed commit');};
  await assert.rejects(store.session({type:'answer',questionId:quiz.questions[0].id,answer:0},{now:base+3000}),/failed commit/);
  assert.deepEqual(store.data,before);store.write=write;
  await store.session({type:'answer',questionId:quiz.questions[0].id,answer:0},{now:base+4000});
  const reopened=new Store(directory);await reopened.load();
  assert.equal(reopened.data.learningLoop.sequence,1);
  await reopened.session({type:'checkAnswer',questionId:quiz.questions[0].id},{now:base+5000});
  assert.equal(reopened.data.learningLoop.sequence,1);
  await reopened.change(state=>core.mutate(state,{type:'discard'},base+6000));
  await reopened.change(state=>core.mutate(state,{type:'start',quizId:quiz.id,practice:{...practice.defaults,feedback:'instant'}},base+day));
  const existing=structuredClone(reopened.data),persist=reopened.write;
  reopened.write=async()=>{throw new Error('Synthetic existing-card commit failure');};
  await assert.rejects(reopened.session({type:'answer',questionId:quiz.questions[0].id,answer:1},{now:base+day+4000}),/existing-card commit failure/);
  assert.deepEqual(reopened.data,existing);reopened.write=persist;
  await reopened.session({type:'answer',questionId:quiz.questions[0].id,answer:1},{now:base+day+5000});
  assert.equal(reopened.data.learningLoop.cards[0].rating,1);
  assert.equal(reopened.data.learningLoop.sequence,2);
  await reopened.replace(JSON.parse(JSON.stringify(reopened.data)));
  const final=new Store(directory);await final.load();assert.deepEqual(final.data,reopened.data);
});

test('saved-question and mistake practice feed enabled sources once per token',()=>{
  const {data,course,quiz}=fixture();enable(data,course);
  core.mutate(data,{type:'start',quizId:quiz.id},base);
  for(const question of quiz.questions)answer(data,question,false,base+3000);
  core.mutate(data,{type:'finish'},base+4000);
  core.mutate(data,{type:'savedAdd',source:{source:'result',attemptId:data.attempts[0].id,questionIndex:0}},base+5000);
  core.mutate(data,{type:'savedStart',limit:10},base+6000);
  const savedToken=data.savedQuestions.session.token;
  core.mutate(data,{type:'savedAnswer',token:savedToken,answer:0},base+7000);
  core.mutate(data,{type:'savedCheck',token:savedToken},base+8000);
  const once=data.learningLoop.sequence;
  core.mutate(data,{type:'savedCheck',token:savedToken},base+9000);
  assert.equal(data.learningLoop.sequence,once);
  core.mutate(data,{type:'mistakeStart'},base+10000);
  const token=data.mistakeNotebook.session.token;
  const item=data.mistakeNotebook.entries.find(entry=>entry.key===data.mistakeNotebook.session.keys[data.mistakeNotebook.session.position]);
  core.mutate(data,{type:'mistakeAnswer',token,answer:item.question.type==='multiple-answer'?[0,2]:0},base+11000);
  core.mutate(data,{type:'mistakeCheck',token},base+12000);
  assert.equal(data.learningLoop.sequence,once+1);
  const restored=core.validateLibrary(JSON.parse(JSON.stringify(data)));
  core.mutate(restored,{type:'mistakeCheck',token},base+13000);
  assert.equal(restored.learningLoop.sequence,once+1);
});

test('FSRS retrievability declines over time and a later successful recall updates stability',()=>{
  const {data,course,quiz}=fixture();enable(data,course);
  observe(data,quiz,{},base);
  observe(data,quiz,{},base+day);
  const card=data.learningLoop.cards[0];
  const scheduler=require('ts-fsrs').fsrs({enable_fuzz:false});
  const soon=scheduler.get_retrievability(card.fsrs,new Date(base+2*day),false);
  const later=scheduler.get_retrievability(card.fsrs,new Date(base+20*day),false);
  assert.ok(soon>later);
  const prior=card.fsrs.stability;
  observe(data,quiz,{},base+20*day);
  assert.ok(card.fsrs.stability>prior);
  assert.equal(card.fsrs.last_review,new Date(base+20*day).toISOString());
});
test('turning time and confidence influence off retains correctness and stops indirect promotions',()=>{
  const {data,course,quiz}=fixture();enable(data,course);
  core.mutate(data,{type:'loopSettings',settings:{...loop.settings(),timeInfluence:false,confidenceInfluence:false}},base);
  observe(data,quiz,{milliseconds:200,confidence:'guess'},base);
  assert.equal(data.learningLoop.cards[0].rating,3);
});

test('new-question allocation rotates toward less recently studied enrolled courses',()=>{
  const {data,course,quiz}=fixture();enable(data,course);
  enable(data,data.courses[1],'long-term',{priority:1});
  observe(data,quiz,{},base);
  const next=loop.batch(data,base+1000);
  assert.equal(next[0].course.id,data.courses[1].id);
});

test('scheduler saturation never blocks a valid Test or Instant answer and existing cards still update',()=>{
  const {data,course,quiz}=fixture();enable(data,course);observe(data,quiz,{},base);
  const original=data.learningLoop.cards[0],crypto=require('node:crypto');
  data.learningLoop.cards=Array.from({length:100000},(_,index)=>{
    if(index===0)return original;
    const quizId='archived-'+index,signature='archived signature '+index;
    return {...original,quizId,signature,key:crypto.createHash('sha256').update(JSON.stringify([quizId,signature])).digest('hex')};
  });
  core.mutate(data,{type:'start',quizId:quiz.id},base+1000);
  quiz.questions.forEach(question=>answer(data,question,true,base+5000));
  core.mutate(data,{type:'finish'},base+10000);
  assert.equal(data.attempts[0].score,3);assert.equal(data.learningLoop.cards.length,100000);
  assert.equal(data.learningLoop.sequence,2);
  core.mutate(data,{type:'start',quizId:quiz.id,practice:{...practice.defaults,feedback:'instant'}},base+11000);
  answer(data,quiz.questions[2],false,base+12000);
  assert.equal(data.activeSession.answers[quiz.questions[2].id],1);
  assert.ok(data.activeSession.checkedQuestionIds.includes(quiz.questions[2].id));
  assert.equal(data.learningLoop.sequence,2);
  answer(data,quiz.questions[0],false,base+13000);
  assert.equal(data.learningLoop.sequence,3);assert.equal(original.rating,1);
  assert.equal(loop.batch(data,base+14000).length,0);
});
test('an excluded source does not inspect scheduler cards or unrelated question content',()=>{
  const {data,course}=fixture();enable(data,course);
  const quiz=data.courses[1].units[0].quizzes[0],cards=data.learningLoop.cards;
  Object.defineProperty(data.learningLoop,'cards',{configurable:true,get(){throw new Error('Off course scanned scheduler cards');}});
  try{
    core.mutate(data,{type:'start',quizId:quiz.id,practice:{...practice.defaults,feedback:'instant'}},base);
    assert.equal(loop.mayChange(data,{type:'answer',questionId:quiz.questions[0].id,answer:0}),false);
    quiz.questions.forEach(question=>answer(data,question,true,base+1000));
    for(const question of quiz.questions)core.mutate(data,{type:'checkAnswer',questionId:question.id},base+2000);
    core.mutate(data,{type:'finish'},base+3000);
    assert.equal(data.attempts[0].score,3);
  }finally{Object.defineProperty(data.learningLoop,'cards',{configurable:true,writable:true,value:cards});}
  const unrelated=data.courses[1].units[0].quizzes[0].questions[0],prompt=unrelated.prompt;
  Object.defineProperty(unrelated,'prompt',{configurable:true,get(){throw new Error('Scanned unrelated question content');}});
  try{assert.equal(observe(data,data.courses[0].units[0].quizzes[0],{},base+4000),true);}
  finally{Object.defineProperty(unrelated,'prompt',{configurable:true,writable:true,value:prompt});}
});
test('a gap-blocked head cannot hide a later eligible due question',()=>{
  const {data,course,quiz}=fixture();enable(data,course);
  observe(data,quiz,{correct:false},base);
  loop.record(data,{question:quiz.questions[1],quizId:quiz.id,correct:true},base+1000);
  const [blocked,eligible]=data.learningLoop.cards;
  blocked.fsrs.due=new Date(base).toISOString();blocked.availableAt=base;blocked.afterSequence=100;
  eligible.fsrs.due=new Date(base+1000).toISOString();eligible.availableAt=base;eligible.afterSequence=0;
  const batch=loop.batch(data,base+2000);
  assert.equal(batch[0].question.id,quiz.questions[1].id);
  assert.ok(!batch.some(item=>item.question.id===quiz.questions[0].id));
});
test('fresh alternatives take precedence over a failed retry and a lone card has a bounded fallback',()=>{
  const {data,course,quiz}=fixture();enable(data,course);
  observe(data,quiz,{correct:false},base);
  const due=base+data.learningLoop.settings.retryMinutes*60000+1;
  const first=loop.batch(data,due);
  assert.ok(first.length>0);assert.ok(first.every(item=>item.question.id!==quiz.questions[0].id));
  quiz.questions=quiz.questions.slice(0,1);
  assert.equal(loop.batch(data,base+1000).length,0);
  assert.equal(loop.batch(data,due)[0].question.id,quiz.questions[0].id);
});
test('zero and undefined time are neutral and disabling confidence also disables flag influence',()=>{
  const question=fixture().quiz.questions[0],settings=loop.settings();
  assert.equal(loop.grade(true,{question,milliseconds:0},settings,null,base),3);
  assert.equal(loop.grade(true,{question,milliseconds:undefined},settings,null,base),3);
  assert.equal(loop.grade(true,{question,flagged:true},{...settings,confidenceInfluence:false},null,base),3);
});
test('normal observations do not consume Loop budgets, while Loop practice respects them',()=>{
  const {data,course,quiz}=fixture();enable(data,course);
  core.mutate(data,{type:'loopSettings',settings:{...loop.settings(),newLimit:2,reviewLimit:2}},base);
  observe(data,quiz,{},base);
  assert.equal(loop.summary(data,base).day.reviews,0);
  assert.equal(loop.batch(data,base).length,2);
  core.mutate(data,{type:'startLoop'},base+1000);
  const selected=practice.sessionQuiz(data,data.activeSession);
  for(const question of selected.questions){
    answer(data,question,true,base+3000);
    core.mutate(data,{type:'checkAnswer',questionId:question.id},base+4000);
  }
  core.mutate(data,{type:'finish'},base+5000);
  assert.equal(loop.summary(data,base+6000).day.reviews,2);
  assert.equal(loop.batch(data,base+3600000).length,0);
  assert.equal(loop.batch(data,base+day).length,2);
});

test('unfinished Learning Loops reserve questions and quota across parked sessions, restart and discard',()=>{
  const {data,course}=fixture();enable(data,course);
  core.mutate(data,{type:'loopSettings',settings:{...loop.settings(),newLimit:2,reviewLimit:2}},base);
  core.mutate(data,{type:'startLoop'},base);
  const first=structuredClone(data.activeSession);
  assert.equal(first.questionIds.length,2);
  assert.equal(loop.summary(data,base).reservedNew,2);
  assert.equal(loop.batch(data,base).length,0);
  assert.throws(()=>core.mutate(data,{type:'startLoop'},base+1000),/No Learning Loop questions/);
  assert.deepEqual(data.activeSession,first);
  const other=data.courses[1].units[0].quizzes[0];
  core.mutate(data,{type:'start',quizId:other.id},base+2000);
  const restored=core.validateLibrary(JSON.parse(JSON.stringify(data)));
  assert.equal(restored.pausedSessions.length,1);
  assert.equal(loop.batch(restored,base+3000).length,0);
  core.mutate(restored,{type:'discardSession',id:core.sessionKey(restored.pausedSessions[0])},base+4000);
  assert.equal(loop.batch(restored,base+5000).length,2);
});

test('parallel course Loops select disjoint questions and reserve the shared remaining allowance',()=>{
  const {data,course}=fixture();enable(data,course);enable(data,data.courses[1]);
  core.mutate(data,{type:'loopSettings',settings:{...loop.settings(),newLimit:5,reviewLimit:5}},base);
  core.mutate(data,{type:'startLoop',courseId:course.id},base);
  const first=structuredClone(data.activeSession);
  assert.equal(first.questionIds.length,3);
  core.mutate(data,{type:'startLoop',courseId:data.courses[1].id},base+1000);
  assert.equal(data.activeSession.questionIds.length,2);
  assert.ok(data.activeSession.questionIds.every(id=>!first.questionIds.includes(id)));
  assert.equal(loop.summary(data,base+2000).reservedReviews,5);
  assert.equal(loop.batch(data,base+2000).length,0);
});

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const core=require('../src/core.cjs'),modes=require('../src/ui/quiz-modes.js');
const practice=require('../src/ui/practice.js'),history=require('../src/ui/history-model.js');
const {Store}=require('../src/store.cjs'),report=require('../src/study-report.cjs');
const {csv}=require('../src/history-management.cjs');

const choice=prompt=>({prompt,options:['Yes','No'],correctAnswer:0});
const matching={type:'matching',prompt:'Match components',pairs:[{left:'A',right:'One'},{left:'B',right:'Two'}]};
const base=Date.parse('2026-10-25T10:00:00Z');
function fixture(){
  const data=core.emptyLibrary();
  const add=(unit,title,questions)=>core.importPacks(data,core.parseImport(JSON.stringify({course:'Networks',unit,title,questions})));
  add('First unit','First quiz',[choice('Addressing'),choice('Routing')]);
  add('Second unit','Second quiz',[choice('Routing'),matching,choice('Wireless')]);
  const course=data.courses[0],quiz=course.units[0].quizzes[0];
  return {data,course,quiz};
}

test('confidence is optional, survives validation before checking, and locks with instant feedback',()=>{
  const {data,quiz}=fixture(),[first,second]=quiz.questions;
  const mutate=(action,time=base)=>core.mutate(data,action,time);
  mutate({type:'start',quizId:quiz.id,practice:{...practice.defaults,feedback:'instant',trackConfidence:true}});
  mutate({type:'answer',questionId:first.id,answer:1});
  assert.deepEqual(data.activeSession.checkedQuestionIds,[]);
  assert.deepEqual(core.validateLibrary(data).activeSession,data.activeSession);
  assert.throws(()=>mutate({type:'confidence',questionId:second.id,value:'sure'}),/before checking/);
  mutate({type:'confidence',questionId:first.id,value:'sure'});
  mutate({type:'checkAnswer',questionId:first.id});
  assert.throws(()=>mutate({type:'confidence',questionId:first.id,value:'guess'}),/before checking/);
  mutate({type:'position',position:1});
  mutate({type:'answer',questionId:second.id,answer:0});
  mutate({type:'checkAnswer',questionId:second.id});
  mutate({type:'finish'});
  assert.deepEqual(data.attempts[0].confidence,{0:'sure'});
  assert.deepEqual(practice.reviewGroups(data.attempts[0]).overconfident,[0]);
});

test('a mixed timed attempt survives SQLite restart, excludes duplicate questions, and grades at the deadline',async t=>{
  const {data,course,quiz}=fixture(),unitIds=course.units.map(unit=>unit.id);
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'quiznet-modes-test-'));
  t.after(async()=>{
    assert.equal(path.dirname(path.resolve(folder)),path.resolve(os.tmpdir()));
    assert.match(path.basename(folder),/^quiznet-modes-test-/);
    await fs.rm(folder,{recursive:true,force:true});
  });
  core.mutate(data,{type:'start',quizId:quiz.id},base-4000);
  for(const [index,q] of quiz.questions.entries())core.mutate(data,{type:'answer',questionId:q.id,answer:index?0:1},base-3000);
  core.mutate(data,{type:'finish'},base-2000);
  const plan=modes.mixPlan(data,course.id,unitIds,10);
  assert.equal(plan.available,4);
  assert.deepEqual(plan.counts,{missed:1,fresh:2,other:1});
  const store=new Store(folder);
  await store.load(()=>data);
  await store.change(library=>core.mutate(library,{type:'startMixed',courseId:course.id,unitIds,count:3,exam:{minutes:1,count:3},
    practice:{...practice.defaults,feedback:'instant',trackConfidence:true}},base));
  const session=store.data.activeSession,[first,second,third]=session.questionIds;
  assert.deepEqual(session.mixedQuestions.map(q=>q.prompt),['Addressing','Match components','Wireless']);
  assert.equal(session.practice.feedback,'review');
  const light=await store.session({type:'confidence',questionId:first,value:'sure'},{returnSession:true,now:base+1000});
  assert.equal(light.mixedQuestions,undefined);
  await store.session({type:'answer',questionId:first,answer:1},{now:base+2000});
  await store.session({type:'position',position:2},{now:base+3000});
  await store.session({type:'confidence',questionId:third,value:'guess'},{now:base+4000});
  await store.session({type:'answer',questionId:third,answer:0},{now:base+5000});
  await store.session({type:'pause'},{now:base+6000});
  await store.change(library=>core.mutate(library,{type:'saveQuiz',quizId:quiz.id,courseId:course.id,unitId:unitIds[0],
    title:'Edited source quiz',questions:[choice('Updated source')]},base+7000));

  const reopened=new Store(folder);
  await reopened.load();
  const loaded=reopened.data.activeSession,deadline=base+60000;
  assert.equal(loaded.exam.deadlineAt,deadline);
  assert.deepEqual(loaded.mixedQuestions,session.mixedQuestions);
  assert.deepEqual(loaded.confidence,{0:'sure',2:'guess'});
  await assert.rejects(reopened.session({type:'answer',questionId:second,answer:[0,1]},{now:deadline}),/Time is up/);
  await reopened.change(library=>core.mutate(library,{type:'finish',deadlineAt:deadline},deadline+8000));
  const completed=reopened.data.attempts.at(-1);
  assert.deepEqual(completed.answers,[1,null,0]);
  assert.equal(completed.score,1);
  assert.equal(completed.elapsedSeconds,6);
  assert.equal(Date.parse(completed.completedAt),deadline);
  assert.deepEqual(completed.exam,{minutes:1,count:3,deadlineAt:deadline,expired:true});
  assert.deepEqual(core.validateLibrary(reopened.data),reopened.data);
  assert.deepEqual(practice.reviewGroups(completed).unanswered,[1]);
  assert.deepEqual(practice.reviewGroups(completed).guessed,[2]);
  assert.match(report.markdownReport(completed),/Question 2 — Unanswered/);
  assert.match(report.markdownReport(completed),/Score: 1 \/ 3 \(33%\)/);
  assert.match(csv(reopened.data,[completed.id]),/"Networks".*"Timed exam"/);
  assert.equal(history.analyze(reopened.data,{mode:'exam',courseId:course.id}).entries.length,1);
  assert.equal(history.analyze(reopened.data,{mode:'full'}).entries.length,1);
  const mistakes=await reopened.historyMistakes({...history.defaults(),courseId:course.id},0);
  assert.deepEqual(mistakes.rows.map(row=>[row.prompt,row.mistakes]),[['Addressing',2]]);
  await reopened.change(library=>core.mutate(library,{type:'startRetry',attemptId:completed.id,scopes:['unanswered','guessed']},deadline+9000));
  assert.deepEqual(reopened.data.activeSession.questionIds,[second,third]);
  assert.equal(reopened.data.activeSession.exam,undefined);
});

test('submitting a shortened exam early preserves unanswered slots and the subset on a standard retry',()=>{
  const {data,quiz}=fixture(),[first]=quiz.questions;
  core.mutate(data,{type:'start',quizId:quiz.id,exam:{minutes:30,count:1}},base);
  assert.deepEqual(core.validateLibrary(data).activeSession,data.activeSession);
  core.mutate(data,{type:'finish'},base+5000);
  const exam=data.attempts[0];
  assert.equal(exam.exam.expired,false);
  assert.deepEqual(exam.answers,[null]);
  assert.equal(exam.focusedOnly,true);
  core.mutate(data,{type:'startRetry',attemptId:exam.id,scopes:['all']},base+6000);
  assert.deepEqual(data.activeSession.questionIds,[first.id]);
  core.mutate(data,{type:'answer',questionId:first.id,answer:0},base+7000);
  core.mutate(data,{type:'finish'},base+8000);
  assert.equal(practice.attemptScope(data.attempts[1]),'focused');
});

function sectionFixture(){
  const data=core.emptyLibrary();
  const questions=Array.from({length:6},(_,i)=>choice('Section question '+(i+1)));
  core.importPacks(data,core.parseImport(JSON.stringify({title:'Practice',questions})));
  const quiz=data.courses[0].units[0].quizzes[0];
  quiz.sections=[{title:'Reading',count:2},{title:'Writing',count:3},{title:'Review',count:1}];
  const sections=quiz.sections.map(section=>({...section,minutes:1}));
  const start=(transition,shuffle=false)=>core.mutate(data,{type:'start',quizId:quiz.id,exam:{sections,transition,count:6},shuffle},base);
  return {data,quiz,start};
}

test('automatic section deadlines catch up across downtime and submit once at the final deadline',()=>{
  const {data,quiz,start}=sectionFixture();
  start('auto',true);
  const session=data.activeSession,ids=session.questionIds,sourceIds=quiz.questions.map(item=>item.id);
  for(const [start,end] of [[0,2],[2,5],[5,6]])assert.deepEqual(new Set(ids.slice(start,end)),new Set(sourceIds.slice(start,end)));
  const apply=(action,time)=>core.mutate(data,action,base+time);
  apply({type:'answer',questionId:ids[0],answer:0},1000);
  assert.throws(()=>apply({type:'answer',questionId:ids[3],answer:1},2000),/active section/);
  assert.throws(()=>apply({type:'finish'},3000),/current section/);
  apply({type:'pause'},4000);
  assert.throws(()=>apply({type:'answer',questionId:ids[1],answer:0},60000),/Time is up/);
  apply({type:'finish',deadlineAt:base+60000},130000);
  assert.deepEqual([session.exam.sectionIndex,session.position,session.exam.deadlineAt,session.exam.waiting],[2,5,base+180000,false]);
  assert.throws(()=>apply({type:'finish',deadlineAt:base+60000},130000),/has not expired/);
  assert.throws(()=>apply({type:'position',position:2},131000),/active section/);
  assert.throws(()=>apply({type:'answer',questionId:ids[1],answer:0},131000),/active section/);
  assert.deepEqual(core.validateLibrary(data).activeSession,session);
  apply({type:'finish',deadlineAt:base+180000},290000);
  assert.equal(data.activeSession,null);
  assert.equal(data.attempts.length,1);
  const attempt=data.attempts[0];
  assert.equal(Date.parse(attempt.completedAt),base+180000);
  assert.equal(attempt.elapsedSeconds,4);
  assert.deepEqual(attempt.answers,[0,null,null,null,null,null]);
  assert.equal(attempt.exam.expired,true);
  assert.deepEqual(core.validateLibrary(data),data);
});

test('manual intermissions survive SQLite restart, lock editing, and start a fresh countdown explicitly',async t=>{
  const {data,start}=sectionFixture();
  start('manual');
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'quiznet-section-test-'));
  t.after(()=>fs.rm(folder,{recursive:true,force:true}));
  const store=new Store(folder);
  await store.load(()=>data);
  const ids=store.data.activeSession.questionIds;
  await store.session({type:'answer',questionId:ids[0],answer:0},{now:base+1000});
  const next=await store.session({type:'nextSection',sectionIndex:0},{now:base+10000,returnSession:true});
  assert.deepEqual([next.exam.sectionIndex,next.position,next.exam.deadlineAt,next.exam.waiting,next.timing.runningSince],[1,2,null,true,null]);
  const restarted=new Store(folder);
  await restarted.load();
  assert.deepEqual(restarted.data.activeSession,next);
  const action=(args,delta)=>restarted.session(args,{now:base+delta});
  await action({type:'resume'},120000);
  assert.equal(restarted.data.activeSession.timing.runningSince,null);
  await assert.rejects(action({type:'answer',questionId:ids[2],answer:1},121000),/active section/);
  await assert.rejects(action({type:'nextSection',sectionIndex:0},122000),/no longer current/);
  await action({type:'beginSection',sectionIndex:1},200000);
  await assert.rejects(action({type:'beginSection',sectionIndex:1},201000),/already started/);
  assert.equal(restarted.data.activeSession.exam.deadlineAt,base+260000);
  await action({type:'answer',questionId:ids[2],answer:1},202000);
  await restarted.change(lib=>core.mutate(lib,{type:'finish',deadlineAt:base+260000},base+300000));
  const active=restarted.data.activeSession;
  assert.deepEqual([active.exam.sectionIndex,active.position,active.exam.deadlineAt,active.timing.elapsedMs],[2,5,null,70000]);
  await action({type:'beginSection',sectionIndex:2},400000);
  await restarted.change(lib=>core.mutate(lib,{type:'finish'},base+403000));
  const result=restarted.data.attempts[0];
  assert.deepEqual(result.answers,[0,null,1,null,null,null]);
  assert.equal(result.elapsedSeconds,73);
  assert.equal(result.exam.expired,false);
  assert.deepEqual((await new Store(folder).load()).attempts[0],result);
});

test('early automatic advancement resets the next deadline and one delayed tick can finalize remaining sections',()=>{
  const {data,start}=sectionFixture();
  start('auto');
  const s=data.activeSession;
  core.mutate(data,{type:'nextSection',sectionIndex:0},base+15000);
  assert.deepEqual([s.exam.deadlineAt,s.position,s.timing.elapsedMs],[base+75000,2,15000]);
  assert.throws(()=>core.mutate(data,{type:'nextSection',sectionIndex:0},base+16000),/no longer current/);
  core.mutate(data,{type:'finish',deadlineAt:base+75000},base+300000);
  assert.equal(data.activeSession,null);
  const result=data.attempts[0];
  assert.equal(Date.parse(result.completedAt),base+135000);
  assert.deepEqual(result.questionTimesMs,[15000,0,60000,0,0,60000]);
  assert.equal(result.elapsedSeconds,135);
  assert.deepEqual(core.validateLibrary(data),data);
});

test('section settings and restored progress reject invalid ranges, durations and unlocked future questions',()=>{
  const {data,quiz,start}=sectionFixture();
  const sections=quiz.sections.map(section=>({...section,minutes:4})),options={sections,count:6,transition:'auto'};
  for(const patch of [{count:5},{transition:'other'},{sections:[{title:'Only',count:5,minutes:1}]},
    {sections:[{title:'Only',count:6,minutes:0}]},{sections:[{title:'Only',count:6,minutes:241}]},
    {sections:[{title:'Different section boundaries',count:6,minutes:1}]}]){
    assert.throws(()=>core.mutate(data,{type:'start',quizId:quiz.id,exam:{...options,...patch}},base));
    assert.equal(data.activeSession,null);
  }
  start('auto');
  function invalid(change){
    const saved=structuredClone(data);
    change(saved.activeSession);
    assert.throws(()=>core.validateLibrary(saved),/section/i);
  }
  invalid(s=>s.answers[s.questionIds[3]]=0);
  invalid(s=>s.position=3);
  invalid(s=>s.exam.waiting=true);
  invalid(s=>s.exam.deadlineAt=null);
  invalid(s=>s.exam.sectionIndex=3);
  invalid(s=>s.exam.deadlineAt++);
  invalid(s=>[s.questionIds[0],s.questionIds[5]]=[s.questionIds[5],s.questionIds[0]]);
});

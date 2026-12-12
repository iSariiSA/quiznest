const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const core=require('../src/core.cjs');
const composer=require('../src/ui/quiz-composer.js');
const practice=require('../src/ui/practice.js');
const history=require('../src/history-management.cjs');
const {Store}=require('../src/store.cjs');
const base=Date.parse('2026-12-04T10:00:00Z');

function fixture(count=100){
  const data=core.emptyLibrary();
  for(const course of ['Mathematics','Physics'])core.importPacks(data,core.parseImport(JSON.stringify({course,unit:'Bank unit',title:course+' bank',sections:[
    {title:'First group',questions:Array.from({length:Math.floor(count/2)},(_,i)=>({prompt:course+' '+i,options:['Correct','Incorrect'],correctAnswer:0}))},
    {title:'Second group',questions:Array.from({length:count-Math.floor(count/2)},(_,i)=>({prompt:course+' '+(i+Math.floor(count/2)),options:['Correct','Incorrect'],correctAnswer:0}))}
  ]})));
  return {data,banks:composer.banks(data).map(bank=>bank.quiz)};
}
const source=(quiz,patch={})=>({quizId:quiz.id,count:10,filter:'all',distribution:'random',...patch});

test('multiple attempts retain answers, position, flags, notes, order and active time across switches',()=>{
  const {data,banks:[first,second]}=fixture(4);
  const run=(action,offset)=>core.mutate(data,action,base+offset);
  run({type:'start',quizId:first.id,practice:{...practice.defaults,allowNotes:true,shuffleAnswers:true}},0);
  const initial=data.activeSession,key=core.sessionKey(initial),qid=initial.questionIds[0];
  run({type:'answer',questionId:qid,answer:0},1000);
  run({type:'flag',questionId:qid},1500);
  run({type:'note',questionId:qid,text:'Keep this working'},1800);
  run({type:'position',position:1},2000);
  run({type:'start',quizId:second.id},3000);
  assert.equal(data.pausedSessions[0].timing.runningSince,null);
  const other=core.sessionKey(data.activeSession);
  run({type:'resumeSession',id:key},10000);
  assert.equal(data.activeSession.answers[qid],0);
  assert.equal(data.activeSession.position,1);
  assert.deepEqual(data.activeSession.flaggedQuestionIds,[qid]);
  assert.deepEqual(data.activeSession.questionNotes,{0:'Keep this working'});
  assert.deepEqual(data.activeSession.optionOrders,initial.optionOrders);
  assert.equal(data.activeSession.timing.elapsedMs,3000);
  assert.equal(data.activeSession.timing.runningSince,base+10000);
  assert.equal(core.sessionKey(data.pausedSessions[0]),other);
  assert.deepEqual(core.validateLibrary(data),data);
});

test('same-bank attempts have independent identities and stale answers cannot cross attempts',()=>{
  const {data,banks:[quiz]}=fixture(4);
  core.mutate(data,{type:'start',quizId:quiz.id},base);
  const first=core.sessionKey(data.activeSession);
  core.mutate(data,{type:'start',quizId:quiz.id},base);
  assert.notEqual(core.sessionKey(data.activeSession),first);
  assert.throws(()=>core.mutate(data,{type:'answer',sessionId:first,questionId:quiz.questions[0].id,answer:0},base+1),/no longer open/);
  assert.deepEqual(data.activeSession.answers,{});
  core.mutate(data,{type:'discardSession',id:first},base+2);
  assert.equal(data.pausedSessions.length,0);
  assert.ok(data.activeSession);
});

test('an invalid new quiz leaves the current attempt intact',()=>{
  const {data,banks:[quiz]}=fixture(4);
  core.mutate(data,{type:'start',quizId:quiz.id},base);
  const before=structuredClone(data);
  assert.throws(()=>core.mutate(data,{type:'startCombined',title:'Invalid',sources:[source(quiz,{count:5})]},base+5000));
  assert.deepEqual(data,before);
});

test('legacy attempts switch, back up and resume without requiring a new session identifier',()=>{
  const {data,banks:[quiz]}=fixture(4);
  core.mutate(data,{type:'start',quizId:quiz.id},base);
  delete data.activeSession.id;
  const key=core.sessionKey(data.activeSession);
  core.mutate(data,{type:'start',quizId:quiz.id},base+1000);
  const restored=core.validateLibrary(JSON.parse(JSON.stringify(data)));
  core.mutate(restored,{type:'resumeSession',id:key},base+2000);
  assert.equal(core.sessionKey(restored.activeSession),key);
});

test('paused retries protect source history and quiz content until discarded',()=>{
  const {data,banks:[quiz]}=fixture(2);
  core.mutate(data,{type:'start',quizId:quiz.id},base);
  for(const question of quiz.questions)core.mutate(data,{type:'answer',questionId:question.id,answer:1},base+1000);
  core.mutate(data,{type:'finish'},base+2000);
  const attempt=data.attempts[0];
  core.mutate(data,{type:'startRetry',attemptId:attempt.id,scopes:['all']},base+3000);
  core.mutate(data,{type:'start',quizId:quiz.id},base+4000);
  assert.throws(()=>history.remove(data,[attempt.id]),/unfinished/);
  const course=data.courses[0],unit=course.units[0];
  assert.throws(()=>core.mutate(data,{type:'saveQuiz',quizId:quiz.id,courseId:course.id,unitId:unit.id,title:'Edited',questions:quiz.questions}),/before editing/);
});

test('background timed attempts expire without switching or finishing the foreground quiz',()=>{
  const {data,banks:[first,second]}=fixture(4);
  core.mutate(data,{type:'start',quizId:first.id,exam:{minutes:1,count:4}},base);
  core.mutate(data,{type:'answer',questionId:first.questions[0].id,answer:0},base+1000);
  core.mutate(data,{type:'start',quizId:second.id},base+2000);
  const activeId=data.activeSession.id;
  assert.deepEqual(core.expireExams(data,base+61000),{changed:true,attemptId:null});
  assert.equal(data.activeSession.id,activeId);
  assert.equal(data.pausedSessions.length,0);
  assert.deepEqual(data.attempts[0].answers,[0,null,null,null]);
  assert.equal(data.attempts[0].exam.expired,true);
  assert.equal(core.expireExams(data,base+62000).changed,false);
  assert.deepEqual(core.validateLibrary(data),data);
});

test('background manual section transitions keep their waiting state through restore',()=>{
  const {data,banks:[first,second]}=fixture(4);
  const sections=first.sections.map(section=>({...section,minutes:1}));
  core.mutate(data,{type:'start',quizId:first.id,exam:{count:4,sections,transition:'manual'}},base);
  core.mutate(data,{type:'start',quizId:second.id},base+1000);
  core.expireExams(data,base+120000);
  const restored=core.validateLibrary(data),saved=restored.pausedSessions[0];
  assert.equal(saved.exam.waiting,true);
  assert.equal(saved.exam.deadlineAt,null);
  assert.equal(saved.position,2);
});

test('invalid paused state, duplicate attempts and missing sources are rejected on restore',()=>{
  const {data,banks:[quiz]}=fixture(4);
  core.mutate(data,{type:'start',quizId:quiz.id},base);
  core.mutate(data,{type:'start',quizId:quiz.id},base+1000);
  for(const alter of [d=>d.pausedSessions.push(d.pausedSessions[0]),d=>d.pausedSessions[0].timing.runningSince=base,d=>d.pausedSessions[0].quizId='missing']){
    const backup=structuredClone(data);alter(backup);assert.throws(()=>core.validateLibrary(backup));
  }
});

test('cross-course sampling respects exact bank counts without modifying source banks',()=>{
  const {data,banks:[first,second]}=fixture();
  const before=structuredClone(data.courses);
  const sources=[source(first,{count:13}),source(second,{count:7})];
  const plan=composer.plan(data,sources,{random:()=>0.35});
  assert.equal(plan.total,20);
  assert.equal(plan.selected.filter(item=>item.quiz.id===first.id).length,13);
  assert.equal(new Set(plan.selected.map(item=>item.q.id)).size,20);
  core.mutate(data,{type:'startCombined',title:'Across both courses',sources},base);
  assert.equal(data.activeSession.mixed.combined,true);
  assert.equal(data.activeSession.questionIds.length,20);
  assert.deepEqual(data.courses,before);
  assert.deepEqual(core.validateLibrary(data),data);
  for(const questionId of data.activeSession.questionIds)core.mutate(data,{type:'answer',questionId,answer:0},base+1000);
  core.mutate(data,{type:'finish'},base+2000);
  assert.equal(data.attempts[0].score,20);
  const historyModel=require('../src/ui/history-model.js');
  for(const course of data.courses)assert.equal(historyModel.analyze(data,{courseId:course.id}).entries.length,1);
  assert.equal(historyModel.analyze(data,{unlinked:true}).entries.length,0);
  assert.equal(data.attempts[0].mixed.quizIds.filter(id=>id===second.id).length,7);
  core.mutate(data,{type:'startRetry',attemptId:data.attempts[0].id,scopes:['all']},base+3000);
  assert.equal(data.activeSession.questionIds.length,20);
  assert.deepEqual(core.validateLibrary(data),data);
});

for(const [count,blockSize,take,total] of [[100,10,1,10],[100,50,5,10],[103,50,5,13]]){
  test('range sampling uses original boundaries '+[count,blockSize,take].join('/'),()=>{
    const {data,banks:[quiz]}=fixture(count);
    const plan=composer.plan(data,[source(quiz,{count:total,distribution:'ranges',blockSize,take})],{random:()=>0.8});
    const selected=plan.selected.map(item=>item.index);
    for(let start=0;start<count;start+=blockSize)assert.equal(selected.filter(index=>index>=start&&index<start+blockSize).length,Math.min(take,count-start));
    assert.equal(new Set(selected).size,total);
  });
}

test('ranges remain anchored to the original bank after filtering and never borrow missing matches',()=>{
  const {data,banks:[quiz]}=fixture(20);
  core.mutate(data,{type:'start',quizId:quiz.id},base);
  for(const index of [0,1,15])core.mutate(data,{type:'flag',questionId:quiz.questions[index].id},base+1000);
  const row=source(quiz,{filter:'flagged',distribution:'ranges',blockSize:10,take:1,count:2});
  const plan=composer.plan(data,[row],{random:()=>0.3});
  assert.equal(plan.selected.filter(item=>item.index<10).length,1);
  assert.equal(plan.selected.filter(item=>item.index>=10).length,1);
  assert.throws(()=>composer.plan(data,[{...row,count:3}]),/fewer/);
});

test('group sampling respects each explicit quota including excluded groups',()=>{
  const {data,banks:[quiz]}=fixture(20);
  const row=source(quiz,{distribution:'sections',groupCounts:[2,0],count:2});
  assert.ok(composer.plan(data,[row]).selected.every(item=>item.index<10));
  assert.throws(()=>composer.plan(data,[{...row,count:1}]),/group counts/);
  assert.throws(()=>composer.plan(data,[{...row,groupCounts:[11,0],count:11}]),/fewer/);
});

test('history filters use source provenance, latest correctness, flags, stars and recorded time',()=>{
  const {data,banks:[quiz]}=fixture(4);
  const attempt={id:'result',quizId:quiz.id,title:quiz.title,questions:quiz.questions,answers:[1,0,1,0],completedAt:new Date(base).toISOString(),elapsedSeconds:10,flaggedIndices:[1],questionTimesMs:[1000,7000,2000,0]};
  data.attempts.push(attempt);
  data.savedQuestions={items:[{question:quiz.questions[2]}]};
  assert.deepEqual(composer.plan(data,[source(quiz,{count:2,filter:'mistakes'})]).selected.map(item=>item.index).sort(),[0,2]);
  assert.equal(composer.plan(data,[source(quiz,{count:1,filter:'flagged'})]).selected[0].index,1);
  assert.equal(composer.plan(data,[source(quiz,{count:1,filter:'starred'})]).selected[0].index,2);
  assert.equal(composer.plan(data,[source(quiz,{count:1,filter:'longest'})]).selected[0].index,1);
  data.attempts.push({...attempt,id:'new',completedAt:new Date(base+1000).toISOString(),answers:[0,0,0,0],mixed:{courseId:'@combined',quizIds:quiz.questions.map(()=>quiz.id)}});
  assert.equal(composer.inspect(data,source(quiz,{filter:'mistakes'})).eligible,0);
  assert.throws(()=>composer.plan(data,[source(quiz,{count:1,filter:'mistakes'})]),/fewer/);
});

test('bank plans reject duplicate, unknown and malformed sources without sampling',()=>{
  const {data,banks:[quiz]}=fixture(4),row=source(quiz,{count:2});
  for(const sources of [[],[row,row],[{...row,quizId:'missing'}],[{...row,count:0}],[{...row,count:1.5}],[{...row,filter:'unknown'}],[{...row,distribution:'unknown'}],[{...row,distribution:'ranges',blockSize:0,take:1}],[{...row,distribution:'ranges',blockSize:2,take:3}]])assert.throws(()=>composer.plan(data,sources));
  const before=structuredClone(data);
  composer.plan(data,[row],{sample:false,random:()=>{throw new Error('Preview sampled questions');}});
  assert.deepEqual(data,before);
});

test('SQLite preserves all attempts and failed switches roll back atomically',async t=>{
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'quiznet-multiple-'));
  t.after(()=>fs.rm(folder,{recursive:true,force:true}));
  const {data,banks:[first,second]}=fixture(4),store=new Store(folder);
  await store.load(()=>data);
  await store.change(library=>core.mutate(library,{type:'start',quizId:first.id},base));
  const key=core.sessionKey(store.data.activeSession);
  await store.session({type:'answer',questionId:first.questions[0].id,answer:0},{now:base+1000});
  await store.change(library=>core.mutate(library,{type:'start',quizId:second.id},base+2000));
  const reopened=new Store(folder);await reopened.load();
  assert.deepEqual(reopened.data,store.data);
  const saved=structuredClone(reopened.data),write=reopened.write;
  reopened.write=async()=>{throw new Error('Simulated disk failure');};
  await assert.rejects(reopened.change(library=>core.mutate(library,{type:'resumeSession',id:key},base+3000)),/disk failure/);
  assert.deepEqual(reopened.data,saved);
  reopened.write=write;
  await reopened.change(library=>core.mutate(library,{type:'resumeSession',id:key},base+4000));
  const final=new Store(folder);await final.load();
  assert.equal(final.data.activeSession.answers[first.questions[0].id],0);
  assert.equal(final.data.pausedSessions.length,1);
  assert.deepEqual(final.data,reopened.data);
});

test('combined snapshots support more than the legacy mixed limit of 100 questions',()=>{
  const {data,banks}=fixture(120);
  core.mutate(data,{type:'startCombined',title:'Large combined quiz',sources:banks.map(quiz=>source(quiz,{count:100}))},base);
  assert.equal(data.activeSession.questionIds.length,200);
  assert.deepEqual(core.validateLibrary(data),data);
});
test('one combined quiz cannot exceed 10,000 questions',()=>{
  const {data,banks}=fixture(5010);
  assert.throws(()=>composer.plan(data,banks.map(quiz=>source(quiz,{count:5010}))),/10,000/);
  assert.equal(data.activeSession,null);
});
test('a combined attempt keeps its questions after a source bank is removed',()=>{
  const {data,banks}=fixture(4);
  core.mutate(data,{type:'startCombined',title:'Independent snapshot',sources:banks.map(quiz=>source(quiz,{count:2}))},base);
  const questions=structuredClone(data.activeSession.mixedQuestions);
  core.mutate(data,{type:'delete',quizId:banks[0].id},base+1000);
  assert.deepEqual(data.activeSession.mixedQuestions,questions);
  assert.deepEqual(core.validateLibrary(data),data);
});

test('concurrent starts are serialized and backups restore every unfinished attempt',async t=>{
  const folder=await fs.mkdtemp(path.join(os.tmpdir(),'quiznet-multiple-'));
  t.after(()=>fs.rm(folder,{recursive:true,force:true}));
  const {data,banks}=fixture(4),store=new Store(folder);
  await store.load(()=>data);
  await Promise.all(banks.map(quiz=>store.change(library=>core.mutate(library,{type:'start',quizId:quiz.id},base))));
  assert.equal(core.sessions(store.data).length,2);
  const backup=JSON.parse(JSON.stringify(store.data));
  await store.replace(backup);
  const reopened=new Store(folder);await reopened.load();
  assert.deepEqual(reopened.data,store.data);
  assert.equal(core.sessions(reopened.data).length,2);
});

test('unanswered timed questions do not become incorrect answered questions in the bank filter',()=>{
  const {data,banks:[quiz]}=fixture(4);
  data.attempts.push({quizId:quiz.id,questions:quiz.questions,answers:[null,1,0,null],completedAt:new Date(base).toISOString()});
  const selected=composer.plan(data,[source(quiz,{count:1,filter:'mistakes'})]).selected;
  assert.equal(selected[0].index,1);
});

test('Combined quiz unions all four filters without duplicates and balances a capped pool',()=>{
  const {data,banks:[quiz]}=fixture(20);
  const answers=quiz.questions.map((_,i)=>i===0?1:0);
  data.attempts.push({id:'result',quizId:quiz.id,title:quiz.title,questions:quiz.questions,answers,completedAt:new Date(base).toISOString(),elapsedSeconds:22,flaggedIndices:[0,1],questionTimesMs:answers.map((_,i)=>({0:1000,13:20000,15:1000})[i]||0)});
  data.savedQuestions={items:[{question:quiz.questions[2]}]};
  const filters=['mistakes','flagged','starred','longest'];
  assert.deepEqual(composer.filterCounts(composer.bankItems(quiz,composer.signals(data))),{all:20,mistakes:1,flagged:2,starred:1,longest:1});
  const row=source(quiz,{filters,count:4});
  const preview=composer.plan(data,[row],{sample:false});
  assert.equal(preview.rows[0].eligible,4);
  assert.deepEqual(composer.plan(data,[row],{random:()=>0.99}).selected.map(item=>item.index),[0,1,2,13]);
  assert.throws(()=>composer.plan(data,[{...row,count:5}]),/fewer matching/);
  assert.deepEqual(composer.plan(data,[{...row,filters:['mistakes','flagged','starred'],count:3}]).selected.map(item=>item.index).sort((a,b)=>a-b),[0,1,2]);
  const ranged=composer.plan(data,[{...row,count:3,distribution:'ranges',blockSize:10,take:2}],{random:()=>0.99});
  assert.deepEqual(ranged.selected.map(({index})=>index).sort((a,b)=>a-b),[0,1,13]);
  const grouped=composer.plan(data,[{...row,distribution:'sections',groupCounts:[3,1]}],{random:()=>0.99});
  assert.deepEqual(grouped.selected.map(({index})=>index),[0,13,1,2]);
  for(const filters of [[],['all','longest'],['unknown'],[{}]])assert.throws(()=>composer.plan(data,[{...row,filters}]),/selection method/);
});

test('Longest time on an 87-question bank adds only the five slowest recorded questions',()=>{
  const {data,banks:[quiz]}=fixture(87);
  const answers=quiz.questions.map((_,i)=>i<6?1:0);
  const times=answers.map((_,index)=>(index+1)*1000);
  data.attempts.push({id:'record',quizId:quiz.id,title:quiz.title,questions:quiz.questions,answers,
    completedAt:new Date(base).toISOString(),flaggedIndices:[6,7,8,9,10,11],questionTimesMs:times});
  const row=source(quiz,{filters:['mistakes','flagged'],count:6});
  assert.equal(composer.inspect(data,row).eligible,12);
  assert.equal(composer.inspect(data,{...row,filters:[...row.filters,'longest']}).eligible,17);
  const slow=composer.plan(data,[{...row,count:5,filters:['longest']}]).selected.map(({index})=>index);
  assert.deepEqual(slow,[86,85,84,83,82]);
  assert.equal(composer.inspect(data,{...row,filters:['longest'],count:1},composer.signals(core.emptyLibrary())).eligible,0);
});

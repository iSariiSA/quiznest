const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const core=require('../src/core.cjs');
const {Store}=require('../src/store.cjs');
const {withDatabase,readLibrary}=require('../src/library-sqlite.cjs');
const history=require('../src/ui/history-model.js');
const historyManagement=require('../src/history-management.cjs');

async function profile(t) {
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'quiznet-sqlite-'));
  t.after(()=>{
    const resolved=path.resolve(directory);
    assert.equal(path.dirname(resolved),path.resolve(os.tmpdir()));
    assert.ok(path.basename(resolved).startsWith('quiznet-sqlite-'));
    return fs.rm(resolved,{recursive:true,force:true});
  });
  return new Store(directory);
}

const base=Date.parse('2026-02-12T12:00:00Z');
const written={type:'written-answer',prompt:'Name the controller.',acceptedAnswers:['Microcontroller']};
const choice={prompt:'Choose the even number.',options:['Two','Three'],correctAnswer:0};
const matching={type:'matching',prompt:'Match each value.',pairs:[{left:'2',right:'Even'},{left:'3',right:'Odd'}]};

function sample() {
  const library=core.emptyLibrary();
  core.importPacks(library,core.parseImport(JSON.stringify({quizzes:[
    {course:'Robotics',unit:'Components',title:'First quiz',questions:[written,choice,matching]},
    {course:'Other course',unit:'Components',title:'Second quiz',questions:[written,choice,matching]}
  ]})));
  return library;
}

function finish(library,quiz,answers,now=base) {
  core.mutate(library,{type:'start',quizId:quiz.id},now);
  quiz.questions.forEach((question,index)=>core.mutate(library,{type:'answer',questionId:question.id,answer:answers[index]},now+10));
  core.mutate(library,{type:'finish'},now+25);
  return library.attempts.at(-1);
}

test('migration retries an interrupted publish and preserves a complete mixed library and unfinished attempt',async t=>{
  const store=await profile(t),library=sample();
  const quiz=library.courses[0].units[0].quizzes[0];
  const attempt=finish(library,quiz,['Board',1,[0,1]]);
  core.mutate(library,{type:'savedAdd',source:{source:'result',attemptId:attempt.id,questionIndex:0}});
  core.mutate(library,{type:'reviewSettings',quizIds:[quiz.id],limit:20});
  core.mutate(library,{type:'mistakeStart'});
  core.mutate(library,{type:'start',quizId:quiz.id},base+100);
  core.mutate(library,{type:'answer',questionId:quiz.questions[2].id,answer:[null,1]},base+110);
  core.mutate(library,{type:'flag',questionId:quiz.questions[0].id},base+120);
  const original=JSON.stringify(library,null,2);
  await fs.writeFile(store.legacyFile,original);
  const rename=fs.rename;
  try{
    fs.rename=async(...args)=>{
      if(args[1]===store.file)throw Object.assign(new Error('Synthetic migration interruption'),{code:'ENOSPC'});
      return rename(...args);
    };
    await assert.rejects(store.load(),/migration interruption/);
  }finally{fs.rename=rename;}
  await assert.rejects(fs.stat(store.file),{code:'ENOENT'});
  assert.equal(await fs.readFile(store.legacyFile,'utf8'),original);
  assert.deepEqual(await store.load(),core.validateLibrary(library));

  await store.session({type:'position',position:1},{now:base+130});
  await store.session({type:'answer',questionId:quiz.questions[1].id,answer:0},{now:base+140});
  await store.session({type:'pause'},{now:base+150});
  const referred=withDatabase(store.file,readLibrary,{readOnly:true});
  assert.deepEqual(referred,store.data);
  assert.deepEqual((await new Store(store.directory).load()),store.data);
  assert.equal(referred.attempts.length,1);
  assert.deepEqual(referred.activeSession.answers[quiz.questions[2].id],[null,1]);
  assert.equal(await fs.readFile(store.legacyFile,'utf8'),original);
});

test('a SQLite constraint failure rolls back earlier writes in the same transaction',async t=>{
  const store=await profile(t);
  await store.load(sample);
  const before=await fs.readFile(store.file);
  await assert.rejects(store.change(library=>{
    const course=library.courses[0];
    course.title='Should roll back';
    finish(library,course.units[0].quizzes[0],['Board',1,[0,1]]).completedAt='Invalid date';
  }),/NOT NULL constraint failed/);
  assert.deepEqual(await fs.readFile(store.file),before);
  assert.equal(store.data.courses[0].title,'Robotics');
  await store.change(library=>{library.courses[0].title='Committed';});
  assert.equal((await new Store(store.directory).load()).courses[0].title,'Committed');
});

test('repeated mistakes honor historical question content, filters and corrections',async t=>{
  const store=await profile(t),library=sample(),filter=history.defaults();
  const [course,other]=library.courses;
  const unit=course.units[0],quiz=unit.quizzes[0];
  const first=finish(library,quiz,['Board',1,[0,1]],base);
  const latest=finish(library,quiz,['Board',0,[0,1]],base+1000);
  finish(library,quiz,['Microcontroller',1,[0,1]],base+2000);
  finish(library,other.units[0].quizzes[0],['Board',1,[0,1]],base+3000);
  const edited=structuredClone(quiz.questions[0]);
  quiz.questions[0].prompt='Name the replacement controller.';
  finish(library,quiz,['Board',0,[0,1]],base+4000);
  quiz.questions[0]=edited;
  course.studyFocus='long-term';
  await store.load(()=>library);

  const rows=await store.historyMistakes({...filter,courseId:course.id,unitId:unit.id,quizId:quiz.id,focus:'long-term'},10);
  assert.equal(rows.page,0);
  assert.equal(rows.total,2);
  const controller=rows.rows.find(row=>row.prompt===written.prompt);
  assert.deepEqual(controller,{prompt:written.prompt,format:'text',quizTitle:quiz.title,attemptId:latest.id,questionIndex:0,mistakes:2,responses:3,rate:67});
  assert.equal((await store.historyMistakes({...filter,courseId:other.id},0)).total,0);
  assert.equal((await store.historyMistakes({...filter,mode:'missed'},0)).total,0);
  assert.equal((await store.historyMistakes({...filter,period:'custom',from:'2026-02-13'},0)).total,0);
  await assert.rejects(store.historyMistakes(filter,-1),/valid history filters/);

  const source={source:'result',attemptId:latest.id,index:0};
  await store.change(data=>core.mutate(data,{type:'selfReview',source,correct:true,remember:false}));
  assert.equal((await store.historyMistakes(filter,0)).total,1);
  await store.change(data=>core.mutate(data,{type:'selfReview',source,correct:false,remember:false}));
  assert.equal((await store.historyMistakes(filter,0)).total,2);
  await store.change(data=>historyManagement.remove(data,[first.id]),{snapshotReason:'delete'});
  assert.equal((await store.historyMistakes(filter,0)).total,0);
  const reopened=new Store(store.directory);
  await reopened.load();
  assert.equal((await reopened.historyMistakes(filter,0)).total,0);
});

test('legacy identifiers and question text survive SQLite without character replacement',async t=>{
  const store=await profile(t),library=sample();
  const course=library.courses[0],unit=course.units[0],quiz=unit.quizzes[0];
  course.id='course\u0000legacy';
  unit.id='unit\u0000legacy';
  quiz.id='quiz\u0000legacy';
  quiz.questions[0].id='\ud800';
  quiz.questions[1].id='\ud801';
  quiz.questions[1].prompt='Choose the even number.\u0000More context.';
  finish(library,quiz,['Microcontroller',1,[0,1]]);
  const latest=finish(library,quiz,['Microcontroller',1,[0,1]],base+1000);
  latest.id='attempt\u0000legacy';
  core.mutate(library,{type:'start',quizId:quiz.id},base+2000);
  await fs.writeFile(store.legacyFile,JSON.stringify(library));

  assert.deepEqual(await store.load(),core.validateLibrary(library));
  await store.session({type:'answer',questionId:quiz.questions[1].id,answer:0},{now:base+2010});
  const disk=withDatabase(store.file,readLibrary,{readOnly:true});
  assert.deepEqual(disk,store.data);
  const filtered=await store.historyMistakes({...history.defaults(),courseId:course.id,unitId:unit.id,quizId:quiz.id},0);
  assert.equal(filtered.total,1);
  assert.equal(filtered.rows[0].attemptId,latest.id);
  assert.equal(filtered.rows[0].prompt,quiz.questions[1].prompt);
});

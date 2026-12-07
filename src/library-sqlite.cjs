const {DatabaseSync}=require('node:sqlite');
const {existsSync}=require('node:fs');
const {isDeepStrictEqual}=require('node:util');
const {createHash}=require('node:crypto');
const {signature}=require('./ui/question-identity.js');
const {resultCorrect}=require('./ui/question-types.js');

const APPLICATION_ID=0x51555a4e;
const SCHEMA_VERSION=1;
const studyKeys=['practicePresets','dailyReview','mistakeNotebook','savedQuestions','pausedSessions','learningLoop'];
// JSON string encoding preserves legacy identifiers across SQLite's UTF-8 bindings.
const databaseId=id=>JSON.stringify(id);
const schema=`
  CREATE TABLE collections (id TEXT PRIMARY KEY, sort_order INTEGER NOT NULL, payload TEXT NOT NULL) STRICT;
  CREATE TABLE courses (id TEXT PRIMARY KEY, sort_order INTEGER NOT NULL, focus TEXT NOT NULL, payload TEXT NOT NULL) STRICT;
  CREATE TABLE units (id TEXT PRIMARY KEY, course_id TEXT NOT NULL REFERENCES courses(id), sort_order INTEGER NOT NULL, payload TEXT NOT NULL) STRICT;
  CREATE TABLE quizzes (id TEXT PRIMARY KEY, unit_id TEXT NOT NULL REFERENCES units(id), sort_order INTEGER NOT NULL, payload TEXT NOT NULL) STRICT;
  CREATE TABLE questions (id TEXT PRIMARY KEY, quiz_id TEXT NOT NULL REFERENCES quizzes(id), sort_order INTEGER NOT NULL, payload TEXT NOT NULL) STRICT;
  CREATE TABLE attempts (id TEXT PRIMARY KEY, quiz_id TEXT NOT NULL, sort_order INTEGER NOT NULL, completed_ms INTEGER NOT NULL, missed_only INTEGER NOT NULL, payload TEXT NOT NULL) STRICT;
  CREATE TABLE attempt_responses (
    attempt_id TEXT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
    question_index INTEGER NOT NULL,
    question_key TEXT NOT NULL,
    correct INTEGER NOT NULL CHECK(correct IN (0,1)),
    question_json TEXT NOT NULL,
    answer_json TEXT NOT NULL,
    time_ms INTEGER,
    PRIMARY KEY (attempt_id, question_index)
  ) STRICT;
  CREATE INDEX attempt_dates ON attempts(completed_ms);
  CREATE INDEX attempt_quiz ON attempts(quiz_id);
  CREATE INDEX response_question ON attempt_responses(question_key);
  CREATE TABLE study_state (key TEXT PRIMARY KEY, payload TEXT NOT NULL) STRICT;
  CREATE TABLE active_session (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL) STRICT;
  CREATE TABLE active_questions (
    question_id TEXT PRIMARY KEY,
    sort_order INTEGER NOT NULL UNIQUE,
    answer_json TEXT,
    option_order_json TEXT,
    time_ms INTEGER
  ) STRICT;`;

function withDatabase(file, operation, {create=false,readOnly=false}={}) {
  if(!create&&!existsSync(file))throw Object.assign(new Error('The SQLite library file is missing.'),{code:'ENOENT'});
  const db=new DatabaseSync(file,{readOnly,enableForeignKeyConstraints:true,enableDoubleQuotedStringLiterals:false});
  try{
    db.exec('PRAGMA busy_timeout=750; PRAGMA trusted_schema=OFF');
    if(!readOnly)db.exec('PRAGMA synchronous=FULL');
    if(!create){
      if(db.prepare('PRAGMA application_id').get().application_id!==APPLICATION_ID)throw new Error('This file is not a Quiznet SQLite library.');
      if(db.prepare('PRAGMA user_version').get().user_version!==SCHEMA_VERSION){
        throw Object.assign(new Error('This library version requires a compatible version of Quiznet.'),{code:'QUIZNET_SCHEMA'});
      }
    }
    return operation(db);
  }finally{db.close();}
}

function transaction(db, operation) {
  db.exec('BEGIN IMMEDIATE');
  try{
    const result=operation();
    db.exec('COMMIT');
    return result;
  }catch(error){
    try{db.exec('ROLLBACK');}catch{}
    throw error;
  }
}

function readLibrary(db) {
  function rows(table,parent) {
    const groups=new Map();
    for(const row of db.prepare(`SELECT * FROM ${table} ORDER BY sort_order`).iterate()){
      const key=parent?JSON.parse(row[parent]):null;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(JSON.parse(row.payload));
    }
    return groups;
  }

  const questions=rows('questions','quiz_id'),quizzes=rows('quizzes','unit_id'),units=rows('units','course_id');
  const courses=rows('courses').get(null)||[];
  for(const course of courses){
    course.units=units.get(course.id)||[];
    for(const unit of course.units){
      unit.quizzes=quizzes.get(unit.id)||[];
      for(const quiz of unit.quizzes)quiz.questions=questions.get(quiz.id)||[];
    }
  }
  const attempts=rows('attempts').get(null)||[],byId=new Map();
  for(const attempt of attempts){
    attempt.questions=[];
    attempt.answers=[];
    if(attempt.timingMode)attempt.questionTimesMs=[];
    byId.set(attempt.id,attempt);
  }
  for(const row of db.prepare('SELECT * FROM attempt_responses ORDER BY attempt_id, question_index').iterate()){
    const attempt=byId.get(JSON.parse(row.attempt_id));
    attempt.questions.push(JSON.parse(row.question_json));
    attempt.answers.push(JSON.parse(row.answer_json));
    attempt.questionTimesMs?.push(row.time_ms);
  }
  const library={version:1,courses,attempts,activeSession:null};
  const state=db.prepare('SELECT key,payload FROM study_state').all();
  for(const {key,payload} of state){
    if(key==='hasCollections')library.collections=rows('collections').get(null)||[];
    else if(studyKeys.includes(key))library[key]=JSON.parse(payload);
  }
  const active=db.prepare('SELECT payload FROM active_session WHERE id=1').get();
  if(active){
    const {hasOptionOrders,...session}=JSON.parse(active.payload);
    const mixed=state.find(entry=>entry.key==='activeMixedQuestions');
    if(mixed)session.mixedQuestions=JSON.parse(mixed.payload);
    const entries=db.prepare('SELECT * FROM active_questions ORDER BY sort_order').all().map(row=>({
      ...row,question_id:JSON.parse(row.question_id)
    }));
    session.questionIds=entries.map(row=>row.question_id);
    session.answers=Object.fromEntries(entries.filter(row=>row.answer_json!==null).map(row=>[row.question_id,JSON.parse(row.answer_json)]));
    if(hasOptionOrders)session.optionOrders=Object.fromEntries(entries.filter(row=>row.option_order_json!==null).map(row=>[row.question_id,JSON.parse(row.option_order_json)]));
    if(session.timing)session.timing.questionMs=Object.fromEntries(entries.filter(row=>row.time_ms!==null).map(row=>[row.question_id,row.time_ms]));
    library.activeSession=session;
  }
  return library;
}

function liveRows(library) {
  const result={collections:[],courses:[],units:[],quizzes:[],questions:[]};
  library.collections?.forEach((item,order)=>result.collections.push([databaseId(item.id),order,item]));
  library.courses.forEach(({units,...course},courseOrder)=>{
    const courseId=databaseId(course.id);
    result.courses.push([courseId,courseOrder,course.studyFocus||'unset',course]);
    units.forEach(({quizzes,...unit},unitOrder)=>{
      const unitId=databaseId(unit.id);
      result.units.push([unitId,courseId,unitOrder,unit]);
      quizzes.forEach(({questions,...quiz},quizOrder)=>{
        const quizId=databaseId(quiz.id);
        result.quizzes.push([quizId,unitId,quizOrder,quiz]);
        questions.forEach((question,index)=>result.questions.push([databaseId(question.id),quizId,index,question]));
      });
    });
  });
  return result;
}

function syncStudy(db,previous,next) {
  const upsert=db.prepare('INSERT INTO study_state VALUES (?,?) ON CONFLICT(key) DO UPDATE SET payload=excluded.payload');
  const remove=db.prepare('DELETE FROM study_state WHERE key=?');
  for(const key of studyKeys){
    if(isDeepStrictEqual(previous[key],next[key]))continue;
    if(next[key]===undefined)remove.run(key);
    else upsert.run(key,JSON.stringify(next[key]));
  }
  if(previous.collections===undefined&&next.collections!==undefined)upsert.run('hasCollections','true');
  if(previous.collections!==undefined&&next.collections===undefined)remove.run('hasCollections');

  const before=liveRows(previous),after=liveRows(next);
  const columns={
    collections:'sort_order,payload',
    courses:'sort_order,focus,payload',
    units:'course_id,sort_order,payload',
    quizzes:'unit_id,sort_order,payload',
    questions:'quiz_id,sort_order,payload'
  };
  const tables=Object.keys(columns);
  for(const table of tables){
    const oldRows=new Map(before[table].map(row=>[row[0],row]));
    const names=columns[table].split(',');
    const save=db.prepare(`INSERT INTO ${table} VALUES (?,${names.map(()=>'?').join(',')})
      ON CONFLICT(id) DO UPDATE SET ${names.map(name=>`${name}=excluded.${name}`).join(',')}`);
    for(const row of after[table]){
      if(!isDeepStrictEqual(oldRows.get(row[0]),row))save.run(...row.slice(0,-1),JSON.stringify(row.at(-1)));
    }
  }
  for(const table of tables.reverse()){
    const ids=new Set(after[table].map(row=>row[0]));
    const removeRow=db.prepare(`DELETE FROM ${table} WHERE id=?`);
    for(const [id] of before[table])if(!ids.has(id))removeRow.run(id);
  }
}

function syncAttempts(db,previous,next) {
  const before=new Map(previous.map((attempt,index)=>[attempt.id,{attempt,index}]));
  const upsert=db.prepare(`INSERT INTO attempts VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
    quiz_id=excluded.quiz_id, sort_order=excluded.sort_order, completed_ms=excluded.completed_ms,
    missed_only=excluded.missed_only, payload=excluded.payload`);
  const replaceResponse=db.prepare(`INSERT INTO attempt_responses VALUES (?,?,?,?,?,?,?)
    ON CONFLICT(attempt_id,question_index) DO UPDATE SET question_key=excluded.question_key, correct=excluded.correct,
    question_json=excluded.question_json, answer_json=excluded.answer_json, time_ms=excluded.time_ms`);
  const trimResponses=db.prepare('DELETE FROM attempt_responses WHERE attempt_id=? AND question_index>=?');
  next.forEach((attempt,index)=>{
    const old=before.get(attempt.id);
    before.delete(attempt.id);
    const changed=!old||!isDeepStrictEqual(old.attempt,attempt);
    if(!changed&&old.index===index)return;
    const {questions,answers,questionTimesMs,...header}=attempt;
    const attemptId=databaseId(attempt.id);
    upsert.run(attemptId,databaseId(attempt.quizId),index,Date.parse(attempt.completedAt),Number(Boolean(attempt.missedOnly)),JSON.stringify(header));
    if(!changed)return;
    questions.forEach((question,questionIndex)=>{
      const correct=resultCorrect(attempt,questionIndex,question);
      const time=questionTimesMs?.[questionIndex]??null;
      if(old&&isDeepStrictEqual(old.attempt.questions[questionIndex],question)&&
        isDeepStrictEqual(old.attempt.answers[questionIndex],answers[questionIndex])&&
        (old.attempt.questionTimesMs?.[questionIndex]??null)===time&&
        resultCorrect(old.attempt,questionIndex,question)===correct)return;
      const key=createHash('sha256').update(signature(question)).digest('hex');
      replaceResponse.run(attemptId,questionIndex,key,Number(correct),JSON.stringify(question),JSON.stringify(answers[questionIndex]),time);
    });
    if(old&&old.attempt.questions.length>questions.length)trimResponses.run(attemptId,questions.length);
  });
  const remove=db.prepare('DELETE FROM attempts WHERE id=?');
  for(const id of before.keys())remove.run(databaseId(id));
}

const jsonOrNull=value=>value===undefined?null:JSON.stringify(value);
function syncSession(db,previous,next,action) {
  if(isDeepStrictEqual(previous,next))return;
  if(!action&&!isDeepStrictEqual(previous?.mixedQuestions,next?.mixedQuestions)){
    if(next?.mixedQuestions)db.prepare("INSERT OR REPLACE INTO study_state VALUES ('activeMixedQuestions',?)").run(JSON.stringify(next.mixedQuestions));
    else db.exec("DELETE FROM study_state WHERE key='activeMixedQuestions'");
  }
  if(!next){
    db.exec('DELETE FROM active_questions; DELETE FROM active_session');
    return;
  }
  const {questionIds,answers,optionOrders,timing,mixedQuestions,...header}=next;
  const stored={...header,hasOptionOrders:optionOrders!==undefined};
  if(timing){
    const {questionMs,...clock}=timing;
    stored.timing=clock;
  }
  db.prepare('INSERT INTO active_session VALUES (1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').run(JSON.stringify(stored));
  const answer=id=>Object.hasOwn(answers,id)?jsonOrNull(answers[id]):null;
  const time=id=>timing?.questionMs&&Object.hasOwn(timing.questionMs,id)?timing.questionMs[id]:null;
  if(action){
    // Timers settle the previous question, and navigation initializes the destination.
    const update=db.prepare('UPDATE active_questions SET answer_json=?,time_ms=? WHERE question_id=?');
    const ids=new Set([previous.questionIds[previous.position],questionIds[next.position],action.questionId]);
    ids.delete(undefined);
    for(const id of ids)update.run(answer(id),time(id),databaseId(id));
    return;
  }
  db.exec('DELETE FROM active_questions');
  const insert=db.prepare('INSERT INTO active_questions VALUES (?,?,?,?,?)');
  questionIds.forEach((id,index)=>insert.run(databaseId(id),index,answer(id),optionOrders&&Object.hasOwn(optionOrders,id)?jsonOrNull(optionOrders[id]):null,time(id)));
}

function syncLibrary(db,previous,next,action) {
  if(!action){
    syncStudy(db,previous,next);
    syncAttempts(db,previous.attempts,next.attempts);
  }
  if(action&&!isDeepStrictEqual(previous.learningLoop,next.learningLoop)){
    if(next.learningLoop)db.prepare("INSERT OR REPLACE INTO study_state VALUES ('learningLoop',?)").run(JSON.stringify(next.learningLoop));
    else db.exec("DELETE FROM study_state WHERE key='learningLoop'");
  }
  syncSession(db,previous.activeSession,next.activeSession,action);
}

function verifyDatabase(db) {
  const integrity=db.prepare('PRAGMA quick_check').all();
  if(integrity.length!==1||integrity[0].quick_check!=='ok'||db.prepare('PRAGMA foreign_key_check').get()){
    throw new Error('SQLite library integrity check failed.');
  }
}

function createDatabase(file,library,empty) {
  return withDatabase(file,db=>transaction(db,()=>{
    db.exec(schema);
    db.exec(`PRAGMA application_id=${APPLICATION_ID}; PRAGMA user_version=${SCHEMA_VERSION}`);
    syncLibrary(db,empty,library);
    verifyDatabase(db);
    return readLibrary(db);
  }),{create:true});
}

function writeDatabase(file,previous,next,action) {
  withDatabase(file,db=>transaction(db,()=>syncLibrary(db,previous,next,action)));
}

module.exports={withDatabase,createDatabase,writeDatabase,readLibrary,verifyDatabase,databaseId};

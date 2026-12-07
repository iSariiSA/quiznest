const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const core=require('./core.cjs');
const {replaceFile,writeAtomic}=require('./local-files.cjs');
const {Recovery}=require('./recovery.cjs');
const sqlite=require('./library-sqlite.cjs');
const {repeatedMistakes}=require('./history-mistakes.cjs');

const quizActions=new Set(['answer','checkAnswer','position','flag','note','confidence','nextSection','beginSection']);
const sessionActions=new Set([...quizActions,'resume','pause','tick']);
const missing=error=>error.code==='ENOENT';

function copySession({mixedQuestions,...state},keepQuestions=true){
  const session=structuredClone(state);
  // The mixed question snapshot is immutable during lightweight session mutations.
  if(keepQuestions&&mixedQuestions)session.mixedQuestions=mixedQuestions;
  return session;
}

async function exists(file) {
  try{await fs.access(file);return true;}
  catch(error){if(missing(error))return false;throw error;}
}

async function readBackup(file) {
  return core.validateLibrary(JSON.parse(await fs.readFile(file,'utf8')));
}

function counts(library) {
  const quizzes=library.courses.flatMap(course=>course.units.flatMap(unit=>unit.quizzes));
  return {courses:library.courses.length,quizzes:quizzes.length,
    questions:quizzes.reduce((total,quiz)=>total+quiz.questions.length,0),attempts:library.attempts.length};
}

class Store {
  constructor(directory) {
    this.directory=directory;
    this.file=path.join(directory,'library.sqlite');
    this.marker=this.file+'.initialized';
    this.legacyFile=path.join(directory,'library.json');
    this.closeBackup=path.join(directory,'library-recovery.json');
    this.data=null;
    this.queue=Promise.resolve();
    this.notice='';
    this.dirty=false;
    this.recovery=new Recovery(directory);
  }

  async load(seed) {
    await fs.mkdir(this.directory,{recursive:true});
    if(await exists(this.file)){
      this.data=sqlite.withDatabase(this.file,db=>{
        sqlite.verifyDatabase(db);
        return core.validateLibrary(sqlite.readLibrary(db));
      });
      await this.markInitialized();
      return this.data;
    }
    if(await exists(this.marker)||await exists(this.closeBackup)){
      throw new Error('The SQLite library file is missing. Restore a saved Quiznet backup to continue.');
    }
    let library,primaryError;
    try{library=await readBackup(this.legacyFile);}
    catch(error){primaryError=error;}
    if(!library){
      try{
        library=await readBackup(this.legacyFile+'.bak');
        this.notice='Your library was migrated from its legacy backup. The original files are preserved.';
      }catch(error){
        if(!missing(primaryError)||!missing(error)|| (await this.recovery.list()).length){
          throw new Error('The existing library could not be read. Restore a valid Quiznet backup to continue.',{cause:error});
        }
        library=core.validateLibrary(seed?seed():core.emptyLibrary());
      }
    }
    await this.publish(library);
    this.data=library;
    return this.data;
  }

  async markInitialized() {
    if(!await exists(this.marker))await writeAtomic(this.marker,'Quiznet SQLite library\n');
  }

  async publish(library,{recover=false}={}) {
    // Close and validate the staged database before renaming it on Windows.
    const staged=this.file+'.'+randomUUID()+'.tmp';
    try{
      const reconstructed=core.validateLibrary(sqlite.createDatabase(staged,library,core.emptyLibrary()));
      if(!isDeepStrictEqual(reconstructed,library))throw new Error('The SQLite library did not round-trip correctly.');
      if(recover){
        await this.markInitialized();
        const archive=this.file+'.damaged-'+randomUUID();
        for(const suffix of ['','-journal','-wal','-shm']){
          const original=this.file+suffix;
          if(await exists(original))await replaceFile(original,archive+suffix);
        }
      }
      await replaceFile(staged,this.file);
      await this.markInitialized();
    }finally{
      await fs.rm(staged,{force:true});
    }
  }

  async recover(file) {
    const library=await readBackup(file);
    if(library.activeSession?.timing)library.activeSession.timing.runningSince=null;
    await this.publish(library,{recover:true});
    this.data=library;
    this.dirty=true;
    this.notice='Your library was restored from the selected backup.';
    return library;
  }

  async write(next,action) {
    sqlite.writeDatabase(this.file,this.data,next,action);
  }

  change(fn,{returnData=true,snapshotReason='daily',action=null,returnSession=false,preserveCurrent=false}={}) {
    const operation=this.queue.then(async()=>{
      const active=this.data.activeSession;
      const next=action?{...this.data,activeSession:active&&copySession(active)}:structuredClone(this.data);
      if(action&&require('./learning-loop.cjs').mayChange(this.data,action))next.learningLoop=require('./learning-loop.cjs').copyForAction(this.data,action);
      await fn(next);
      if(preserveCurrent)await writeAtomic(path.join(this.directory,`before-restore-${Date.now()}.json`),JSON.stringify(this.data));
      await this.recovery.snapshot(this.data,snapshotReason);
      await this.write(next,action);
      this.data=next;
      this.dirty=true;
      if(returnSession)return next.activeSession&&copySession(next.activeSession,false);
      if(returnData)return structuredClone(next);
    });
    this.queue=operation.catch(()=>{});
    return operation;
  }

  session(action,{returnData=false,returnSession=false,now}={}) {
    if(!sessionActions.has(action?.type))throw new Error('Choose a quiz action.');
    return this.change(data=>core.mutate(data,action,now),{action,returnData,returnSession});
  }

  inspect(fn) {
    const operation=this.queue.then(()=>fn(this.data));
    this.queue=operation.catch(()=>{});
    return operation;
  }

  replace(library,{preserveCurrent=false}={}) {
    return this.change(current=>{
      const valid=core.validateLibrary(library);
      for(const key of Object.keys(current))delete current[key];
      Object.assign(current,valid);
    },{snapshotReason:'restore',preserveCurrent});
  }

  saveRecoveryCopy() {
    return this.inspect(async data=>{
      if(!this.dirty)return;
      await writeAtomic(this.closeBackup,JSON.stringify(data));
      this.dirty=false;
    });
  }

  historyMistakes(filter,page) {
    return this.inspect(()=>sqlite.withDatabase(this.file,db=>repeatedMistakes(db,filter,page),{readOnly:true}));
  }

  check() {
    return this.inspect(async()=>{
      const checks=[];
      const sources=[
        ['Current library',()=>sqlite.withDatabase(this.file,db=>{
          sqlite.verifyDatabase(db);
          return core.validateLibrary(sqlite.readLibrary(db));
        },{readOnly:true})],
        ['Recovery copy',()=>readBackup(this.closeBackup)]
      ];
      for(const [name,read] of sources){
        try{checks.push({name,status:'valid',...counts(await read())});}
        catch(error){checks.push({name,status:missing(error)?'missing':'damaged',detail:missing(error)?'No file exists yet.':error.message});}
      }
      return checks;
    });
  }
}

module.exports={Store,quizActions,sessionActions};

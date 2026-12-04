const path=require('node:path');
const {Store}=require('../../src/store.cjs');
const {withDatabase,readLibrary}=require('../../src/library-sqlite.cjs');

function readStoredLibrary(profile) {
  return withDatabase(path.join(profile,'data','library.sqlite'),readLibrary,{readOnly:true});
}

async function replaceStoredLibrary(profile,library) {
  const store=new Store(path.join(profile,'data'));
  await store.load();
  await store.replace(library);
}

async function simulateLibraryWrite(app,options) {
  await app.evaluate(({app},options)=>{
    const require=process.getBuiltinModule('module').createRequire(app.getAppPath()+'/package.json');
    const {Store}=require('./src/store.cjs');
    const write=Store.prototype.write;
    Store.prototype.write=async function(next,action){
      if(!options.action||action?.type===options.action){
        if(options.delay)await new Promise(resolve=>setTimeout(resolve,options.delay));
        if(options.error){
          Store.prototype.write=write;
          throw new Error(options.error);
        }
      }
      return write.call(this,next,action);
    };
  },options);
}

module.exports={readStoredLibrary,replaceStoredLibrary,simulateLibraryWrite};

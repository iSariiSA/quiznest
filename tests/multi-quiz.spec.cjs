const {test,expect,_electron:electron}=require('@playwright/test');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const core=require('../src/core.cjs');
const {defaults}=require('../src/display-preferences.cjs');
const {readStoredLibrary}=require('./fixtures/storage.cjs');

let app,page,profile;
async function launch(){
  const env={...process.env,QUIZNET_TEST_DATA:profile};delete env.ELECTRON_RUN_AS_NODE;
  app=await electron.launch({args:[path.resolve(__dirname,'..')],env});
  page=await app.firstWindow();await expect(page.locator('#sidebar .brand')).toBeVisible();
}
async function bank(name){
  await page.locator('#sidebar [data-action=home]').click();
  await page.locator('.course-row button').filter({hasText:name}).click();
  await page.locator('[data-action=start]').click();
  await page.getByRole('dialog').getByRole('button',{name:'Timed exam',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Start quiz',exact:true}).click();
}
test.beforeEach(async()=>{
  profile=await fs.mkdtemp(path.join(os.tmpdir(),'quiznet-multi-ui-'));
  const data=core.emptyLibrary();
  for(const course of ['Mathematics','Physics'])core.importPacks(data,core.parseImport(JSON.stringify({course,unit:'Unit',title:course+' bank',sections:[
    {title:'First group',questions:Array.from({length:10},(_,i)=>({prompt:course+' question '+i,options:['Correct','Incorrect'],correctAnswer:0}))},
    {title:'Second group',questions:Array.from({length:10},(_,i)=>({prompt:course+' question '+(10+i),options:['Correct','Incorrect'],correctAnswer:0}))}
  ]})));
  await fs.mkdir(path.join(profile,'data'));
  await fs.writeFile(path.join(profile,'data/library.json'),JSON.stringify(data));
  await launch();
});
test.afterEach(async()=>{
  await app?.close();
  if(path.dirname(path.resolve(profile))!==path.resolve(os.tmpdir())||!path.basename(profile).startsWith('quiznet-multi-ui-'))throw new Error('Unexpected profile.');
  await fs.rm(profile,{recursive:true,force:true});
});

test('switch between two unfinished banks, reopen, and discard only the selected attempt',async()=>{
  await bank('Mathematics');
  await page.locator('[data-action=answer][data-index="0"]').click();
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await page.getByRole('button',{name:'Exit',exact:true}).click();
  await bank('Physics');
  await page.locator('[data-action=answer][data-index="1"]').click();
  await page.getByRole('button',{name:'Exit',exact:true}).click();
  await app.close();app=null;await launch();
  await page.getByRole('button',{name:'Saved attempts',exact:true}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.locator('.saved-attempt-row')).toHaveCount(2);
  await dialog.locator('.saved-attempt-row').filter({hasText:'Mathematics bank'}).getByRole('button',{name:'Resume',exact:true}).click();
  await expect(page.locator('.question-prompt')).toContainText('Mathematics question 1');
  const library=readStoredLibrary(profile);
  expect(Object.values(library.activeSession.answers)).toEqual([0]);
  expect(Object.values(library.pausedSessions[0].answers)).toEqual([1]);
  await page.getByRole('button',{name:'Exit',exact:true}).click();
  await page.getByRole('button',{name:'Saved attempts',exact:true}).click();
  await dialog.locator('.saved-attempt-row').filter({hasText:'Physics bank'}).getByRole('button',{name:'Discard attempt',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Discard attempt',exact:true}).click();
  await expect(page.getByRole('dialog').locator('.saved-attempt-row')).toHaveCount(1);
  expect(readStoredLibrary(profile).activeSession.answers).toEqual(library.activeSession.answers);
});

test('compose across courses with exact range and group counts, then finish and retry the snapshot',async()=>{
  await page.getByRole('button',{name:'Combined quiz',exact:true}).click();
  await page.locator('[data-composer-bank]').first().check();
  await page.locator('[data-composer-bank]').nth(1).check();
  const first=page.locator('.composer-source').first(),second=page.locator('.composer-source').nth(1);
  await first.locator('[data-source-field=distribution]').selectOption('ranges');
  await first.locator('[data-source-field=blockSize]').fill('10');
  await first.locator('[data-source-field=blockSize]').press('Tab');
  await expect(first.locator('[data-source-field=count]')).toHaveValue('2');
  await second.locator('[data-source-field=distribution]').selectOption('sections');
  await second.locator('[data-source-field=group][data-group="0"]').fill('2');
  await second.locator('[data-source-field=group][data-group="0"]').press('Tab');
  await second.locator('[data-source-field=group][data-group="1"]').fill('0');
  await second.locator('[data-source-field=group][data-group="1"]').press('Tab');
  await expect(page.locator('#composer-total')).toHaveValue('4');
  await page.getByRole('button',{name:'Review & start',exact:true}).click();
  await expect(page.getByRole('dialog')).toContainText('4 questions');
  await page.getByRole('dialog').getByRole('button',{name:'Start quiz',exact:true}).click();
  for(let i=0;i<4;i++){
    await page.locator('[data-action=answer][data-index="0"]').click();
    await page.getByRole('button',{name:i===3?'Finish':'Next',exact:true}).click();
  }
  await expect(page.locator('.score-value')).toHaveText('100%');
  const library=readStoredLibrary(profile),result=library.attempts.at(-1);
  expect(result.mixed.combined).toBe(true);
  expect(result.mixed.quizIds.filter(id=>id===library.courses[0].units[0].quizzes[0].id)).toHaveLength(2);
  expect(result.questions.filter(q=>q.prompt.startsWith('Physics')).every(q=>Number(q.prompt.split(' ').at(-1))<10)).toBe(true);
  await page.getByRole('button',{name:'Retry',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Start quiz',exact:true}).click();
  expect(readStoredLibrary(profile).activeSession.questionIds).toHaveLength(4);
});

test('distribute an explicit total and expose insufficient matching questions before start',async()=>{
  await page.getByRole('button',{name:'Combined quiz',exact:true}).click();
  await page.locator('[data-composer-bank]').first().check();
  await page.locator('[data-composer-bank]').nth(1).check();
  await page.locator('#composer-total').fill('13');
  const search=page.locator('#composer-search');
  await search.fill('physics');
  await expect(page.locator('.composer-bank')).toHaveCount(1);
  await expect(page.locator('.composer-bank')).toContainText('Physics');
  await expect(page.locator('#composer-total')).toHaveValue('13');
  await expect(page.locator('.composer-source')).toHaveCount(2);
  await search.fill('');
  await expect(page.locator('[data-composer-bank]:checked')).toHaveCount(2);
  await expect(page.getByRole('button',{name:'Review & start',exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Distribute total',exact:true}).click();
  await expect(page.locator('#composer-total')).toHaveValue('13');
  await expect(page.locator('.composer-source [data-source-count]').first()).toHaveText('7');
  await expect(page.locator('.composer-source [data-source-count]').nth(1)).toHaveText('6');
  await page.locator('.composer-source').first().locator('[data-source-field=filter]').selectOption('starred');
  await expect(page.getByRole('button',{name:'Review & start',exact:true})).toBeDisabled();
  await expect(page.locator('#composer-status')).toContainText('fewer matching');
  expect(readStoredLibrary(profile).activeSession).toBeNull();
});

test('Arabic composer keeps the plan and totals reachable at compact size',async({},testInfo)=>{
  await app.close();app=null;
  await fs.writeFile(path.join(profile,'display.json'),JSON.stringify({...defaults(),language:'ar',interfaceScale:115}));
  await launch();
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setBounds({width:800,height:680}));
  await page.locator('[data-action=compose]').click();
  await page.locator('[data-composer-bank]').first().check();
  await expect(page.locator('html')).toHaveAttribute('dir','rtl');
  expect(await page.locator('#main').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await page.locator('[data-action=composerReview]').scrollIntoViewIfNeeded();
  await expect(page.locator('[data-action=composerReview]')).toBeInViewport();
  const screenshot=testInfo.outputPath('composer-ar.png');await fs.mkdir(path.dirname(screenshot),{recursive:true});
  await fs.writeFile(screenshot,Buffer.from(await app.evaluate(async({BrowserWindow})=>(await BrowserWindow.getAllWindows()[0].capturePage()).toPNG().toString('base64')),'base64'));
});

test('main-process deadlines advance and complete a parked exam while another quiz stays open',async()=>{
  await page.locator('#sidebar [data-action=home]').click();
  await page.locator('.course-row button').filter({hasText:'Mathematics'}).click();
  await page.locator('[data-action=start]').click();
  const dialog=page.getByRole('dialog');
  for(const index of [0,1]){
    await dialog.locator('[name=sectionMinutes][data-section="'+index+'"]').fill('1');
    await dialog.locator('[name=sectionMinutes][data-section="'+index+'"]').press('Tab');
  }
  await dialog.getByRole('button',{name:'Start quiz',exact:true}).click();
  await page.locator('[data-action=answer][data-index="0"]').click();
  await page.getByRole('button',{name:'Exit',exact:true}).click();
  await bank('Physics');
  const before=readStoredLibrary(profile),current=before.activeSession.id,deadline=before.pausedSessions[0].exam.deadlineAt;
  await page.locator('[data-action=navigationHelp]').click();
  await app.evaluate((_,value)=>{Date.now=()=>value;},deadline+100);
  await expect.poll(()=>readStoredLibrary(profile).pausedSessions[0]?.exam.sectionIndex).toBe(1);
  await expect(page.locator('.question-prompt')).toContainText('Physics question 0');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button',{name:'Close',exact:true}).click();
  const last=readStoredLibrary(profile).pausedSessions[0].exam.deadlineAt;
  await app.evaluate((_,value)=>{Date.now=()=>value;},last+100);
  await expect.poll(()=>readStoredLibrary(profile).attempts.length).toBe(1);
  const completed=readStoredLibrary(profile);
  expect(completed.activeSession.id).toBe(current);
  expect(completed.pausedSessions).toHaveLength(0);
  expect(completed.attempts[0].score).toBe(1);
  await expect(page.locator('.question-prompt')).toContainText('Physics question 0');
});

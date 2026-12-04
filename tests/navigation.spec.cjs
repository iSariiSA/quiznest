const {command}=require('./ui-actions.cjs');
const {test,expect,_electron:electron}=require('@playwright/test');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const core=require('../src/core.cjs');
let app,page,directory;
const sample=[{prompt:'Which value equals 2 + 2?',options:['4','5'],correctAnswer:0},{type:'multiple-answer',prompt:'Select even values.',options:['2','3','4'],correctAnswers:[0,2]},...Array.from({length:4},(_,i)=>({prompt:`Is ${i*2} even?`,options:['Yes','No'],correctAnswer:0}))];
const shots=process.env.QUIZNET_SCREENSHOTS||path.resolve(__dirname,'../test-results/screenshots');
async function launch(){const env={...process.env,QUIZNET_TEST_DATA:directory};delete env.ELECTRON_RUN_AS_NODE;app=await electron.launch({executablePath:process.env.QUIZNET_ELECTRON_PATH||undefined,args:[path.resolve(__dirname,'..')],env});page=await app.firstWindow();await expect(page.locator('.brand')).toBeVisible();await page.getByRole('button',{name:'Library',exact:true}).click();}
async function library(){return page.evaluate(async()=>(await window.quiznet.get()).library);}
async function course(){await page.getByRole('button',{name:'Library',exact:true}).first().click();await page.locator('.course-row').getByRole('button').click();}
async function start(title){await page.getByRole('button',{name:`Start ${title}`,exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();}
const square=i=>page.locator(`.question-square[data-index="${i}"]`);
test.beforeAll(async()=>{
  directory=await fs.mkdtemp(path.join(os.tmpdir(),'quiznet-navigation-'));await fs.mkdir(path.join(directory,'data'));await fs.mkdir(shots,{recursive:true});
  const data=core.emptyLibrary();core.importPacks(data,core.parseImport(JSON.stringify({course:'Mathematics',unit:'Review',title:'Study map',questions:sample})));core.importPacks(data,core.parseImport(JSON.stringify({course:'Mathematics',unit:'Review',title:'Long practice',questions:Array.from({length:205},(_,i)=>({prompt:`Question ${i+1}: is two even?`,options:['Yes','No'],correctAnswer:0}))})));
  await fs.writeFile(path.join(directory,'data/library.json'),JSON.stringify(data,null,2));await launch();
});
test.afterAll(async()=>{await app?.close();await fs.rm(directory,{recursive:true,force:true});});

test('saved presets, compact colored navigation, flags, backups, and practice only missed questions',async()=>{
  const errors=[];const track=()=>page.on('pageerror',error=>errors.push(error.message));track();
  await course();const originalFile=await fs.readFile(path.join(directory,'data/library.sqlite'),'hex');await start('Study map');
  await expect(page.getByLabel('Preset',{exact:true})).toHaveValue('test');await page.getByLabel('Preset',{exact:true}).selectOption('practice');await expect(page.getByLabel('Answer feedback',{exact:true})).toHaveValue('instant');
  await page.getByRole('checkbox',{name:'Question squares',exact:true}).uncheck();await page.getByRole('checkbox',{name:'Progress bar',exact:true}).uncheck();await page.getByRole('checkbox',{name:'Flag for review',exact:true}).uncheck();
  await page.getByRole('button',{name:'Cancel',exact:true}).click();expect(await fs.readFile(path.join(directory,'data/library.sqlite'),'hex')).toBe(originalFile);
  await start('Study map');await page.getByLabel('Preset',{exact:true}).selectOption('practice');await page.getByRole('button',{name:'Save as…',exact:true}).click();await page.getByLabel('Preset name',{exact:true}).fill('Calm practice');await page.getByRole('button',{name:'Save preset',exact:true}).click();await expect(page.locator('#toast')).toHaveText('Preset saved.');
  await page.getByRole('checkbox',{name:'Show question timer',exact:true}).check();await expect(page.getByRole('button',{name:'Delete preset',exact:true})).toBeHidden();await page.getByRole('button',{name:'Save as…',exact:true}).click();await page.getByLabel('Preset name',{exact:true}).fill('Calm practice');await page.getByRole('button',{name:'Save preset',exact:true}).click();await expect(page.locator('#toast')).toHaveText('Preset saved.');expect((await library()).practicePresets).toHaveLength(1);
  await page.getByRole('button',{name:'Cancel',exact:true}).click();await app.close();await launch();track();await course();await start('Study map');await page.getByLabel('Preset',{exact:true}).selectOption({label:'Calm practice'});await expect(page.getByRole('checkbox',{name:'Show question timer',exact:true})).toBeChecked();await expect(page.getByLabel('Answer feedback',{exact:true})).toHaveValue('instant');
  await page.getByLabel('Preset',{exact:true}).selectOption('test');await page.getByRole('checkbox',{name:'Show total timer',exact:true}).uncheck();await page.getByRole('button',{name:'Save as…',exact:true}).click();await page.getByLabel('Preset name',{exact:true}).fill('Focused test');await page.getByRole('button',{name:'Save preset',exact:true}).click();await expect(page.locator('#toast')).toHaveText('Preset saved.');
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setBounds({width:760,height:560}));await page.screenshot({path:path.join(shots,'Quiznet-saved-presets.png')});
  await page.getByRole('dialog').getByRole('button',{name:'Start quiz',exact:true}).click();await expect(page.getByRole('timer')).toHaveCount(0);await expect(page.locator('.question-square')).toHaveCount(6);await expect(square(0)).toHaveAttribute('aria-current','step');await expect(square(1)).toHaveClass(/unanswered/);
  await page.locator('[data-action="answer"][data-index="0"]').click();await expect(square(0)).toHaveClass(/\banswered\b/);await expect(page.locator('.answer-feedback')).toHaveCount(0);await page.getByRole('button',{name:'Flag for review',exact:true}).click();await expect(square(0)).toHaveClass(/flagged/);
  await square(2).click();await expect(page.getByRole('progressbar',{name:'Question position'})).toHaveAttribute('aria-valuenow','3');await expect(square(0)).toHaveClass(/flagged/);await expect(square(2)).toHaveClass(/current/);await page.getByRole('button',{name:'Flag for review',exact:true}).click();await expect(page.getByRole('button',{name:'Review flags (2)',exact:true})).toBeVisible();
  await page.screenshot({path:path.join(shots,'Quiznet-question-squares.png')});
  for(let i=0;i<6;i++){
    await square(i).click();await expect(page.locator('#question-jump')).toHaveValue(String(i));
    const indices=i===1?[0]:[i===5?1:0];for(const index of indices)await page.locator(`[data-action="answer"][data-index="${index}"]`).click();
    await expect(square(i)).toHaveAttribute('aria-label',new RegExp('\\banswered\\b')); // Flags remain independent of answering.
  }
  const backup=path.join(directory,'with-flags-and-presets.json');await app.evaluate(({dialog},file)=>{dialog.showSaveDialog=async()=>({canceled:false,filePath:file});},backup);
  await command(page,'Settings');await page.getByRole('button',{name:'Save backup',exact:true}).click();await expect(page.locator('#toast')).toContainText('Backup saved');
  await app.close();await launch();track();await page.getByRole('button',{name:'Resume',exact:true}).click();await expect(square(0)).toHaveClass(/flagged/);await expect(square(2)).toHaveClass(/flagged/);expect((await library()).practicePresets).toHaveLength(2);
  await command(page,'Settings');await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});},backup);await page.getByRole('button',{name:'Restore',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Restore',exact:true}).click();await page.getByRole('button',{name:'Resume',exact:true}).click();
  await page.getByRole('button',{name:'Finish',exact:true}).click();await expect(page.getByRole('dialog')).toContainText('2 questions flagged');await page.getByRole('button',{name:'Review flags',exact:true}).click();await expect(page.locator('#question-jump')).toHaveValue('0');
  await page.locator('#question-jump').selectOption('5');await page.getByRole('button',{name:'Finish',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'Finish quiz',exact:true}).click();await expect(page.locator('.score-value')).toHaveText('67%');
  const initial=await library(),source=initial.attempts[0],original=JSON.stringify(initial.courses);await page.getByRole('button',{name:'Practice missed questions',exact:true}).click();await expect(page.getByRole('dialog')).toContainText('2 questions');await expect(page.getByLabel('Preset',{exact:true})).toHaveValue('practice');
  await page.getByLabel('Preset',{exact:true}).selectOption({label:'Calm practice'});await page.getByRole('button',{name:'Delete preset',exact:true}).click();await expect(page.getByLabel('Preset',{exact:true})).toHaveValue('custom');expect((await library()).practicePresets).toHaveLength(1);
  await page.getByLabel('Preset',{exact:true}).selectOption('practice');await page.getByRole('dialog').getByRole('button',{name:'Start quiz',exact:true}).click();await expect(page.locator('.question-square')).toHaveCount(2);await expect(page.locator('.question-prompt')).toContainText('Select even values.');
  await page.locator('[data-action="answer"][data-index="0"]').click();await page.locator('[data-action="answer"][data-index="2"]').click();await page.getByRole('button',{name:'Next',exact:true}).click();await expect(page.locator('.answer-feedback')).toContainText('Correct');await page.getByRole('button',{name:'Continue',exact:true}).click();
  await app.close();await launch();track();await page.getByRole('button',{name:'Resume',exact:true}).click();await expect(page.locator('.question-prompt')).toContainText('Is 6 even?');await page.locator('[data-action="answer"][data-index="0"]').click();await page.getByRole('button',{name:'Finish',exact:true}).click();await expect(page.locator('.score-value')).toHaveText('100%');await expect(page.getByRole('button',{name:'Practice missed questions',exact:true})).toHaveCount(0);
  const result=await library();expect(result.attempts).toHaveLength(2);expect(result.attempts[0]).toEqual(source);expect(result.attempts[1].missedOnly).toBe(true);expect(result.attempts[1].total).toBe(2);expect(JSON.stringify(result.courses)).toBe(original);await course();await expect(page.locator('.quiz-row').filter({hasText:'Study map'})).toContainText('Best 67%');expect(errors).toEqual([]);
});

test('hide optional navigation and flags; large quizzes keep question squares bounded and keyboard navigation works',async()=>{
  await course();await start('Long practice');await page.getByRole('checkbox',{name:'Question squares',exact:true}).uncheck();await page.getByRole('checkbox',{name:'Progress bar',exact:true}).uncheck();await page.getByRole('checkbox',{name:'Flag for review',exact:true}).uncheck();await page.getByRole('dialog').getByRole('button',{name:'Start quiz',exact:true}).click();
  await expect(page.locator('.question-square')).toHaveCount(0);await expect(page.getByRole('progressbar')).toHaveCount(0);await expect(page.getByRole('button',{name:'Flag for review',exact:true})).toHaveCount(0);
  await command(page,'Discard attempt…');await page.getByRole('dialog').getByRole('button',{name:'Discard attempt',exact:true}).click();await course();await start('Long practice');await page.getByRole('dialog').getByRole('button',{name:'Start quiz',exact:true}).click();await expect(page.locator('.question-square')).toHaveCount(100);
  await page.getByRole('button',{name:'Next question group',exact:true}).click();await expect(page.locator('#question-jump')).toHaveValue('100');await expect(page.locator('.question-square')).toHaveCount(100);await expect(square(100)).toHaveAttribute('aria-current','step');await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow','101');
  await page.getByRole('button',{name:'Next question group',exact:true}).click();await expect(page.locator('.question-square')).toHaveCount(5);await page.keyboard.press('ArrowRight');await expect(page.locator('#question-jump')).toHaveValue('201');expect(await page.evaluate(()=>document.querySelector('#main').scrollWidth<=document.querySelector('#main').clientWidth)).toBe(true);
});

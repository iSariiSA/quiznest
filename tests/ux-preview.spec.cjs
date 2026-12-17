const {test,expect,_electron:electron}=require('@playwright/test');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {demo}=require('../scripts/ux-demo.cjs');
const {defaults}=require('../src/display-preferences.cjs');
const core=require('../src/core.cjs');
let app,page,profile,errors;
const screenshots=path.resolve(__dirname,'../test-results/screenshots/ux');
async function launch(data=demo(),preferences={}){
  profile=await fs.mkdtemp(path.join(os.tmpdir(),'quiznet-ux-'));
  await fs.mkdir(path.join(profile,'data'));await fs.writeFile(path.join(profile,'data/library.json'),JSON.stringify(data));
  await fs.writeFile(path.join(profile,'display.json'),JSON.stringify({...defaults(),...preferences}));
  const env={...process.env,QUIZNET_TEST_DATA:profile};delete env.ELECTRON_RUN_AS_NODE;
  app=await electron.launch({args:[path.resolve(__dirname,'..')],env});page=await app.firstWindow();
  errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.locator('.home-heading').waitFor();
  expect(await app.evaluate(({app})=>app.getPath('userData'))).toBe(profile);
  await expect(page.locator('.home-page')).toBeVisible();
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setBounds({width:1280,height:850}));
}
async function shot(name){await fs.mkdir(screenshots,{recursive:true});await page.screenshot({path:path.join(screenshots,name+'.png')});}
async function noOverflow(){expect(await page.locator('#main').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);}
test.afterEach(async()=>{
  await app?.close();app=null;
  if(profile){if(path.dirname(profile)!==os.tmpdir()||!path.basename(profile).startsWith('quiznet-ux-'))throw new Error('Unexpected test profile.');await fs.rm(profile,{recursive:true,force:true});}
  expect(errors||[]).toEqual([]);
});
test('learning, library, flags and results have one clear route without changing study data',async()=>{
  await launch();const before=await fs.readFile(path.join(profile,'data/library.sqlite'),'hex');
  await expect(page.locator('.home-page button.primary')).toHaveCount(1);
  await shot('01-home-dark');await noOverflow();
  await page.getByRole('button',{name:'Library',exact:true}).click();
  await expect(page.locator('.library-course-meta')).toHaveCount(3);await shot('02-library-dark');
  await page.getByRole('button',{name:'Computer science',exact:true}).click();await shot('03-course');
  await page.getByRole('button',{name:'Start How programs think',exact:true}).click();await shot('04-quiz-setup');
  await page.getByRole('button',{name:'Cancel',exact:true}).click();
  await page.getByRole('button',{name:'History',exact:true}).click();await shot('05-history');
  await page.getByRole('button',{name:/How programs think.*Computer science/}).first().click();
  await expect(page.locator('.result-outcomes').getByText('Correct and flagged',{exact:true})).toBeVisible();
  await expect(page.locator('.result-outcomes>div').filter({hasText:'Correct and flagged'}).locator('dd')).toHaveText('1');
  await page.getByRole('button',{name:'Incorrect (2)',exact:true}).click();await expect(page.locator('.review-card')).toHaveCount(2);
  await page.getByRole('button',{name:'Flagged (1)',exact:true}).click();await expect(page.locator('.review-card')).toHaveCount(1);await expect(page.locator('.review-badge')).toContainText('Correct');
  await shot('06-result-flagged');
  expect(await fs.readFile(path.join(profile,'data/library.sqlite'),'hex')).toBe(before);
});
test('quiz keyboard, pause and resume work in a narrow study layout',async()=>{
  const d=demo(),quiz=d.courses[0].units[0].quizzes[0];core.mutate(d,{type:'start',quizId:quiz.id});
  await launch(d);await expect(page.locator('.home-page button.primary')).toHaveCount(1);
  await shot('07-resume-home');await page.getByRole('button',{name:'Resume quiz',exact:true}).click();
  await expect(page.locator('.answer-option').first()).toBeVisible();
  await page.locator('body').dispatchEvent('keydown',{key:'1',code:'Digit1',bubbles:true});await expect(page.locator('.answer-option.chosen')).toHaveCount(1);
  await page.getByRole('button',{name:'Flag for review',exact:true}).click();await shot('08-question-desktop');
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setBounds({width:760,height:560}));await noOverflow();await shot('09-question-narrow');
  await page.keyboard.press('ArrowRight');await expect(page.locator('[data-quiz-position]')).toContainText('2');
  await page.getByRole('button',{name:'Exit',exact:true}).click();await page.getByRole('button',{name:'Infinite Learning',exact:true}).click();
  await page.getByRole('button',{name:'Resume quiz',exact:true}).click();
  await expect(page.locator('[data-quiz-position]')).toContainText('2');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('.answer-option.chosen')).toHaveCount(1);await expect(page.getByRole('button',{name:'Flag for review',exact:true})).toHaveAttribute('aria-pressed','true');
});
test('Arabic, light theme and phone sized content keep usable controls and course enrollment',async()=>{
  await launch(demo(),{language:'ar',theme:'light'});await expect(page.locator('html')).toHaveAttribute('dir','rtl');
  await shot('10-home-arabic-light');
  await page.locator('[data-action=loopCourse]').first().click();
  await expect(page.locator('#temporary-graduation')).toBeHidden();
  await page.locator('[name=loopMode]').selectOption('temporary');await expect(page.locator('#temporary-graduation')).toBeVisible();
  await shot('11-learning-controls-arabic');await page.getByRole('dialog').locator('[data-action=closeModal]').first().click();
  await page.locator('.app-nav [data-action=home]').click();await shot('12-library-arabic-light');
  await page.getByRole('button',{name:'اللغة العربية',exact:true}).click();await page.locator('[data-action=start]').first().click();
  await page.getByRole('dialog').locator('button[type=submit]').click();
  await page.locator('body').dispatchEvent('keydown',{key:'١',code:'Digit1',bubbles:true});await expect(page.locator('.answer-option.chosen')).toHaveCount(1);
  await page.keyboard.press('ArrowLeft');await expect(page.locator('#question-jump')).toHaveValue('1');
  await shot('13-question-arabic-light');
  await page.setViewportSize({width:430,height:800});await noOverflow();await shot('14-question-phone-arabic');
  await page.locator('[data-action=pause]').click();await page.locator('.sidebar-bottom [data-action=settings]').click();
  await noOverflow();await shot('15-settings-phone-arabic');
});
test('empty library and disabled review still explain the next action',async()=>{
  await launch(core.emptyLibrary());await expect(page.locator('[data-action=loopStart]')).toBeDisabled();
  await expect(page.getByRole('button',{name:'Browse library',exact:true}).first()).toBeVisible();
  await shot('16-home-empty');await page.getByRole('button',{name:'Library',exact:true}).click();await noOverflow();await shot('17-library-empty');
});

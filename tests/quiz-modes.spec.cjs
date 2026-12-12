const {test,expect,_electron:electron}=require('@playwright/test');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const core=require('../src/core.cjs');
const {readStoredLibrary}=require('./fixtures/storage.cjs');

test('the three labeled mode controls compose a mixed timed exam with confidence and saved skipped questions',async()=>{
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'quiznet-modes-ui-'));
  let app;
  try{
    const library=core.emptyLibrary(),base=Date.now();
    const seed=(unit,title,prompts)=>core.importPacks(library,core.parseImport(JSON.stringify({
      course:'Networks',unit,title,questions:prompts.map(prompt=>({prompt,options:['Correct answer','Wrong answer'],correctAnswer:0}))
    })));
    seed('First unit','Networks basics',['Addressing','Routing']);
    seed('Second unit','Network devices',['Routing','Switching','Wireless']);
    const first=library.courses[0].units[0].quizzes[0];
    core.mutate(library,{type:'start',quizId:first.id},base-2000);
    for(const [index,q] of first.questions.entries())core.mutate(library,{type:'answer',questionId:q.id,answer:index?0:1},base-1000);
    core.mutate(library,{type:'finish'},base-500);
    await fs.mkdir(path.join(profile,'data'));
    await fs.writeFile(path.join(profile,'data/library.json'),JSON.stringify(library));
    const env={...process.env,QUIZNET_TEST_DATA:profile};
    delete env.ELECTRON_RUN_AS_NODE;
    app=await electron.launch({args:[path.resolve(__dirname,'..')],env});
    const page=await app.firstWindow();
    await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setBounds({width:760,height:560}));
    await page.getByRole('button',{name:'Library',exact:true}).click();
    await page.locator('.course-row button').click();
    await page.getByRole('button',{name:'Start Networks basics',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Before you start'});
    const mix=dialog.getByRole('button',{name:'Mixed practice',exact:true});
    const confidence=dialog.getByRole('button',{name:'Answer confidence',exact:true});
    const exam=dialog.getByRole('button',{name:'Timed exam',exact:true});
    await expect(dialog.locator('.start-mode-tools button')).toHaveCount(3);
    await expect(mix).toHaveText('Mixed practice');
    await expect(mix.locator('.mode-label')).toBeVisible();
    await mix.hover();
    const tooltip=dialog.locator('#toggleQuizMode-mixed-tip');
    await expect(tooltip).toBeHidden({timeout:300});
    await expect(tooltip).toBeVisible();
    await mix.click();
    const questionCount=dialog.getByRole('spinbutton',{name:'Questions',exact:true});
    await questionCount.fill('3');
    await questionCount.press('Tab');
    await expect(dialog.locator('#start-question-count')).toHaveText('3 questions');
    await expect(dialog.locator('#mix-breakdown')).toHaveText('1 Recent mistakes · 2 Unseen questions');
    await confidence.click();
    await exam.click();
    const minutes=dialog.getByRole('spinbutton',{name:'Minutes',exact:true});
    await minutes.fill('1');
    await minutes.press('Tab');
    await expect(dialog.getByRole('combobox',{name:'Answer feedback'})).toBeDisabled();
    await expect(confidence).toHaveAttribute('aria-pressed','true');
    await expect(mix).toHaveAttribute('aria-pressed','true');
    await expect(exam).toHaveAttribute('aria-pressed','true');
    expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
    await dialog.locator('.modal-body').evaluate(el=>{el.scrollTop=0;});
    await expect(minutes).toBeInViewport({ratio:1});
    await page.screenshot({path:test.info().outputPath('quiz-modes.png')});
    await dialog.getByRole('button',{name:'Start quiz',exact:true}).click();

    const prompt=page.locator('.question-prompt');
    await expect(prompt).toContainText('Addressing');
    await expect(page.getByRole('timer',{name:'Exam time remaining'})).toBeVisible();
    await page.getByRole('button',{name:'Guessed',exact:true}).click();
    await page.locator('[data-action="answer"][data-index="0"]').click();
    await expect(page.locator('.answer-feedback')).toHaveCount(0);
    await page.getByRole('button',{name:'Next',exact:true}).click();
    await expect(prompt).toContainText('Switching');
    await page.getByRole('button',{name:'Confident',exact:true}).click();
    await page.locator('[data-action="answer"][data-index="1"]').click();
    await page.getByRole('button',{name:'Next',exact:true}).click();
    await expect(prompt).toContainText('Wireless');
    const deadline=readStoredLibrary(profile).activeSession.exam.deadlineAt;
    await app.evaluate((_,deadline)=>{Date.now=()=>deadline+500;},deadline);
    await expect(page.locator('.exam-result-detail')).toHaveText('Time expired · 1 unanswered');
    await expect(page.locator('.score-value')).toHaveText('33%');
    await page.getByRole('button',{name:'Correct by guessing (1)',exact:true}).click();
    await expect(page.locator('.review-card')).toContainText('Addressing');
    await page.getByRole('button',{name:'Incorrect with confidence (1)',exact:true}).click();
    await expect(page.locator('.review-card')).toContainText('Switching');
    await page.getByRole('button',{name:'Unanswered (1)',exact:true}).click();
    await expect(page.locator('.review-card .unanswered-response')).toHaveText('Your answerNo answer');
    const result=readStoredLibrary(profile).attempts.at(-1);
    expect(result.answers).toEqual([0,1,null]);
    expect(result.mixed.quizIds).toHaveLength(3);
    expect(Date.parse(result.completedAt)).toBe(deadline);
    await page.getByRole('button',{name:'History',exact:true}).click();
    await page.locator('[data-history-filter="mode"]').selectOption('exam');
    await expect(page.locator('.history-row')).toHaveCount(1);
    await expect(page.locator('.history-row')).toContainText('Timed exam');
  }finally{
    await app?.close();
    const resolved=path.resolve(profile);
    if(path.dirname(resolved)!==path.resolve(os.tmpdir())||!path.basename(resolved).startsWith('quiznet-modes-ui-'))throw new Error('Unexpected test directory.');
    await fs.rm(resolved,{recursive:true,force:true});
  }
});

test('a timed exam that expires while Quiznet is closed is submitted once on launch',async()=>{
  const profile=await fs.mkdtemp(path.join(os.tmpdir(),'quiznet-modes-ui-'));
  let app;
  try{
    const library=core.emptyLibrary(),started=Date.now()-120000;
    core.importPacks(library,core.parseImport(JSON.stringify({title:'Exam on restart',
      questions:['Saved answer','Skipped answer'].map(prompt=>({prompt,options:['Correct','Wrong'],correctAnswer:0}))})));
    const quiz=library.courses[0].units[0].quizzes[0];
    core.mutate(library,{type:'start',quizId:quiz.id,exam:{minutes:1,count:2}},started);
    core.mutate(library,{type:'answer',questionId:quiz.questions[0].id,answer:0},started+4000);
    core.mutate(library,{type:'pause'},started+5000);
    await fs.mkdir(path.join(profile,'data'));
    await fs.writeFile(path.join(profile,'data/library.json'),JSON.stringify(library));
    const env={...process.env,QUIZNET_TEST_DATA:profile};
    delete env.ELECTRON_RUN_AS_NODE;
    app=await electron.launch({args:[path.resolve(__dirname,'..')],env});
    const page=await app.firstWindow();
    await expect(page.locator('.result-summary h1')).toHaveText('Exam on restart');
    await expect(page.locator('.exam-result-detail')).toHaveText('Time expired · 1 unanswered');
    const saved=readStoredLibrary(profile);
    expect(saved.activeSession).toBe(null);
    expect(saved.attempts).toHaveLength(1);
    expect(saved.attempts[0].elapsedSeconds).toBe(5);
    expect(saved.attempts[0].answers).toEqual([0,null]);
  }finally{
    await app?.close();
    const resolved=path.resolve(profile);
    if(path.dirname(resolved)!==path.resolve(os.tmpdir())||!path.basename(resolved).startsWith('quiznet-modes-ui-'))throw new Error('Unexpected test directory.');
    await fs.rm(resolved,{recursive:true,force:true});
  }
});

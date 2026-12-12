// Navigate through the same creation and settings entry points used in the app.
async function command(page,name){
  if(name==='Settings'){
    if(await page.locator('body[data-page="quiz"]').count())await page.getByRole('button',{name:'Exit',exact:true}).click();
    await page.getByRole('button',{name:'Settings',exact:true}).click();
    return page.getByRole('button',{name:'Data & recovery settings',exact:true}).click();
  }
  if(name==='New course…'){
    await page.getByRole('button',{name:'Add to library',exact:true}).click();
    return page.getByRole('menuitem',{name,exact:true}).click();
  }
  if(name==='New unit…'){
    await page.getByRole('button',{name:'Course actions',exact:true}).click();
    return page.getByRole('menuitem',{name,exact:true}).click();
  }
  if(name==='Discard attempt…'){
    await page.getByRole('button',{name:'Quiz actions',exact:true}).click();
    return page.getByRole('menuitem',{name,exact:true}).click();
  }
  if(name==='Help'){
    await page.getByRole('button',{name:'Settings',exact:true}).click();
    await page.getByRole('button',{name:'Help settings',exact:true}).click();
    return page.getByRole('button',{name:'Open help',exact:true}).click();
  }
  if(!['New quiz…','Prepare a quiz…','Import…'].includes(name))throw new Error(`Unknown UI command: ${name}`);
  const entry=page.locator('.top-actions [data-action="newQuiz"], .breadcrumbs [data-action="newQuiz"], .top-actions [data-action="libraryCreateMenu"]');
  await entry.waitFor({state:'visible'});
  const create=(await entry.getAttribute('data-action'))==='libraryCreateMenu';await entry.click();
  if(create)await page.getByRole('menuitem',{name:'New quiz…',exact:true}).click();
  if(name==='Prepare a quiz…')await page.getByRole('button',{name:'Prepare with an agent',exact:true}).click();
  if(name==='Import…')await page.getByRole('button',{name:'Import file',exact:true}).click();
}
async function isolateClipboard(app){
  await app.evaluate(({clipboard})=>{
    let text='';
    clipboard.writeText=value=>{text=value;};
    clipboard.readText=()=>text;
  });
}
// At fractional Windows scaling, a 760 DIP minimum can round to a 762 CSS
// pixel viewport. Pin only tests which assert exact CSS pixel dimensions.
function launchExactViewport(electron,directory) {
  const env={...process.env,QUIZNET_TEST_DATA:directory};
  delete env.ELECTRON_RUN_AS_NODE;
  return electron.launch({
    executablePath:process.env.QUIZNET_ELECTRON_PATH||undefined,
    args:['--force-device-scale-factor=1',require('node:path').resolve(__dirname,'..')],
    env
  });
}
module.exports={command,isolateClipboard,launchExactViewport};

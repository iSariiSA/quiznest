const {test, expect, _electron: electron} = require('@playwright/test');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const core = require('../src/core.cjs');
const {readStoredLibrary} = require('./fixtures/storage.cjs');

for (const [transition, early] of [['auto', false], ['manual', false], ['manual', true]]) {
  test(`sectioned exam locks ${early ? 'submitted' : 'expired'} answers and uses ${transition} transitions`, async () => {
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'quiznet-sections-'));
    let app;
    try {
      const library = core.emptyLibrary();
      const source = await fs.readFile(path.resolve(__dirname, '../examples/sectioned-exam.json'), 'utf8');
      core.importPacks(library, core.parseImport(source));
      await fs.mkdir(path.join(profile, 'data'));
      await fs.writeFile(path.join(profile, 'data/library.json'), JSON.stringify(library));
      const env = {...process.env, QUIZNET_TEST_DATA: profile};
      delete env.ELECTRON_RUN_AS_NODE;
      app = await electron.launch({args: [path.resolve(__dirname, '..')], env});
      const page = await app.firstWindow();
      await page.getByRole('button', {name: 'Library', exact: true}).click();
      await page.locator('.course-row button').click();
      await page.getByRole('button', {name: 'Start Practice with timed sections', exact: true}).click();
      const setup = page.getByRole('dialog', {name: 'Before you start'});
      const firstMinutes = setup.locator('[name="sectionMinutes"][data-section="0"]');
      await expect(firstMinutes).toBeVisible();
      await expect(setup).toContainText('Mathematics');
      await expect(setup).toContainText('Physics');
      await expect(firstMinutes).toHaveValue('6');
      const secondMinutes = setup.locator('[name="sectionMinutes"][data-section="1"]');
      const secondSeconds = setup.locator('[name="sectionSeconds"][data-section="1"]');
      await expect(secondMinutes).toHaveValue('13');
      await expect(secondSeconds).toHaveValue('45');
      await secondSeconds.fill('0');
      await firstMinutes.fill('1');
      await setup.locator('[name="sectionMinutes"][data-section="1"]').fill('2');
      await setup.locator('[name="sectionTransition"]').selectOption(transition);
      await expect(setup.locator('#start-summary-details')).toContainText('3 min');
      await setup.getByRole('button', {name: 'Start quiz', exact: true}).click();
      await expect(page.locator('.question-prompt')).toContainText('prime');
      await expect(page.locator('[data-action="search"]:visible')).toHaveCount(0);
      await expect(page.getByRole('button', {name:'Settings', exact:true})).toHaveCount(0);
      await page.keyboard.press('Control+k');
      await expect(page.locator('#search-input')).toHaveCount(0);
      await page.locator('[data-action="answer"][data-index="1"]').click();
      await expect.poll(() => Object.values(readStoredLibrary(profile).activeSession.answers)).toContain(1);
      if (early) {
        await page.getByRole('button', {name:'Flag for review'}).click();
        await page.getByRole('button', {name:'Quiz actions'}).click();
        await page.getByRole('menuitem', {name:'End section'}).click();
        const confirm = page.getByRole('dialog', {name:'End section'});
        await expect(confirm).toContainText('1 unanswered in this section.');
        await confirm.getByRole('button', {name:'Cancel'}).click();
        await expect(page.locator('.question-prompt')).toContainText('prime');
        await page.getByRole('button', {name:'Next', exact:true}).click();
        await page.getByRole('button', {name:'End section', exact:true}).click();
        await confirm.getByRole('button', {name:'End section', exact:true}).click();
      } else {
        const deadline = readStoredLibrary(profile).activeSession.exam.deadlineAt;
        await app.evaluate((_, value) => { Date.now = () => value; }, deadline + 100);
      }
      if (transition === 'manual') {
        const start = page.locator('[data-action="beginSection"]');
        await expect(start).toBeVisible();
        expect(readStoredLibrary(profile).activeSession.exam.deadlineAt).toBeNull();
        await start.click();
      }
      await expect(page.locator('.question-prompt')).toContainText('electric current');
      await expect(page.locator('[data-action="reviewFlags"]:visible')).toHaveCount(0);
      await expect(page.locator('.question-square')).toHaveCount(1);
      await page.keyboard.press('ArrowLeft');
      await expect(page.locator('.question-prompt')).toContainText('electric current');
      if (early) {
        await page.getByRole('button', {name:'Submit exam', exact:true}).click();
        await page.getByRole('dialog').getByRole('button', {name:'Submit exam', exact:true}).click();
      } else {
        const lastDeadline = readStoredLibrary(profile).activeSession.exam.deadlineAt;
        await app.evaluate((_, value) => { Date.now = () => value; }, lastDeadline + 100);
      }
      await expect(page.locator('.score-value')).toHaveText('33%');
      await page.locator('.section-results summary').click();
      await expect(page.locator('.section-results li').first()).toContainText('1 of 2 correct');
      await expect(page.locator('.section-results li').last()).toContainText('0 of 1 correct');
      expect(readStoredLibrary(profile).attempts.at(-1).answers).toEqual([1, null, null]);
    } finally {
      await app?.close();
      const resolved = path.resolve(profile);
      if (path.dirname(resolved) !== path.resolve(os.tmpdir()) || !path.basename(resolved).startsWith('quiznet-sections-')) {
        throw new Error('Unexpected test directory.');
      }
      await fs.rm(resolved, {recursive: true, force: true});
    }
  });
}

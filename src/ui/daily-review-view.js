const dailyReview=window.QuiznetDailyReview;
// Both dashboards refresh when a card becomes due or the local date changes.
// Home also shows time-sensitive Learning Loop counts, refreshed each minute.
let reviewClock;
function rememberReviewClock(info,now) {
  reviewClock = {now,nextDue:info.nextDue,day:dailyReview.dayKey(now)};
}
function refreshReviewClock() {
  if (!data || !reviewClock || busy || modal || menu || !['home','dailyReview'].includes(view.page)) return;
  const now = Date.now();
  const due = reviewClock.nextDue !== null && now >= reviewClock.nextDue;
  const newMinute = view.page === 'home' && Math.floor(now/60000) !== Math.floor(reviewClock.now/60000);
  if (!due && !newMinute && now >= reviewClock.now && dailyReview.dayKey(now) === reviewClock.day) return;
  const action = document.activeElement?.dataset.action;
  render();
  if (action) document.querySelector('[data-action="' + action + '"]')?.focus();
}
function dailyReviewView(){
  const now=Date.now(),info=dailyReview.summary(data,now),s=info.state,ready=Boolean(info.remaining&&(s.active||info.next));
  rememberReviewClock(info,now);
  const heading=!s.quizIds.length?tr("A little review, every day"):!info.remaining?tr("Your daily limit is complete"):!info.next&&!s.active?tr("You’re caught up for now"):tr("Keep what you learn");
  const message=!s.quizIds.length?tr("Choose quizzes from your library. Quiznet brings back difficult questions sooner and spaces out the ones you know."):!info.remaining?tr("Your progress is saved. Your allowance resets at local midnight; overdue questions stay available."):!info.next&&!s.active?(info.nextDue?tr("Next review: {value0}.",{value0:i18n.date(info.nextDue,{dateStyle:"medium",timeStyle:"short"})}):tr("Add more quizzes to keep reviewing.")):tr("Review due questions first, then try new ones. Stop whenever you like; each answer is saved.");
  return `<section class="daily-review-home"><p class="eyebrow">${trHtml("Daily review",{})}</p><h1>${heading}</h1><p class="muted">${esc(message)}</p><div class="daily-stats"><div><strong>${info.done}<small> / ${s.limit}</small></strong><span>${trHtml("Reviewed today",{})}</span></div><div><strong>${info.due}</strong><span>${trHtml("Due now",{})}</span></div><div><strong>${info.fresh}</strong><span>${trHtml("New questions",{})}</span></div></div><progress class="daily-progress" value="${Math.min(info.done,s.limit)}" max="${s.limit}" aria-label="${trHtml("Daily review progress",{})}"></progress><div class="button-row">${ready?button(s.active?tr("Continue review"):tr("Start review"),'reviewBegin','primary'):''}${button(s.quizIds.length?tr("Review settings"):tr("Choose quizzes"),'reviewSettings',ready?'secondary':'primary')}${button(tr("Mistake notebook"),'notebook','secondary')}</div><p class="daily-limit-note muted">${trHtml("Up to {value11} reviews a day · Repeated questions count toward your limit · Works offline",{value11:s.limit})}</p><div class="daily-how"><h2>${trHtml("A schedule that follows your answers",{})}</h2><p>${trHtml("Answer, check the explanation, then choose",{})} <strong>${trHtml("Again, Hard, Good, or Easy",{})}</strong>${trHtml(". Each button shows when the question will return. Incorrect answers use Again.",{})}</p><p class="muted">${trHtml("Your review schedule and daily count are included in library backups. Regular quiz scores and History stay separate.",{})}</p></div></section>`;
}
function dailyReviewSettings(){
  const s=data.dailyReview||dailyReview.defaults(),quizzes=flatten(),returnToSettings=view.page==='settings';
  showModal(tr("Daily review settings"),`<label>${trHtml("Daily review limit",{})}<input name="limit" type="number" min="1" max="1000" step="1" required value="${s.limit}"></label><p class="muted">${trHtml("Maximum rated answers per day, including repeats. Starts fresh at local midnight. Changing this does not reset today’s count.",{})}</p><fieldset class="daily-quiz-picker"><legend>${trHtml("Quizzes to review",{})}</legend>${quizzes.length?quizzes.map(({course,unit,quiz})=>`<label><input type="checkbox" name="reviewQuiz" value="${esc(quiz.id)}" ${s.quizIds.includes(quiz.id)?'checked':''}><span><strong>${esc(quiz.title)}</strong><small>${esc(course.title)} / ${esc(unit.title)} · ${plural(quiz.questions.length,'question')}</small></span></label>`).join(''):`<p class="muted">${trHtml("Add a quiz to your Library first.",{})}</p>`}</fieldset><p class="muted">${trHtml("Unchecking a quiz pauses its reviews and keeps its schedule. Unchanged questions keep their schedule after edits. Changed questions start fresh.",{})}</p>`,modalButtons(tr("Save settings")),async values=>{await change({type:'reviewSettings',limit:Number(values.get('limit')),quizIds:values.getAll('reviewQuiz')});await navigate(returnToSettings?'settings':'dailyReview');});
}
function dailyReviewQuestion(){
  const item=dailyReview.current(data);if(!item)return dailyReviewView();
  return dailyReviewSurface(item,data.dailyReview.active,dailyReview.progress(data.dailyReview),dailyReview.intervals(data.dailyReview.cards.find(c=>c.questionId===item.question.id)));
}
function dailyReviewSurface(item,a,info,intervals){
  const q=item.question,correct=a.checked&&questionModel.reviewedCorrect(q,a.answer,a.selfCorrected);
  return `<section class="daily-session"><div class="daily-session-top"><p class="eyebrow">${trHtml("{value0} / {value1} reviewed today",{value0:info.done,value1:info.state.limit})}</p>${button(tr("Pause review"),'dailyReview','secondary')}</div><p class="muted daily-source">${esc(item.course.title)} / ${esc(item.unit.title)} / ${esc(item.quiz.title)}</p>${reviewQuestionCard('daily',q,a,trHtml("Review question",{}))}${a.checked?`<section class="daily-feedback" aria-label="${trHtml("Answer feedback",{})}"><h2 class="${correct?'right-answer':'wrong-answer'}">${correct?tr("Correct"):tr("Incorrect — let’s revisit this")}</h2>${!correct||!questionModel.isChoice(q)?`<div class="right-answer"><strong>${trHtml("Correct answer",{})}</strong>${responseCorrectContent(q)}</div>`:''}${q.explanation?`<div class="explanation">${rich(q.explanation,q)}</div>`:''}${writtenReviewControls(q,a.answer,{source:"daily",token:a.token},a.selfCorrected)}<h3>${trHtml("How did that feel?",{})}</h3><div class="daily-ratings">${[['again',tr("Again"),tr("10 min"),tr("I forgot")],['hard',tr("Hard"),i18n.count(intervals.hard,'day'),tr("A difficult recall")],['good',tr("Good"),i18n.count(intervals.good,'day'),tr("I remembered")],['easy',tr("Easy"),i18n.count(intervals.easy,'day'),tr("Effortless")]].map(([rating,label,when,hint])=>button(`<strong>${label}</strong><span>${when}</span><small>${hint}</small>`,'reviewRate',`secondary daily-rating ${rating}`,`data-rating="${rating}" ${!correct&&rating!=='again'?'disabled':''}`)).join('')}</div><p class="muted">${trHtml("{value5} If you reach your daily limit, remaining reviews wait until tomorrow.",{value5:correct?tr("Choose how easily you recalled the answer."):tr("Choose Again to practise this question in 10 minutes.")})}</p></section>`:reviewCheckButton('daily',q,a.answer,questionModel.isChoice(q)?trHtml("Choose first. Rate after seeing the answer.",{}):trHtml("Answer first. Rate after seeing the answer.",{}))}</section>`;
}
async function advanceDailyReview(){
  const info=dailyReview.summary(data);
  if(info.remaining&&info.next){try{await change({type:'reviewBegin'});await navigate('reviewQuestion');$('.question-prompt')?.focus();return;}catch(error){await navigate('dailyReview');throw error;}}
  await navigate('dailyReview');$('#content h1')?.setAttribute('tabindex','-1');$('#content h1')?.focus();
}
setInterval(refreshReviewClock,15000);

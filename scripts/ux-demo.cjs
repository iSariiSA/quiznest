// Synthetic material shared by the isolated preview and visual checks.
const core=require('../src/core.cjs');
function demo(){
  const data=core.emptyLibrary();
  const packs=[
    {course:'Computer science',unit:'01 · Foundations',title:'How programs think',questions:[
      {prompt:'Which structure follows “last in, first out”?',options:['Stack','Queue','Set','Tree'],correctAnswer:0,explanation:'A stack removes the most recently added item first. Think of a pile of plates.'},
      {prompt:'Which operations can change a list?',type:'multiple-answer',options:['Append an item','Read its length','Remove an item','Compare two values'],correctAnswers:[0,2],explanation:'Appending and removing change the list. Reading and comparing do not.'},
      {prompt:'What does this function return?',format:'markdown',code:'function double(value) {\n  return value * 2;\n}\ndouble(7);',language:'javascript',options:['7','14','49','undefined'],correctAnswer:1,explanation:'The input 7 is multiplied by 2.'},
      {prompt:'Name the search that repeatedly halves a sorted range.',type:'written-answer',acceptedAnswers:['binary search'],explanation:'Binary search discards half the remaining range at each step.'},
      {prompt:'Match each structure to its behavior.',type:'matching',pairs:[{left:'Stack',right:'Last in, first out'},{left:'Queue',right:'First in, first out'},{left:'Set',right:'Unique values'}]},
      {prompt:'A function can return a value.',type:'true-false',options:['True','False'],correctAnswer:0}
    ]},
    {course:'Mathematics',unit:'01 · Essentials',title:'Patterns and probability',questions:[
      {prompt:'A fair coin is tossed twice. What is the probability of two heads?',options:['1/4','1/2','3/4','1'],correctAnswer:0,explanation:'HH is one of four equally likely outcomes: HH, HT, TH, TT.'},
      {prompt:'What is the next number: 2, 4, 8, 16, …?',options:['32','24','18','64'],correctAnswer:0},
      {prompt:'Which numbers are prime?',type:'multiple-answer',options:['2','4','5','9'],correctAnswers:[0,2]}
    ]},
    {course:'اللغة العربية',unit:'أساسيات اللغة',title:'مراجعة القواعد',questions:[
      {prompt:'أيّ الكلمات التالية اسم؟',options:['كتاب','يكتب','اكتب','لم'],correctAnswer:0,explanation:'«كتاب» اسم يدل على شيء، ولا يرتبط بزمن.'},
      {prompt:'ما علامة رفع الفاعل الأصلية؟',options:['الضمة','الفتحة','الكسرة','السكون'],correctAnswer:0}
    ]}
  ];
  for(const pack of packs)core.importPacks(data,core.parseImport(JSON.stringify(pack)));
  for(const [index,course] of data.courses.entries())core.mutate(data,{type:'loopCourse',config:{courseId:course.id,mode:index===2?'off':'long-term',priority:1,graduateReviews:3,graduateDays:7}});
  const quiz=data.courses[0].units[0].quizzes[0];
  core.mutate(data,{type:'start',quizId:quiz.id});
  for(const q of quiz.questions){const answer=q.type==='written-answer'?'linear search':q.type==='matching'?[0,1,2]:q.type==='multiple-answer'?[0,2]:0;core.mutate(data,{type:'answer',questionId:q.id,answer});}
  core.mutate(data,{type:'flag',questionId:quiz.questions[0].id});
  core.mutate(data,{type:'finish'});
  data.attempts[0].completedAt=new Date(Date.now()-86400000).toISOString();
  return data;
}
module.exports={demo};

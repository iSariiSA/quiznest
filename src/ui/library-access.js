// Shared read-only traversal for the main process and the offline renderer.
// Lists follow library order. Keep lookups live across edits and restores.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QuiznetLibrary = factory();
})(globalThis, () => {
  function* entries(data) {
    for (const course of data.courses) {
      for (const unit of course.units) {
        for (const quiz of unit.quizzes) yield {course, unit, quiz};
      }
    }
  }

  function findQuiz(data, id) {
    for (const course of data.courses) {
      for (const unit of course.units) {
        const quiz = unit.quizzes.find(item => item.id === id);
        if (quiz) return {course, unit, quiz};
      }
    }
    return null;
  }

  function courseStats(course) {
    let quizzes = 0,
      questions = 0;
    for (const unit of course.units) {
      quizzes += unit.quizzes.length;
      for (const quiz of unit.quizzes) questions += quiz.questions.length;
    }
    return {units: course.units.length, quizzes, questions};
  }

  function counts(data) {
    let quizzes = 0,
      questions = 0;
    for (const course of data.courses) {
      const stats = courseStats(course);
      quizzes += stats.quizzes;
      questions += stats.questions;
    }
    return {courses: data.courses.length, quizzes, questions};
  }

  function questionIndex(quiz) {
    const index = new Map();
    for (const question of quiz.questions) index.set(question.id, question);
    return index;
  }

  const banks = data => Array.from(entries(data));
  // Older saved attempts predate session UUIDs.
  const sessionKey = session => session.id || session.quizId + '/' + session.startedAt;
  return {entries, banks, findQuiz, courseStats, counts, questionIndex, sessionKey};
});

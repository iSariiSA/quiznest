# Infinite Learning and Learning Loop

Infinite Learning is the default landing screen. It keeps the previous Home tools, unfinished attempts, recent quizzes and the separate Daily Review route. Learning Loop is a third visible quiz mode beside Test and Instant feedback. All work stays in the existing local library.

## Enroll and study

Courses start **Not enrolled**. Use **Manage learning** to choose:

- **Long-term learning** keeps questions enrolled indefinitely. Successful spaced reviews can grow their intervals up to the configured maximum.
- **Temporary learning** graduates each question after a configurable number of separate successful review days and minimum FSRS stability. A later wrong, unsure or slow observed answer returns it to review. Graduation does not delete its history.
- **Not enrolled** excludes the course from both scheduling and review selection. Turning enrollment off preserves existing schedules.

The dashboard shows due, new and reviewed-today counts. **Start review** selects up to 20 questions from enrolled courses. **Review course** uses the same global allowance within one course. Selecting Learning Loop in a bank's setup uses its scheduled/new questions and the same daily limits. Historical retries retain their original snapshots and offer Test or Instant feedback; start an adaptive review from Infinite Learning instead.

Due questions come first, followed by new questions. Courses rotate by practice load relative to their priority, then by least recent study. A higher priority affects allocation without starving other enrolled courses. When enough questions exist, a failed question waits for both its time cooldown and several other observed answers. Eligible due questions and permitted fresh questions take precedence. If no alternative is available after the cooldown, one gap-blocked question may return. The daily allowance and per-question retry limit still apply. The queue does not insert another copy into the session already in progress.

Defaults are 10 new questions and 30 total Learning Loop answers per local calendar day, a 2-minute minimum retry cooldown, three intervening observations and two retries per question per day. A new answer also counts toward the total answer allowance. Ordinary quizzes, saved-question practice, mistake practice and Daily Review observations update scheduling without consuming these Loop practice allowances.

Unanswered questions in active and parked Learning Loops reserve the shared allowance and cannot be selected into another round. Restart preserves these reservations; checking an answer consumes its reservation and discarding the round releases it. Already opened rounds remain finishable if settings are reduced. The 100,000-card ceiling also limits selection of fresh material.

## Observed answers and scoring

Every mode can feed enabled courses. Test records answered questions once at submission, including automatic timed submission. It adds no feedback or confidence prompts during the Test. Instant feedback and Learning Loop record each checked answer once. Saved-question, mistake and Daily Review checks use persisted rotating tokens. Pausing, resuming, restarting the app and retrying persistence do not replay the same observation.

Existing correctness and scores remain authoritative, including exact-set multiple answers and existing written-answer self-correction. Learning Loop reuses Quiznet's original snapshots and validated option-order mapping. Shuffling only changes the displayed answer order.

Signals are captured at the check/submission boundary. Later flag edits or manual grading corrections keep their normal effect on study results but do not replay or retroactively recompute an FSRS event. A later genuine answer provides the next observation.

| Observed result | FSRS rating |
| --- | --- |
| Wrong answer | Again |
| Correct with Guess, Unsure or a review flag, when confidence influence is enabled | Hard |
| Correct, valid active time above the slow threshold, when time influence is enabled | Hard |
| Correct choice answered in a positive duration below 1.5 seconds, when time influence is enabled | Hard, conservatively treating possible guessing |
| Other correct answer | Good |
| Correct, explicitly confident, fluent and measured after at least one day, with two prior separate successful days | Easy |

Missing, zero, nonfinite or implausibly long timing is neutral. Durations from 1.5 seconds through 10 minutes are used as measured evidence; the default slow threshold is 60 seconds. Active timing excludes paused time using the existing timing implementation. A Test's answer time is measured during solving while its review event occurs at submission. Turning confidence influence off also disables flag influence. Turning time influence off disables speed-based penalties. Easy still requires valid fluent timing as a conservative eligibility gate, and requires confidence influence to be enabled.

These mappings are Quiznet assumptions for question-based practice. Reading speed, question complexity and recognizing an option can affect them. They are not calibrated estimates of intelligence, recall quality or individual retention. Slow correct answers remain correct. No empirical superiority or guaranteed retention is claimed. The desired-retention setting is a scheduler target, not a reported measured outcome.

## Scheduler and dependency

Scheduling uses the maintained upstream [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs), pinned exactly to **5.2.3**, with its FSRS-6 default parameters. Its [MIT license](https://github.com/open-spaced-repetition/ts-fsrs/blob/v5.2.3/LICENSE) is included in the production dependency and credited in About. No Anki application code is copied. The newer ts-fsrs 6 line requires Node 24; this repository supports Node 22.13 and newer, so 5.2.3 is the compatible pinned line.

The adapter calls upstream `fsrs().next()` and persists its complete card state. Desired retention defaults to 0.90, bounded to 0.80–0.97. Maximum interval defaults to 36,500 days. Fuzz is disabled for predictable scheduling and deterministic tests. Again availability is additionally bounded by Quiznet's minimum retry cooldown. No custom weight optimization is performed. Existing due dates are not recalculated when settings change; subsequent answers use the new settings.

The [official Anki FSRS guidance](https://docs.ankiweb.net/manual/deck-options) informed the distinction between forgotten/wrong answers and difficult but successful recall. Quiznet translates observed answers into those ratings automatically. This differs from Anki's user-rated recall workflow and needs future calibration with consented data before making stronger claims.

## Existing progress and compatibility

Daily Review remains available with its original settings, cards, history and active round. **Import Daily Review schedules** explicitly enrolls its source courses if they have no course preference, copies exact existing due timestamps and keeps the original progress untouched. FSRS begins with an empty card and the next observed answer; legacy repetitions are not invented as FSRS reviews. Import is idempotent. An explicitly excluded course remains excluded.

Learning state is an optional version-1 `learningLoop` field in the existing version-1 library and SQLite `study_state`. It includes the algorithm/engine version, enrollment, settings, FSRS cards, bounded daily counters and ingestion receipts. Legacy libraries without it load without being rewritten merely by viewing the dashboard. Normal backups, restore and restart include this state. Invalid or unsupported future learning versions are rejected rather than silently discarded.

Card identity combines source quiz identity and canonical question content. Edits that change content become new learning material; unchanged snapshots continue to map. Saved copies with an ambiguous or missing live source do not invent an attribution. Source deletion hides its cards from practice without erasing their saved schedule. At 100,000 scheduled cards, new observations are skipped while existing cards still update; this auxiliary limit cannot block a valid ordinary answer or Test submission. Explicit migration reports capacity failure atomically.

Instant-answer transactions copy only the participating scheduler card and mutable counters. Off-course observations avoid scheduler scans. Source resolution hashes participating questions instead of the entire library on every answer. The full serialized learning state still grows with scheduled-card count; 100,000 is a validation ceiling, not a measured performance promise. Failed persistence rolls back the answer, timing and scheduling together.

## Validation

`tests/learning-loop.test.cjs` checks actual FSRS trajectories, lapse and graduation, neutral/missing signals, all-mode ingestion, opt-out, queue fairness and blocked heads, retry bounds, separated practice quotas, saturation, scoped source resolution, SQLite atomic rollback, legacy migration and backup/restart. `tests/learning-loop.spec.cjs` uses the real Electron entry point with disposable synthetic profiles to check enrollment, the three modes, shuffled multi-answer resume, ordinary Test invariants, measured timing and due ordering, and compact Arabic controls. Run `npm run check`, `npm test` and `npm run test:app` before packaging. Packaging and installation require the Windows delivery checks in MAINTENANCE.md.

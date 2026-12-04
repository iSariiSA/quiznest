# Quiz import formats

[Back to the README](../README.md) · [Study guide](USER_GUIDE.md)

Create a quiz file yourself or use one of the [complete examples](../examples/). In Quiznet, choose **New quiz → Import file** inside a unit, or **… → Import…**. Preview the file and choose its destination before importing.

Import JSON/CSV through **New quiz → Import file**. Restore whole-library backups through **Settings → Data & recovery → Restore**. Restoring replaces the current library and preserves a separate pre-restore copy.

## Import questions

### JSON

```json
{
  "course": "Biology",
  "unit": "Unit 1: Cells",
  "title": "Quiz 1",
  "questions": [
    {
      "prompt": "Which organelle contains most of a cell's DNA?",
      "options": ["Nucleus", "Ribosome", "Golgi apparatus", "Lysosome"],
      "correctAnswer": 0,
      "explanation": "Most DNA in a eukaryotic cell is stored in the nucleus."
    }
  ]
}
```

`correctAnswer` is a **zero-based number**: 0 is the first answer, 1 the second, and so on. An option letter (`A`, …, `Z`, `AA`, …) or exact option text is also accepted. Explanations are optional. Omitted `type` means `single-choice`.

Set `"type": "multiple-answer"` and use `"correctAnswers": [0, 2]` for a question with several correct choices. The array must contain at least one distinct valid option; letters or exact option texts also work. During practice, click again to deselect a choice. Scoring requires the complete correct set without extra choices; there is no partial credit. At least one selection is required to finish.

Set `"type": "true-false"` with two `options` and one `correctAnswer` for true/false questions. The two labels are editable content, so you can use other languages. All types support formatted prompts/explanations, images and code. Mix types in any quiz; [showcase.json](../examples/showcase.json) demonstrates all five types alongside pictures, code, Markdown, math and HTML.

### Optional named sections

To group questions by topic or exam part, put a `sections` array in the quiz object in place of its `questions` array. Each section has a title of 1–200 characters and at least one question of any supported type. You can import the [sectioned exam example](../examples/sectioned-exam.json) to try it.

```json
{
  "title": "Arithmetic",
  "sections": [
    {
      "title": "Addition",
      "questions": [{"prompt": "What is 2 + 3?", "options": ["5", "6"], "correctAnswer": 0}]
    },
    {
      "title": "Multiplication",
      "questions": [{"type": "written-answer", "prompt": "What is 2 × 3?", "acceptedAnswers": ["6"]}]
    }
  ]
}
```

Set optional `durationSeconds` on a section to a whole number from 1 through 14,400. For example, 825 means 13 minutes and 45 seconds. Quiznet prefills the timer and lets the learner edit it before starting. Existing Arabic titles ending in a middle dot and a duration are also recognized. An explicit duration takes precedence.

The file summary lists each section and its question count. Questions keep their order within and across sections. A selected reference sheet uses zero-based positions across the entire quiz. The existing limit of 10,000 questions applies across all sections and quizzes in an import. A JSON quiz export preserves the groups. Editing question text, answers, or the quiz title preserves them too. If you change the question list, the editor warns that saving will remove the grouping.

### Written answers

Use `"type": "written-answer"` with `acceptedAnswers`: 1–20 distinct, nonempty plain-text answers, up to 2,000 characters each. `caseSensitive` is an optional boolean and defaults to false. Omit `options`, `correctAnswer`, `correctAnswers` and their aliases for this type.

```json
{
  "type": "written-answer",
  "prompt": "What is the name of a device that measures its surroundings?",
  "acceptedAnswers": ["sensor", "detector"],
  "caseSensitive": false,
  "explanation": "A sensor collects measurements from its environment."
}
```

The user types a short response. Grading normalizes Unicode using NFKC, trims/collapses whitespace, and ignores case unless `caseSensitive` is true. Accents, punctuation and wording still matter: add genuinely equivalent alternatives explicitly. Quiznet does not grade essays, infer meaning or ask an AI to judge the response. Responses are limited to 2,000 characters. In Practice, written answers require an explicit check before they lock; ordinary tests keep them editable until finishing.

### Matching

Use `"type": "matching"` with `pairs`: 2–20 objects, each containing a correct `left`/`right` relationship. Each side is nonempty plain text, up to 1,000 characters. Both sets of labels must be distinct after Unicode/case/whitespace normalization. Omit `options`, `correctAnswer`, `correctAnswers`, `acceptedAnswers` and their aliases.

```json
{
  "type": "matching",
  "prompt": "Match each component to its job.",
  "pairs": [
    {"left": "Sensor", "right": "Measures the surroundings"},
    {"left": "Motor", "right": "Creates movement"},
    {"left": "Battery", "right": "Supplies electrical energy"}
  ],
  "explanation": "Each component performs one distinct job."
}
```

The app mixes the right-hand choices and keeps that order stable while answering or resuming. Every answer is used once. All pairs must be correct for credit; there is no partial credit. Matching has an explicit check in Practice. Keep relationships unambiguous and one-to-one. Prompts and explanations can use Markdown/HTML, but pair labels remain plain text. Copied questions list the two sets separately without revealing the correct connections.

### Shared JSON fields

Aliases for choice questions: `question` for `prompt`, `choices` for `options`, and `answer` or `correctIndex` for `correctAnswer` (`answer` may be an array for multiple-answer questions). Arrays of `{ "text": "…", "isCorrect": true/false }` options are accepted with one marked correct for single answers, or one or more for multiple answers. `question` also aliases `prompt` for written/matching, but their type-specific answer fields remain required. A bare questions array is accepted. To import several quizzes, use `{ "quizzes": [<quiz>, <quiz>] }`.

Missing course/unit names default to `Imported course` and `Unit 1`. The preview lets you override the destination. Matching course/unit names reuse the existing items; duplicate quiz titles receive a numeric suffix so existing quizzes are preserved.

### Images and HTML

In the quiz editor, choose **Add image** for a local PNG, JPEG, GIF, or WebP file (up to 2 MB). An optional image description helps accessibility. **Replace image** and the image's remove button update that attachment. Open **Preview** to check the question before saving.

Choose **HTML** in the **Format** selector to format the prompt, options, and explanation. Supported formatting includes paragraphs, bold/italic text, lists, tables, code, and superscripts/subscripts. Images may also appear inside HTML using embedded raster data URLs. Scripts, styles, forms, embedded pages, event handlers, and external links or image sources are removed from the displayed content. Existing questions retain their format.

For JSON imports, set `"format": "html"`. Attach an image with `"image": "data:image/png;base64,..."` and optional `"imageAlt": "Description"`. The image field must contain the complete base64 data URL, not a filename or an online URL. The editor creates that value for you; export a quiz to reuse it. See the complete [images and HTML example](../examples/images-html.json).

```json
{
  "format": "html",
  "prompt": "<p>Which formula represents <strong>water</strong>?</p>",
  "options": ["H<sub>2</sub>O", "CO<sub>2</sub>"],
  "correctAnswer": 0,
  "explanation": "Two hydrogen atoms and one oxygen atom."
}
```

Images are embedded in the local library, exports, backups, and historical attempts. The original image file is no longer needed after saving. Keep images small for faster saves and smaller backups.

### CSV

```csv
course,unit,title,question,option_a,option_b,answer,explanation
Biology,Unit 1: Cells,Quiz 1,Where is most DNA stored?,Nucleus,Ribosome,A,Inside the nucleus.
```

Use consecutive `option_a`, `option_b`, …, `option_z`, `option_aa`, … columns for 2–100 choices. Trailing empty option cells are ignored so rows can have different choice counts. CSV answers are letters or exact option text. Course, unit, title, and explanation are optional columns. Quotes support commas, escaped double quotes, and multiline text. Rows are grouped by course/unit/title.

The optional `type` column accepts `single-choice`, `multiple-answer`, `true-false`, `written-answer` and `matching`. For multiple answers, the `answer` cell is a JSON array, quoted as CSV requires, such as `"[0,2]"` or `"[""A"",""C""]"`. True/false rows need two nonempty option cells and one answer. Missing type uses single answer.

Written rows use `accepted_answers` containing a JSON string array, or a plain `answer` cell for one accepted variant. Optional `case_sensitive` accepts `true` or `false`. Matching rows use `pairs` containing the JSON pair array and leave `answer` empty. Keep the shared `question` and `answer` headers; leave all option columns empty on written/matching rows. Quote nested JSON with CSV's doubled double quotes. JSON is usually easier to author for matching questions.

Optional `format`, `image`, and `image_alt` columns support the same HTML mode and embedded images. Quote data URLs because they contain a comma, and escape double quotes in HTML as CSV requires.

Quiz import files are limited to 20 MB, 1,000 quizzes, and 10,000 questions per import. The editor limits each quiz to 19 MB to keep exports importable. Validation is all-or-nothing. Examples are in [examples/](../examples/). Full library backups are restored from Settings rather than imported as questions; the quiz-import file limit does not apply to backups.

### Code and Markdown

In the editor, choose **Add code**, select a **Code language**, and paste the snippet. Code is displayed with syntax colors, preserved indentation, and horizontal scrolling; it is never executed. Code attachments work with plain-text, HTML, and Markdown questions and can accompany images.

Choose **Markdown** in the **Format** selector for headings, emphasis, lists, tables, inline code, and fenced code blocks in prompts, answer options, and explanations. Start a fenced block with three backticks followed by its language (for example, `python`), put the code on the following lines, and close it with three backticks. The same selector offers Text and HTML; existing questions retain their format.

The language catalog includes Python, JavaScript, TypeScript, Java, C, C++, C#, SQL, JSON, HTML/XML, CSS, Bash, Markdown, and plain text. Unknown language names render as plain text. All libraries and language definitions are bundled with the app for offline use. Raw HTML in Markdown is shown literally; external links and images remain inactive.

For JSON imports, add `"code": "print(1 + 2)"` and `"codeLanguage": "python"`, or set `"format": "markdown"` and include fenced blocks. CSV has optional `code` and `code_language` columns; quote multiline snippets. See [code-markdown.json](../examples/code-markdown.json) for a complete mixed example. Code and Markdown survive exports, backups, saved attempts, and results.

Code attachments are limited to 50,000 characters and Markdown fields to 100,000. Blocks above 12,000 characters display as plain code to keep the interface responsive.

### Math and prepared diagrams

Use `"format": "markdown"` for LaTeX notation in prompts, choices, and explanations. Inline formulas use `$...$` or `\(...\)`. Display formulas use `$$...$$` or `\[...\]`, with the opening and closing delimiters on separate lines for multiline content. A fenced `math` block also displays an equation. Code blocks, inline code, and Text/HTML mode keep their existing literal behavior. Escape a literal currency dollar as `\$` when needed.

```json
{
  "format": "markdown",
  "prompt": "Evaluate the integral.\n\n$$\n\\int_0^1 x^2\\,dx\n$$",
  "options": ["$\\frac{1}{3}$", "$\\frac{1}{2}$"],
  "correctAnswer": 0,
  "explanation": "$$\\left[\\frac{x^3}{3}\\right]_0^1=\\frac{1}{3}$$"
}
```

Double each LaTeX backslash in JSON strings. Matrices can use `\begin{bmatrix}...\end{bmatrix}` with `&` between columns and `\\` between rows (four backslashes in JSON). Invalid or unsupported notation shows **Check formula** with its original source. Display limits are 4,000 characters per formula, 64 formulas and 16,000 formula characters per field; content beyond the display budget remains readable. The bundled KaTeX renderer and fonts require no internet connection. It displays formulas without evaluating them.

An agent may prepare a labelled triangle, coordinate plot, or other diagram externally, then embed its real PNG/JPEG/GIF/WebP bytes in the existing `image` and `imageAlt` fields. Diagrams may also appear in Markdown prompts, choices, and explanations using `![description](data:image/png;base64,...)` with a complete valid data URL. The same 2 MiB per-image validation and overall field/file limits apply. Keep worked-solution images in `explanation` so import preview reveals them only with **Show correct answer**. Quiznet does not execute drawing code, fetch remote assets, or accept SVG images.

See [math-diagrams.json](../examples/math-diagrams.json) for a complete geometry, matrix, and calculus quiz with embedded question and solution diagrams.


### Optional study aids

A question can include `"hint": "Think about **units**."` (Markdown, at most 10,000 characters). JSON quizzes can include `"reference": {"title":"Formulas","content":"$v = d/t$","scope":"all"}`. To restrict the sheet use `"scope":"selected","questions":[0,2]`; indices are zero-based within that quiz. A reference supports 50,000 characters and a 120-character title. CSV supports question hints through `hint`; use JSON for quiz-wide reference sheets. Aids are shown only on request and do not change grading.

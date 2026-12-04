# Contributing to Quiznet

Quiznet is a small offline Windows app for **Courses → Units → Quizzes**. Changes should make studying easier while keeping the interface simple and protecting existing libraries.

Use synthetic examples in issues and pull requests. Keep personal study material, credentials, and local audit records out of submissions.

Quiznet is currently in early development. Public release names use the app version, such as **Quiznet v1.37.0**. See the [roadmap](docs/ROADMAP.md) for planned features and [release policy](docs/RELEASES.md) for naming and stage changes.

## Start with a focused change

For a bug, describe how to reproduce it, what you expected, your Windows version, and the Quiznet version shown in Settings. Use sample questions and remove personal information from screenshots or attachments.

For a feature, explain the study task it improves and the smallest useful interaction. Discuss new dependencies, storage changes, and major architecture changes with the maintainer before implementing them. The [roadmap](docs/ROADMAP.md) lists suggested priorities.

## Set up locally

Use Windows 10/11 x64, Git, and Node.js 22.13 or newer with npm. The desktop app uses the SQLite module bundled with Electron.

```sh
git clone https://github.com/iSariiSA/quiznest.git
cd quiznest
npm ci
```

Set your own GitHub-provided `noreply` commit email before committing. Use your public contributor name. See [GitHub's email instructions](https://docs.github.com/en/account-and-profile/how-tos/email-preferences/setting-your-commit-email-address).

To develop with a disposable library, run these commands in PowerShell:

```powershell
$env:QUIZNET_TEST_DATA = Join-Path $env:TEMP ('quiznet-dev-' + [guid]::NewGuid())
npm start
```

The development app uses that directory. The packaged app always uses the normal local library. Starting `npm start` without `QUIZNET_TEST_DATA` uses the normal library too, so set it before development. The Electron tests create their own temporary data automatically.

## Keep these properties stable

- Study material stays local. Studying must work without accounts, servers, telemetry, or a network connection. Optional update checking is a narrow main-process exception for fixed-source public release metadata; never upload study content or enable renderer networking.
- Updates preserve courses, quizzes, scores, history, and unfinished attempts.
- Keep `com.quiznet.desktop`, product name `Quiznet`, and `%APPDATA%\Quiznet\data` stable.
- Ship `Quiznet-Setup.exe` and update the same installation and shortcut.
- Keep the desktop interface compact and support its appearance settings. Put secondary actions in menus and use clear labels with accessible names.
- Treat imported questions and HTML as untrusted content. Keep the HTML element/attribute allowlist, raster-only embedded images, sandbox, IPC validation, blocked navigation, denied permissions, and network restrictions. Never insert raw question HTML directly into the live document.
- Use synthetic questions and temporary data in tests. Keep personal libraries, backups, credentials, and original-history bundles out of Git.

## Check your change

For interface text or a new language, follow [LANGUAGES.md](docs/LANGUAGES.md). Keep translations bundled, study content unchanged and RTL layouts usable. Run `npm run locales:sync` after editing message catalogs; `npm run check` verifies their keys, placeholders and generated assets.

When the owner requests a feature batch, record its scope/status as in [FEATURE_BATCH.md](docs/FEATURE_BATCH.md). Run the quick `npm run check` for source edits, prepare meaningful regression coverage, and defer executing the core/Electron suites, building installers, and installing updates until the owner asks for the final testing pass. Keep the installed app and its study data unchanged while that batch is open. The full checks below remain required before packaging. [Feature batching](docs/FEATURE_BATCH.md) records the current batch status.

```sh
npm run check
npm test
npm run test:app
npm audit --audit-level=high
```

`check` verifies JavaScript syntax, pinned offline assets and bundled language catalogs. Core tests cover parsing, validation, hierarchy, scoring, storage transactions, and recovery. `test:app` prepares the pinned Electron development binary before starting timed tests; Electron 45 no longer downloads it during `npm ci`. The desktop tests cover the real workflow, including saved progress, repeat launches, import/export, and backup/restore. The packaged installer already contains Electron and needs no runtime download.

Add a regression test when fixing behavior that could recur. Parser or storage changes need core tests; interaction changes need an appropriate desktop check. For documentation-only changes, verify commands, relative links/anchors and screenshots against the current app. Use synthetic material and the [brand/screenshot guide](docs/BRAND.md). Update `main` without a version bump, installer build or release unless the owner requests one. Rerun application tests when behavior or the build changes.

On Windows, you can also run the redacted history scan used by CI:

```powershell
./.github/scripts/check-secrets.ps1
```

This downloads a pinned, checksum-verified Gitleaks tool for development. The finished app stays offline. Changes to scanner rules or exclusions need maintainer review.

## Maintainer updates

The sole maintainer publishes owner-authorized updates directly to `main` after the required local checks. Pull requests are not required for that workflow. Keep the existing repository protections; the owner controls administrator access. External contributions can still use the pull-request process below.

## Send a pull request

Keep the change small enough to review. Explain the problem, resulting behavior, and checks you ran. Include a screenshot for visible changes, using a disposable demo library. Mention storage or compatibility effects explicitly.

Do not include generated installers, runtime dependencies, private data, or unrelated formatting changes. Update the README and unreleased changelog entry when behavior changes. Treat other contributors respectfully and respond to review with concrete changes or an explanation.

Keep the README focused on what Quiznet does, installation, first use, and common questions. Put detailed study instructions in [USER_GUIDE.md](docs/USER_GUIDE.md) and file-format details in [IMPORT_FORMATS.md](docs/IMPORT_FORMATS.md). When publishing an approved release, match the README's public release name to `package.json` and point its download and release-note links at that release's uploaded installer. Early-development releases are prereleases, so do not assume GitHub's `releases/latest` URL points to the current release. Check relative links and keep examples synthetic.

GitHub Actions checks history for secrets, audits dependencies, runs the tests, and builds the Windows installer. Dependency-update pull requests still need review and validation; they are not merged automatically.

## Sensitive reports and releases

For a security concern, use **Security → Report a vulnerability** when private reporting is available. Otherwise, ask the maintainer for a private reporting channel in an issue without including sensitive details, personal data, or an exploit. [GitHub reporting guidance](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/report-privately).

Maintainers follow [MAINTENANCE.md](docs/MAINTENANCE.md) for data compatibility, installer verification, releases, and distribution checks. Contributions are covered by the repository's [MIT license](LICENSE).

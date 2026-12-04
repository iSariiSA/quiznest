# Quiznet

Quiznet is a personal Windows application. It must work offline and keep all study material locally.

The user wants one continuing application, one Desktop shortcut, and updates installed in place. The standard user deliverable is `Quiznet-Setup.exe`, a per-user offline NSIS installer. Do not distribute separate version-named portable executables or ZIP copies as the normal update flow.

Keep `appId` / Windows AppUserModelID `com.quiznet.desktop`, product name `Quiznet`, and `%APPDATA%\Quiznet\data` stable. The NSIS installation identity derives from the app ID; changing it would create another installed program. Internal semantic version numbers may increase, while the installer name and Desktop shortcut remain unchanged.

Public release names use `Quiznet v<package.json version>`, such as `Quiznet v1.37.0`. The owner removed the old Alpha naming on 2 November 2026. Keep the existing `quiznetRelease` stage and counter as internal metadata; they do not appear in release titles. The current internal stage is `alpha` (early development); keep releases marked as prereleases until the owner explicitly approves a stage change. Plugins and Explore are the two major early-development goals; completing them does not automatically change the stage. Beta is for wider testing, feedback, and fixes. The first stable release follows Beta testing and explicit owner approval. See `docs/ROADMAP.md` and `docs/RELEASES.md`. Do not implement or publish Plugins/Explore merely because they appear in this roadmap.

Keep public release names, the stage plan, and development milestones in the GitHub repository and its release notes only. Do not show them in the application's Settings or other study screens. Settings may show the technical app version for diagnostics.

Updates must preserve courses, questions, practice history, and unfinished attempts. Never reset the library while installing, updating, or testing. Keep the single-instance lock so repeat launches focus the existing window.

For packaged releases, run the core and Electron workflow tests, build the installer, and verify a reinstall updates the existing install location and shortcut without changing the library file. Only test destructive library operations in isolated test data directories. Update the existing installation when delivering an authorized local update, rather than asking the user to manage multiple app copies.

The owner controls repository visibility. Keep its name, URL, and visibility unless the owner explicitly requests a change. Use a GitHub noreply email for maintainer commits and the public GitHub handle rather than a private author name. Never reintroduce the original private commit history from backups or old clones.

Keep personal questions, libraries, exports, credentials, audit logs, and original-history backups out of Git. `work/` and `outputs/` are ignored workspace directories. Use synthetic examples and isolated temporary data in tests and screenshots.

Use English for source code, identifiers, code comments, and developer-facing documentation. Write localized interface text in its target language.

Read `CONTRIBUTING.md` for development and review expectations, and `docs/MAINTENANCE.md` for storage, releases, and publication checks. Run `npm run check` for source changes. Follow meaningful tests for the affected behavior and the complete Windows checks for releases. Preserve the plain JavaScript implementation and compact desktop interface; discuss large architecture changes before implementing them.

The sole maintainer has authorized direct updates to `main` after validation. Do not create pull requests for owner-authorized application updates. Keep existing repository protection settings and publish early-development updates as prereleases.

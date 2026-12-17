# Quiznet roadmap

The goal is to let you test yourself in the way you choose, with a compact interface and a local library. Quiznet is in early development; wider testing requires explicit owner approval. Public names use app versions, without a stage label. See [RELEASES.md](RELEASES.md) for release names and stage rules. There are no committed launch dates.

## Early development — current

Continue refining the local study application. Quiznet v1.42.5 includes Infinite Learning, collections and course focus; five question types; images, Markdown, math and code; daily/saved/mistake review; History dashboards; appearance previews; English/Arabic/Spanish; hints/reference sheets; written self-correction; and local backup/recovery. See the [documentation index](README.md) for current behavior. The decisions below concern future work.

The two major goals before Beta are:

| Feature | Status | Intended outcome | Ready for Beta when |
| --- | --- | --- | --- |
| Plugins | Planned | Optional capabilities can extend how people study. | The agreed initial plugin workflow works, can be tested and maintained, and preserves the base application's offline study workflow and data. |
| Explore | Placeholder screen available; discovery/sharing planned | People can discover tests shared by others and add chosen tests to their own library. | The agreed discovery and sharing workflow works end to end, selected tests remain usable offline, imports are validated, and private material is shared only deliberately. |

Choose the first plugin capability and Explore discovery/sharing model before implementing their architecture or adding services. Any future online features must preserve offline studying and require explicit sharing of study material.

Once both features are implemented and verified, the owner decides whether to enter Beta. Their completion alone does not change the release stage.

## Beta — planned

- After owner approval, share Beta with a wider group of testers.
- Collect feedback about Plugins, Explore, and the core study workflow.
- Fix bugs, improve usability, and test installation, updates, data compatibility, and reliability across representative libraries.
- Stay in Beta while testing and fixes continue; release dates and distribution remain owner decisions.

## Official Release — planned

After Beta testing, resolve release-blocking problems and complete the Windows release checks. The owner explicitly approves the first Official Release and its distribution. Continue preserving the same installation, Desktop shortcut, and local study data.

## Reliability throughout all stages

- Expand regression coverage for invalid imports, disk errors, interrupted saves, and future data migrations.
- Test installation and updates against existing libraries, saved attempts, and larger collections.
- Keep startup, search, and imports responsive as the library grows. Measure before changing the architecture.
- Verify keyboard navigation, focus, contrast, and display scaling on Windows.

## Make study tasks smoother

- Improve bulk question editing and import previews based on actual use.
- Refine existing practice presets, flags, and missed-question workflows based on feedback.
- Refine search and history so a growing course collection remains easy to navigate.
- Consider additional local import formats after agreeing on representative files and validation rules.

## Maintainable releases

- Keep one installer, one installation identity, and backwards-compatible data.
- Review dependency updates and keep the Windows checks passing.
- Publish tested installers with checksums when the owner is ready to distribute releases.
- Consider code signing when distributing the app more broadly.

Each feature proposal should state the user's task, smallest useful interface, data impact, and acceptance checks. Preserve offline operation and local study data. Review proposed dependencies and architecture changes with the owner before implementation.

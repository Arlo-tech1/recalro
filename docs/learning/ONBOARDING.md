# Onboarding

How new students are introduced to Recalro, and how to change it.

## Files

| File | What it does |
| --- | --- |
| `app/onboarding-config.js` | All content: tour steps, feature guides, checklist, What's New, FAQ. Edit this first. |
| `app/onboarding.js` | The engine: welcome, spotlight, guide cards, checklist, Help page, saved state. |
| `app/first-lesson.js` | The one-minute demonstration lesson at `#/app/start`. |
| `app/onboarding.css` | Styles, using the existing design tokens. |
| `tests/onboarding.test.js` | Checks the content against the real routes and the publication rules. |

No packages were added.

## Who sees what

- **New account:** the welcome, once, on the Overview page. Then the tour if they choose it, and the getting-started checklist either way.
- **Existing account** (any study history, or signed up before `RELEASED`): one dismissible "What's new" card. Set `RELEASED` to the day this goes live.
- **First visit to a feature:** one small card above the page. It stops after it is opened or dismissed, after two ignored visits, or once the student has clearly used the feature.
- **Never:** in an exam, a flashcard session, voice mode or an unfinished mastery check, or over an open dialog.

## Changing it

- **Add a tour step:** add an entry to `tour()`. `target` is a list of selectors, optionally split into `phone` and `desktop`. If the target is missing, the main tour shows a centred card; a feature guide skips the step.
- **Add a feature guide:** add an entry to `features`. `match` says which page, `used` says when the student no longer needs it, `when` hides it if the feature isn't available. It appears in Help automatically.
- **Add a What's New entry:** put it first in `whatsNew` with a higher `v`.
- **Copy must be true.** `avail` holds what the site offers now (published lessons, books, papers, question banks). Build sentences from it so a tour never promises withheld content.
- **Checklist items** must test a real action in the student's state. Finishing the tour, a guide or the demo lesson never ticks one.

## Saved state

Everything is in `R.state.onboarding`:

```
{ v, kind: "new" | "existing", startedAt, welcome, whatsNew,
  tour: { status: "none" | "active" | "done" | "skipped", step, at },
  guides: { id: date }, views: { id: count }, seen: { library, search },
  checklist: { startedAt, collapsed, dismissedAt, completedAt, shown },
  mission: { status, step, first, tries, at } }
```

The state document is already saved per account in `user_app_state` by `app/cloud-sync.js`, so progress follows the student to other devices and two accounts on one device stay separate. No schema change was needed. `v` is stored for future migrations; nothing reads it yet.

Limits of that approach:

- If two devices save at once, the existing conflict rule applies: the later device keeps a local recovery copy and stops syncing until it reloads.
- If the cloud can't be reached, state stays on the device until the next successful save.
- A separate onboarding table is only worth adding if the team wants to report on completion. It would need a migration and a privacy decision.

## Demonstration lesson

Distance = speed × time, chosen because each number can be checked by hand. It is original, labelled "Demonstration", and has **not** been reviewed by an academic. It adds no XP, activity or mastery. Once lessons are published, the tour's last step opens a real one instead.

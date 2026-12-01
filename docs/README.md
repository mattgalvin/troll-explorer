# Troll Explorer: Documents

## Index

[Requirements](requirements.md): what the application does. The current version is in its header.

| Plan | Title | Status | Created | Requirements |
|---|---|---|---|---|
| [0001](plans/0001-initial-implementation.md) | Initial implementation | Complete | 2026-11-27 | v1.5 |
| [0002](plans/0002-deployment.md) | Deployment: packaging and hardening | Deferred | 2026-11-30 | v1.5 |
| [0003](plans/0003-static-site.md) | Static site on GitHub Pages | Complete | 2026-11-30 | v1.5 to v1.6 |
| [0004](plans/0004-site-enhancements.md) | Site enhancements | Complete | 2026-11-30 | v1.6 to v1.7 |
| [0005](plans/0005-quality-and-security-checks.md) | Quality and security checks | In progress | 2026-12-01 | v1.7 to v1.8 |

## Conventions

There are two kinds of document.

### Requirements

`requirements.md` describes what the application does, or is approved to do. There is one file,
and it is never renamed.

- A plan that changes the requirements raises the minor version (1.6 to 1.7) when the owner
  approves the change, and adds to the decision log.
- A requirement ID is never reused, including the ID of a withdrawn requirement.

### Plans

A plan describes how one round of work is designed and carried out.

- **File:** `plans/NNNN-short-name.md`, with the next unused number. Numbers are never reused or
  changed, including those of deferred or abandoned plans.
- **Title:** `# Troll Explorer: Plan NNNN, Title`.
- **Header:** the table below, directly under the title. Further rows, such as *Relates to*, can
  follow.

  | Row | Contents |
  |---|---|
  | Status | One of the statuses below, with detail if useful |
  | Created | Date as `YYYY-MM-DD` |
  | Completed | Date, or `Not completed` |
  | Requirements | The version it is based on, and the version it produced if it changed them |

- **Statuses:** Draft, Approved, In progress, Complete, Deferred, Superseded.
- **History:** a complete plan is a record and is not rewritten. Later changes get a new plan,
  which links to the earlier one. A superseded plan names the plan that replaced it. Fixing
  broken links is fine.
- **Index:** add each new plan to the table above, and update its status there when it changes.

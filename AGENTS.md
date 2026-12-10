# TravelOS Repository Instructions

## Required reading and scope

Read `README.md` and all five specification documents before the first implementation task. In subsequent sessions, read `docs/todo.md` and the relevant sections. Inspect existing code and tests before editing. Specifications describe intended behavior, not proof of implementation.

- `docs/product.md`: product scope, roles and permissions.
- `docs/architecture.md`: engineering contracts, infrastructure and ADRs.
- `docs/design.md`: routes, UX, components and visual system.
- `docs/ai.md`: AI workflows, tools and evaluation.
- `docs/todo.md`: dependencies, tasks and acceptance criteria.

## General Working Principles

- Prefer simple, explicit solutions over clever abstractions.
- Change only what is needed for the request; do not refactor unrelated code.
- Follow the repository's existing naming, formatting, and directory conventions.
- Write readable, maintainable code. Optimize only when there is a demonstrated need.
- Do not add fallbacks, backward compatibility, configuration, or abstractions unless the request requires them.
- State important assumptions when they affect implementation or behavior. Ask before making a choice that materially changes scope.
- Keep secrets and local environment values out of source control.

## Software Engineering Principles

- Follow the repository's existing architecture, patterns, and conventions. Avoid introducing new frameworks, libraries, or paradigms unless the request explicitly requires them.
- Keep functions and modules focused on one clear responsibility. Avoid large, monolithic files or classes. Break them into smaller, reusable components when appropriate.
- Favor explicit, readable code over clever or terse solutions. Avoid unnecessary abstractions, indirection, or over-engineering. Use comments to explain "why" rather than "what" or "how."
- Preserve existing public behavior unless the request explicitly changes it. Avoid introducing breaking changes or regressions.
- Use version control effectively: commit small, focused changes with descriptive messages. Avoid committing unrelated changes or temporary debugging code.
- Write tests for new features or bug fixes. Ensure existing tests pass before submitting changes. Use automated testing and continuous integration when available.
- Document your code and design decisions clearly. Update relevant documentation when making changes that affect usage, configuration, or behavior.
- Prioritize security, privacy, and data integrity. Follow best practices for authentication, authorization, input validation, and error handling. Avoid exposing sensitive information or introducing vulnerabilities.
- DRY (Don't Repeat Yourself): Avoid duplicating code or logic. Extract reusable functions, components, or modules when appropriate. Use libraries or frameworks that promote code reuse and maintainability.
- Follow SOLID principles: Design your code to be modular, extensible, and maintainable. Use interfaces, abstractions, and dependency injection when appropriate.
- Use design patterns judiciously: Apply design patterns when they provide clear benefits, but avoid overusing them or forcing them into situations where simpler solutions would suffice.
- KISS (Keep It Simple, Stupid): Strive for simplicity and clarity in your code. Avoid unnecessary complexity, over-engineering, or premature optimization. Focus on solving the problem at hand in the most straightforward way.
- YAGNI (You Aren't Gonna Need It): Avoid implementing features or abstractions that are not currently required. Focus on delivering value and meeting the immediate needs of the project.
- Favor composition over inheritance: Prefer composing smaller, focused components or functions rather than relying heavily on inheritance hierarchies. Use composition to achieve flexibility and maintainability.
- Embrace immutability and functional programming principles when appropriate. Avoid mutable state and side effects that can lead to bugs or unexpected behavior. Use pure functions and immutable data structures when possible.
- Use meaningful variable and function names that convey intent. Avoid abbreviations or cryptic names that make the code harder to understand. Follow consistent naming conventions throughout the codebase.
- Separation of concerns: Keep different aspects of the codebase (e.g., UI, business logic, data access) separate and modular. Use layers or modules to encapsulate functionality and promote maintainability.


## Implementation and verification

- Implement one dependency-ready task or coherent vertical slice at a time. Do not implement the entire roadmap in one run.
- Understand the affected behavior, inspect existing tests, and define verifiable acceptance criteria before editing.
- Write focused tests for new behavior and regressions; run the smallest relevant checks during development and all applicable delivery gates before submission.
- Write migrations when schema changes require them. Preserve existing public contracts and resolve contradictions explicitly.
- Never fabricate test results, benchmark numbers, dashboard metrics, or completed features. Report blocked checks and unavailable dependencies.

## TravelOS-specific engineering invariants

- Start with a Go modular monolith, PostgreSQL, Next.js and simulated suppliers/payments. Python AI service comes after deterministic booking works. No premature microservices, Kafka, Kubernetes or paid APIs.
- All money is integer IDR; timestamps are UTC instants, hotel nights are local property dates with exclusive checkout. Never trust prices, identity or authorization supplied by an LLM or browser.
- Inventory and payment correctness take precedence over latency. Use database constraints, atomic transactions, idempotency and reconciliation. Never execute real payments or real bookings.
- AI uses scoped tools, not arbitrary SQL or shell. Bind approval to immutable quote and action parameters. Treat supplier text and tool output as untrusted data.
- Do not expose secrets, commit credentials, use real PII in fixtures or deploy publicly without explicit authorization.
- Keep conventional booking functional without AI. All UI and AI mutations use the same authoritative business services and authorization checks.
- Never substitute fake success states for failed or pending transactions. Keep simulated suppliers and payments explicit and test fixtures isolated.
- Do not sacrifice correctness, tenant isolation, auditability, or recovery for simplicity or performance.

## Documentation

- Update only the source-of-truth document made inaccurate by the change. Do not rewrite unrelated sections or duplicate guidance.
- Update README only for material purpose, setup, architecture, or current-state changes. Record lasting architecture decisions in the ADR section of `docs/architecture.md`.
- Update `docs/todo.md` only for meaningful progress, decisions, or discovered follow-up work. Mark tasks complete only when acceptance criteria pass.
- Maintain exactly five specification files under `docs/`: product.md, architecture.md, design.md, todo.md, ai.md. Do not create additional documentation files unless authorized.

## Design system

- Read `docs/design.md` before designing, implementing, reviewing, or refactoring user-facing interfaces. Read relevant product and architecture contracts for navigation, permissions and data.
- Preserve Burgundy & Champagne and Playfair Display + Manrope. Use shared tokens and components; do not revert to generic teal/navy or Inter themes.
- Preserve semantic structure, keyboard access, visible focus, sufficient contrast, responsive layouts, and reduced-motion preferences.
- Implement real actions behind visible controls and explicit loading, empty, error, disabled, success and recovery states. Do not invent operational metrics.
- Use direct customer copy. Use “Reviews” and plain review counts in marketplace UI. Keep repeated demo, sample, sandbox, and defensive disclaimers out of browsing and detail copy. Put actionable terms, security guidance, transaction status, and required attribution at the point where customers need them. Record fixture provenance in the data and documentation.
- Update `docs/design.md` before implementing an authorized lasting visual change. Product clarity, accessibility, and accurate transaction status take precedence over aesthetic preferences.

## Git Workflow

### Start

- When Git delivery is requested and a remote exists, start by fetching the remote and identifying the current default branch. Update the local default branch with a fast-forward-only pull before creating a dedicated, descriptively named branch from it. Do not start feature work from a stale branch or unrelated PR. Preserve existing user changes; if they conflict with the task, stop and report the conflict. Never reset, stash, or discard user changes without permission. For an uninitialized repository or local-only task, report the missing remote or branch and work locally when safe.

### Validate

- Before staging, confirm that the requested change belongs to the current branch and its intended PR. Check for an existing PR or already-merged equivalent change before opening another one. Do not add unrelated documentation, chores, or fixes to a feature branch unless the user explicitly asks to combine them.
- Before committing, run every available applicable local gate: any configured pre-commit hook, lint, focused tests (or the full test suite when appropriate), TypeScript checking, Go and Python checks for affected services, and a production build for application changes. Run a relevant security check such as `npm audit --omit=dev` when dependencies, server code, secrets, authentication, input handling, or personal-data handling are affected. Report unresolved findings; never run automatic security fixes without approval.

### Submit

- Stage only the requested files after reviewing both the working diff and staged diff. When commits are requested, make small, descriptive commits that each pass their relevant checks. When authorized, push the branch and create or update one focused PR targeting the current default branch; and state what changed, why, and the checks that actually passed. Avoid "fixup" or "squash" commits unless they are part of a review process.

## Skill Usage

Choose a skill when its purpose directly matches the task. Do not invoke a skill by default for unrelated work.

| Task | Required skill usage |
| --- | --- |
| Writing, reviewing, or refactoring code | Use `clean-code` and `karpathy-guidelines`. Keep changes small, readable, and verifiable. |
| Implementing or reviewing backend code, API routes, database access, authentication, or server-side business logic | Also use `backend-patterns` alongside the applicable code-quality skills. Preserve explicit validation, authorization, error handling, and database boundaries. |
| Reviewing changes for security issues or working on authentication, authorization, input handling, secrets, or personal data | Also use `security-review` before completing the work. Treat its findings as recommendations subject to this repository's privacy and publication requirements. |
| Performing a focused or full codebase security audit | Also use `security-audit` alongside `security-review`. Keep the audit source-first, do not probe live services, and use the skill's full workflow only when the user explicitly requests a comprehensive audit or report artifacts. |
| Designing, implementing, reviewing, or refactoring a user-facing interface | Use `design-principle` and `ui-ux-pro-max` in addition to the applicable code-quality skills. Establish the user, goal, activity, context, conceptual model, feedback, and usability target; record material UI assumptions rather than treating them as facts. Query `ui-ux-pro-max` narrowly: use a design-system search for a new page or system, or an explicit domain/stack search for a focused concern. Treat its results as recommendations; TravelOS product requirements, accessibility, and approved design system take priority. |
| Building a new UI feature or materially redesigning a page, component, or visual system | Use `frontend-design` and `design-principle` in addition to the code-quality skills. Define a brief, product-specific visual direction before implementation; verify responsiveness, accessibility, task completion, and visual hierarchy afterward. |
| Landing page or marketing-focused redesign | Also use `design-taste-frontend` (Taste Skill) when it fits the brief. Follow the TravelOS visual direction in `docs/design.md`, with readable content and appropriate travel photography. |
| Designing, implementing, or auditing substantial UI | Also use `impeccable` for product-specific visual quality, accessibility, interaction polish, and responsive review. Preserve the approved design tokens. |
| Planning, implementing, reviewing, or simplifying code | Use `ponytail` to challenge unnecessary complexity and select the smallest correct implementation. Do not remove required validation, tests, security, or transaction guarantees. |
| Small visual correction with no design decision | Use the code-quality skills; `frontend-design` is optional. |

Read the selected skill's actual instructions before acting. Use only installed skills whose purpose matches the task; do not invent skill commands or assume a particular version. If a required skill is unavailable, report it and continue with the repository rules when safe. Do not install skills without authorization. If skills overlap, consolidate their guidance into one implementation plan rather than repeating workflows. User requirements, documented business invariants, security, and accessibility take precedence over stylistic or simplification advice.


## Next.js version-specific guidance

Before changing Next.js code, inspect the installed version and read its relevant local documentation (including `node_modules/next/dist/docs/` when present, resolved from the frontend workspace). Do not assume older APIs or conventions. Preserve framework-generated agent instruction blocks if present; do not fabricate a generated block or claim a specific version is installed.

## Completion protocol

Report the implementation summary, changed files, material assumptions or decisions, actual verification commands and results, remaining risks, documentation changes, and next dependency-ready task. If a dependency or command is unavailable, report it rather than silently substituting a different stack.

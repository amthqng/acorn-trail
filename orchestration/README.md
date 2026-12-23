# Agent orchestration

TypeScript entry points that GitHub Actions runs. Each agent loads `agents/_shared.md` plus its own role file through `roles.ts`. None of them have tools: each makes one model call and returns text or structured output.

| Script | Agents | Run by |
|---|---|---|
| `discover-issue.ts` | discovery | `product-pipeline.yml` (Discovery) |
| `tech-lead.ts` | ux-designer, tech-lead (includes architecture), escalation | `product-pipeline.yml` (intake) |
| `visual-review.ts` | visual-reviewer | `implement-approved.yml` |
| `review-implementation.ts` | code-reviewer | `implement-approved.yml` |
| `qa-review.ts` | qa | `product-pipeline.yml` (QA & Review, before the merge to `uat`) |
| `opportunity-discovery.ts` | user-research, education | `opportunity-discovery.yml` (manual) |

The coding agent (Codex) gets its brief from `scripts/build-developer-brief.cjs` and its role from `agents/developer.md`.

Never put API keys in this repository.

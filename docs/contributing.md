# Contributing

## Branching strategy

Trunk-based with short-lived feature branches:

- `main` is always deployable. It is **protected**: no direct push, changes go through a pull request.
- Work happens on a branch created from an up-to-date `main`, named after its type:

| Prefix | Use | Example |
|---|---|---|
| `feature/` | new functionality or infrastructure | `feature/backend-api`, `feature/ci-pipeline` |
| `fix/` | bug fix | `fix/redirect-encoding` |
| `docs/` | documentation only | `docs/project-documentation` |
| `chore/` | tooling, dependencies, repository setup | `chore/bump-fastapi` |

Branches are deleted after merge.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary`, in English, imperative mood.

```
feat(app): add URL shortener API with PostgreSQL
ci: add GitHub Actions pipeline (lint, tests, scans, image)
docs: document architecture and design decisions
```

Types used: `feat`, `fix`, `docs`, `ci`, `chore`, `test`, `refactor`. Commits that were written with an AI assistant carry a `Co-Authored-By` trailer (see [genai-usage.md](genai-usage.md)).

## Pull requests

1. Push the branch and open a pull request to `main`.
2. The description says what changed, why, and how it was tested.
3. The CI pipeline must be green.
4. At least one other team member reviews and approves before merging.
5. The author or the reviewer merges, then deletes the branch.

### Branch protection on `main`

Set in the repository settings (**Settings → Rules**). To keep enabled:

- require a pull request before merging, with at least one approval;
- require the CI jobs to pass: `Lint`, `Unit tests`, `Dependency scan (Trivy)`, `Build, scan and push image` (selectable once the pipeline has run at least once);
- block force pushes and branch deletion.

## Before pushing

```bash
cd app
ruff check . && ruff format --check .
pytest --cov=shortener
docker run --rm -i hadolint/hadolint:v2.12.0 < ../Dockerfile
```

## Secrets

- Never commit secrets. `.env` is git-ignored; `.env.example` holds placeholder values only.
- The CI uses the built-in `GITHUB_TOKEN`; any other secret goes in **Settings → Secrets and variables → Actions**.
- A secret pushed by mistake must be rotated: removing it from the history is not enough.

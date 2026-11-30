# Care Guide agent instructions

Work on one feature at a time. Follow the [backend workflow](docs/backend/workflow.md) for changes under `backend/` and the [frontend workflow](docs/frontend/workflow.md) for changes under `frontend/`. Follow both for a feature that spans the API and UI.

## 1. Establish scope and inspect the existing behavior

- Check `git status --short` and preserve existing work. Use a feature branch for implementation.
- Read the relevant specs under `docs/` and inspect the code, routes, tests, and deployment configuration the change touches.
- Use the completed project at `E:/Programming/Care Guide` as a reference when available. Record differences or gaps that affect the requested behavior in the feature spec.

## 2. Write or update the feature specs

- Create or update the corresponding Markdown spec under `docs/backend/` or `docs/frontend/`. For work that spans both, link the specs and verify that they describe the same API contract.
- Record the goal and references, routes and API contract, numbered acceptance criteria, a TODO checklist, and a verification section. Write each acceptance criterion as an observable outcome.
- For the backend, specify methods, request and response fields, status codes, validation, authentication and permissions, and applicable database or task behavior.
- For the frontend, specify the entry route, user interactions, form validation, and applicable loading, empty, success, and error states. Check Django routes and serializers and inspect the frontend service or other API consumers before changing the contract.
- Link each acceptance criterion to a test in the checklist. Include applicable implementation steps and final verification.

## 3. Write and run the tests for Red

- In the owning backend app, write `APITestCase` tests in `tests.py`. Use the DRF API client and named routes. Assert status codes, response data, permissions, validation errors, and persisted effects as applicable. Test Celery task behavior separately and verify enqueue behavior at the API boundary.
- Put all frontend `*.test.ts` and `*.test.tsx` files under `frontend/src/tests/`. Use Vitest for schemas and pure functions and Testing Library for user interactions. Render with the relevant providers, use a fresh QueryClient with retries disabled, and mock the API boundary. Set up Vitest and Testing Library as described in the frontend workflow if the test scripts are missing.
- Run all new cases before implementing the behavior. Add minimal stubs if needed and fix setup, import, or mock errors. Confirm that tests for new behavior fail at the intended assertion. Regression tests for existing behavior may already pass. Record the Red results in the spec or PR.

## 4. Implement the feature for Green

Implement the smallest change that satisfies a failing test, one TODO at a time. Rerun focused tests after each step.

- **Backend.** Use Django REST framework for API development. Put ViewSets in `views.py`. Register authentication ViewSets with `DefaultRouter` and use explicit paths in other feature apps. Mount feature URL configurations in `config/urls.py`. Inherit from `config.models.BaseModel` for UUIDv7 IDs and timestamps. Put request validation and explicit response fields in `serializers.py`. Apply the contract's permissions and queryset scoping. Include migrations when models change. Put Celery tasks in the owning app's `tasks.py`. Enqueue after commit when jobs depend on persisted data, pass serializable arguments, and make retried tasks safe to run again.
- **Frontend.** Work in `frontend/src/authentication/`, `frontend/src/documents/`, or `frontend/src/invoices/` as applicable. Keep PascalCase `*.tsx` views, typed API calls in the feature's `*Services.ts`, and TanStack Query hooks in its `use*.ts`. Reuse the shared Axios client, QueryClient setup, and route helpers under `@/lib/`. Use React Router for navigation, shadcn/ui and Tailwind for views, Lucide for icons, and React Hook Form with Zod for forms. Render the specified states and invalidate affected queries after successful mutations.
- **Integration.** For changes that span both layers, check that the UI uses the implemented path and method, sends the expected data, and handles the actual response and error shapes.

## 5. Refactor and verify

Remove duplication and rerun the focused tests after refactoring. Run the applicable full checks with project dependencies installed.

From `backend/` for backend changes:

```sh
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py test
```

From `frontend/` for frontend changes:

```sh
pnpm test
pnpm lint
pnpm build
```

Run both sets for changes that span the stack. Use [the GitHub Actions testing workflow](.github/workflows/testing.yml) as the reference for the Docker image builds and Compose smoke checks. Verify affected deployment paths through Nginx when changing API routing, frontend deep links, or proxy behavior. Include a relevant Compose smoke check when changing worker configuration.

When setting up frontend testing in CI, install with `pnpm install --frozen-lockfile` and run the three frontend checks. If editing CI, inspect the workflow-copy checks and keep any files they compare in sync.

## 6. Finish the feature

- Check off completed TODOs and record the verification commands, results, and any outstanding checks in the spec.
- Review the diff against the acceptance criteria. Keep the work focused and include the applicable specs, tests, implementation, migrations, generated UI files, and lockfile updates in the feature PR.
- In the handoff, summarize the behavior delivered, the checks run, and any remaining blockers.

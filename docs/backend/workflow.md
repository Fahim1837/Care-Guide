# Care Guide backend development workflow

Build one feature at a time in `backend/`. Use the Markdown files under `docs/` to define expected behavior. Use the completed project at `E:/Programming/Care Guide` as a reference for existing behavior when available, and record any gaps or discrepancies in the feature spec. Check the frontend spec and current API consumers when documenting a shared API contract.

## Test-driven development

1. **Write the spec.** Create a Markdown spec under `docs/backend/` for the feature. Describe the user goal, endpoints and methods, request and response fields, status codes, validation, permissions, and applicable database changes or background jobs. Number the acceptance criteria so each one can be traced to a test.
2. **List all TODOs.** Add a checklist covering the test cases, ViewSets, router registrations, serializers, permissions, migrations, Celery tasks, and verification that apply to the feature. Break the work into small steps that can be implemented and reviewed individually.
3. **Red.** Write and run the new feature tests before implementing the behavior. Add minimal stubs if needed so the tests run. Fix setup errors, broken imports, and incorrect mocks so each new behavior fails at the assertion that describes it. Regression cases for existing behavior may already pass. Record the expected failures in the spec or PR.
4. **Green.** Implement one TODO at a time, starting with the smallest change that satisfies a failing test. Run the focused tests after each step until every acceptance case passes.
5. **Refactor and verify.** Remove duplication, keep tests asserting observable behavior, and run the full backend checks. Check off the TODOs and review the diff. Keep the branch and PR focused on the feature and include the spec and tests alongside the implementation.

Use this structure for each feature spec.

```markdown
# Feature name

## Goal and references

## Routes and API contract

## Acceptance criteria

- AC-1. Given ..., when ..., then ...

## TODOs

- [ ] Write and run the API test for AC-1.
- [ ] Implement the dependencies and behavior needed by AC-1.
- [ ] Run the backend checks and relevant Docker smoke checks.

## Verification
```

## Library conventions

### Django REST framework

Use Django REST framework (DRF) for API development. Reuse its routing, validation, authentication, permissions, and response handling to ship features faster. Use Django for models, migrations, settings, and the admin.

- **`views.py`** holds API views as DRF ViewSets. Choose a ViewSet that exposes only the actions in the API contract, and keep authentication, permissions, and queryset scoping explicit where the feature needs them.
- **`urls.py`** registers authentication ViewSets with `DefaultRouter`. Other feature apps map paths explicitly. Mount each app's URL configuration in `config/urls.py`.
- **`models.py`** uses the abstract `config.models.BaseModel` for project models. It supplies the UUIDv7 primary key and creation and update timestamps.
- **`backend/utils/`** holds standalone utility functions.
- **`serializers.py`** holds the app's serializers. Define request validation and response fields here. Use `ModelSerializer` for model-backed data and `Serializer` for payloads with their own shape. Declare the fields the API exposes.
- **`tests.py`** holds the app's API tests using DRF's `APITestCase`. Exercise the endpoints through the API client using named routes.

Every backend feature app follows this layout.

### Celery

Define Celery tasks in the owning app's `tasks.py`. When a task depends on a database write, enqueue it after the transaction commits. Pass record IDs or other serializable values to the task. For tasks that can retry, make repeated execution safe for the affected records or external side effects.

## API and task testing

- Use `APITestCase` to cover the documented success responses, invalid input, authentication and permissions, and missing resources where applicable. Assert the response status and body, and check persisted changes or other observable effects when the endpoint changes state.
- For endpoints that queue background work, assert when the task is enqueued and which arguments it receives. Test task behavior separately with deterministic inputs and mock external services where needed. If the endpoint uses an on-commit callback, use `captureOnCommitCallbacks(execute=True)` to exercise it in an `APITestCase`.

## Git, GitHub Actions, and Docker

Use a Git branch for each feature and include the spec, tests, implementation, and any migrations in the PR. Run the focused suite during development, for example `python manage.py test authentication` from `backend/`. Before marking a feature ready, run these commands from `backend/` with the project dependencies installed.

```sh
python manage.py check
python manage.py makemigrations --check --dry-run
python manage.py test
```

The GitHub Actions testing workflow builds the Docker images, runs the Django system checks and backend test suite in the backend container, and smoke-tests the Compose stack through Nginx. Add a relevant smoke check when a feature changes a deployment-sensitive API route, proxy behavior, or worker configuration.

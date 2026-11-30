# Care Guide frontend development workflow

Build one feature at a time in `frontend/`. Use the Markdown files under `docs/` to define expected behavior. Use the completed project at `E:/Programming/Care Guide` as a reference for existing behavior when available, and record any gaps or discrepancies in the feature spec. Check Django's routes and serializers when documenting an API contract.

## Features and file layout

The frontend has three features. Create a separate spec under `docs/frontend/` for each one and follow the full TDD workflow for each feature.

| Feature | Folder under `frontend/src/` | Views | API service | React hooks |
| --- | --- | --- | --- | --- |
| Authentication | `authentication/` | `Login.tsx`, `Register.tsx` | `authenticationServices.ts` | `useAuthentication.ts` |
| Documents | `documents/` | `*.tsx` | `documentsServices.ts` | `useDocuments.ts` |
| Invoices | `invoices/` | `*.tsx` | `invoicesServices.ts` | `useInvoices.ts` |

- **`*.tsx`** files hold feature pages and components. Use PascalCase filenames and compose shadcn primitives into views. Name the Documents and Invoices views after the screens defined in their specs.
- **`*Services.ts`** files hold typed API functions for the feature. Use the shared Axios client, return response data, and propagate request failures to the caller.
- **`use*.ts`** files hold feature hooks. Use them to wrap `useQuery` and `useMutation`, call feature services, and manage feature query keys and cache invalidation. Feature views consume these hooks.

Keep all shared library files together in [`frontend/src/lib/`](../../frontend/src/lib/) and import them through `@/lib/`. Use `axiosApi.ts` for the shared Axios client, `queryClients.ts` for QueryClient setup, `routes.ts` for shared paths and path builders, and `utils.ts` for shared helpers. Keep generated shadcn components under `src/components/ui/` and colocate feature tests and feature-specific schemas with their feature.

## Test-driven development

1. **Write the spec.** Create a Markdown spec under `docs/frontend/` for the feature. Describe the user goal, entry route, expected interactions, validation rules, API contract, and applicable loading, empty, success, and error states. Number the acceptance criteria so each one can be traced to a test.
2. **List all TODOs.** Add a checklist to the spec covering the test cases, feature views, service functions, hooks, necessary shadcn components, routes, schemas, forms, and verification. Break the work into small steps that can be implemented and reviewed individually.
3. **Red.** Write and run all new cases for the feature before implementing its behavior. Tests for new behavior should fail at the assertion that describes the missing behavior. Add minimal stubs if needed to make the tests runnable. Fix setup errors, broken imports, and mock mistakes before counting a failure as Red. Regression cases that describe existing behavior may already pass. Record the expected failures in the spec or PR.
4. **Green.** Implement one TODO at a time, starting with the smallest change that satisfies a failing test. Run the focused tests after each step. Continue until every acceptance case passes.
5. **Refactor and verify.** Remove duplication, keep tests asserting observable behavior, and run the full suite, lint, and build. Check off the TODOs and review the diff. Keep the branch and PR focused on the feature and include the spec and tests alongside the implementation.

Use this structure for each feature spec.

```markdown
# Feature name

## Goal and references

## Route and API contract

## Acceptance criteria

- AC-1. Given ..., when ..., then ...

## TODOs

- [ ] Write and run the test for AC-1.
- [ ] Implement the dependencies and behavior needed by AC-1.
- [ ] Run the full suite, lint, build, and relevant Docker smoke checks.

## Verification
```

## Library conventions

### shadcn/ui and Tailwind CSS

Reuse installed primitives from `@/components/ui`. For a missing primitive, run `pnpm exec shadcn add <component>` from `frontend/` using the existing `base-nova` configuration. For example, add `field` and `input` when building a form that needs them. Review and commit the generated files and any dependency or lockfile changes. Build feature views by composing shadcn primitives. Use Tailwind utilities for layout and spacing, and use the theme tokens in `src/global.css` for colors and other shared styling. [shadcn CLI](https://ui.shadcn.com/docs/cli)

### Lucide React

Import individual icons from `lucide-react`. Treat icons next to visible labels as decorative with `aria-hidden="true"`. Give icon-only buttons an accessible action name, such as `aria-label="Close"`. [Lucide React](https://lucide.dev/guide/react)

### React Hook Form and `@hookform/resolvers`

Create each form with `useForm`, explicit `defaultValues`, and `resolver: zodResolver(schema)`. Use `register` for inputs that accept the standard input props and ref. Use `Controller` for controlled shadcn components such as Select, mapping the control's value and change handler to the field. Submit through `handleSubmit`, display validation messages with shadcn `FieldError`, and associate the label and error with the control. Map documented API field errors through `setError` and show other submission errors at form level. Preserve the user's input on failure and prevent duplicate submissions while the mutation is pending. [shadcn React Hook Form guide](https://ui.shadcn.com/docs/forms/react-hook-form)

### Zod

Keep schemas near the feature that owns the rules. Define constraints and user-facing validation messages in the schema. Infer types from the schema, and use `z.input<typeof schema>` and `z.output<typeof schema>` when coercion or transformation makes the form input and submitted values differ. Unit-test valid values, invalid values, and specified boundaries with `safeParse`. Django validates requests independently, so the UI must also handle the server's errors. [Zod basics](https://zod.dev/basics)

### Axios and TanStack Query

Keep Axios calls in the feature's `*Services.ts` file and reuse the client from `@/lib/axiosApi`. Keep the deployed `/api` proxy in mind when choosing the API base URL. Set up one stable `QueryClient` in `@/lib/queryClients` and mount `QueryClientProvider` at the app entry point when the first feature needs server state. Define feature queries and mutations in the feature's `use*.ts` file.

- Use `useQuery` for reads. Include every request input that affects the result in the query key, such as the resource ID or active filters. Enable dependent queries once their required inputs are available. Render loading, error, empty, and populated states as specified. [TanStack Query keys](https://tanstack.com/query/v5/docs/framework/react/guides/query-keys)
- Use `useMutation` for creates, updates, and deletes. Trigger the mutation from the relevant user action or validated form submission. Use `isPending` for submission feedback and handle failure in the feature UI. On success, invalidate affected query keys and return or await the invalidation promise when the workflow depends on refreshed data. [Invalidation from mutations](https://tanstack.com/query/v5/docs/framework/react/guides/invalidations-from-mutations)

### React Router DOM

Use `BrowserRouter` at the app entry point and define page routes with `Routes` and `Route`. Keep shared paths and path builders in `src/lib/routes.ts` as routes are added. Use `Link` or `NavLink` for navigation, `useNavigate` for redirects following an action, and `useParams` or `useSearchParams` to read URL state. Give unmatched routes a fallback page. Test routing with `MemoryRouter` and explicit `initialEntries`. Smoke-test a direct load of a nested route through Docker once the app has one, using the existing Nginx SPA fallback. [React Router v7](https://reactrouter.com/7.18.7/api/declarative-routers/MemoryRouter)

## Unit and component testing

The frontend currently has build and lint scripts. Set up Vitest and Testing Library as the first frontend tooling task. Run the following from `frontend/`.

```sh
pnpm add -D vitest jsdom @testing-library/react @testing-library/dom @testing-library/user-event @testing-library/jest-dom
```

Configure Vitest to use `jsdom` for component tests, resolve the same `@/` aliases as Vite, and load a setup file that imports `@testing-library/jest-dom/vitest` and registers Testing Library cleanup. Add `test` as `vitest run` and `test:watch` as `vitest`. Commit the package and lockfile changes with the setup. [Vitest](https://vitest.dev/guide/) · [React Testing Library](https://testing-library.com/docs/react-testing-library/intro/)

- Colocate `*.test.ts` and `*.test.tsx` with the code they cover. Unit-test schemas and pure functions directly. Use component tests for form interaction, validation messages, route behavior, and server-state feedback.
- Render the real feature with its providers. Use a fresh `QueryClient` per test with retries disabled and mock the API boundary for deterministic success and failure responses.
- Find elements by accessible role or label, use `userEvent.setup()` for interactions, and await asynchronous UI changes with `findBy*` or `waitFor`. Cover the behavior Care Guide adds when composing shadcn components.

## Git, GitHub Actions, and Docker

Use a Git branch for each feature and include the spec, tests, implementation, and any generated shadcn or lockfile changes in the PR. Once the testing setup is in place, run these checks from `frontend/` before marking a feature ready.

```sh
pnpm test
pnpm lint
pnpm build
```

As part of the testing setup, add a frontend CI step or job that installs with `pnpm install --frozen-lockfile` and runs those three commands. Keep `.github/workflows/testing.yml` and `github/testing.yml` synchronized because the existing workflow checks both copies. Keep the existing Docker image builds and Compose smoke checks as the verification for the packaged frontend and its routing through Nginx. Add a smoke check when a feature changes a deployment-sensitive path or proxy behavior.

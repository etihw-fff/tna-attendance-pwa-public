# TNA Technology Stack

Status: **Final v2 / Current baseline**

This document records the current technology baseline for TNA. The stack is changed only when a concrete product requirement, compatibility/security issue, or material upstream change justifies it.

The application itself should use the best practical solution for TNA. Supporting tooling should remain understandable by one maintainer and suitable for a small professional team without becoming a second product.

## Selected stack

| Area                           | Selection                                            | Responsibility                                                                                |
| ------------------------------ | ---------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Framework                      | Next.js                                              | Application framework and App Router                                                          |
| UI                             | React                                                | UI implementation                                                                             |
| Language                       | TypeScript (`strict`)                                | Static type safety                                                                            |
| Runtime                        | Node.js 24                                           | Application and tooling runtime                                                               |
| Package manager                | npm                                                  | Dependency and script management                                                              |
| Database platform              | Turso                                                | Hosted libSQL/SQLite databases                                                                |
| Remote SQL                     | `@tursodatabase/serverless/compat`                   | Production remote Turso SQL access                                                            |
| Local regression DB            | `@libsql/client`                                     | Local `file:` SQLite regression tests only                                                    |
| Turso Platform management      | TNA REST wrapper                                     | Provision/delete/token operations with bounded timeout and unknown-outcome recovery semantics |
| DB access style                | Parameterized SQL + transactions                     | Explicit data access and atomic operations                                                    |
| Runtime validation             | Zod                                                  | Trust-boundary parsing and validation                                                         |
| Form state                     | React Hook Form + `zodResolver`                      | Non-trivial client forms                                                                      |
| Client server state            | TanStack Query                                       | Refetching, invalidation and mutation state                                                   |
| HTTP                           | Native `fetch`                                       | Generic HTTP requests                                                                         |
| Styling                        | Tailwind CSS + required custom CSS                   | UI, PWA, and browser styling                                                                  |
| Animation                      | Motion for React                                     | Non-trivial UI transitions                                                                    |
| Icons                          | Lucide React                                         | Generic application icons                                                                     |
| Unit/module tests              | Jest                                                 | Pure/domain, server and module behavior; Node environment by default                          |
| React UI tests                 | React Testing Library                                | User-observable React behavior in jsdom                                                       |
| RTL interaction/assertions     | `user-event` + `jest-dom`                            | User interaction and DOM assertions; supporting libraries, not separate test layers           |
| Native integration regressions | `tsx` scripts                                        | Focused real-SQLite or native-dependency checks that are unnatural to force through Jest      |
| API mocking (when needed)      | MSW                                                  | Optional network-level mocks for Jest/RTL; not currently active                               |
| Browser E2E                    | Playwright                                           | Critical real-browser flows and browser matrix                                                |
| JS/TS lint                     | ESLint + `eslint-config-next`                        | JavaScript/TypeScript linting                                                                 |
| CSS lint                       | Stylelint                                            | Hand-authored CSS linting                                                                     |
| Formatting                     | Prettier + Tailwind plugin                           | Formatting and Tailwind class ordering                                                        |
| Dead-code analysis             | Knip                                                 | Unused files, exports and dependencies                                                        |
| CI                             | GitHub Actions                                       | Repository quality gate                                                                       |
| Dependency security            | `npm audit`                                          | Critical all-dependency and high production-dependency gate                                   |
| Password/PIN KDF               | Argon2id via `argon2`                                | Password/PIN hashing and verification                                                         |
| HOTP/TOTP                      | `otplib`                                             | Standards-based OTP primitives                                                                |
| WebAuthn                       | `@simplewebauthn/server` / `@simplewebauthn/browser` | User/Host passkey registration and signature verification                                     |
| Random IDs/tokens              | Node.js `crypto`                                     | Cryptographic randomness                                                                      |
| Auth/session orchestration     | TNA domain code                                      | Identity, authorization, session and lifecycle rules                                          |
| PWA                            | Next.js manifest/installability                      | Installable PWA metadata                                                                      |

## Turso client boundary

Production remote SQL uses `@tursodatabase/serverless/compat`. `@libsql/client` remains intentionally installed because focused regression checks create `file:` SQLite databases.

Turso Platform database provisioning, deletion and token operations remain on the existing TNA REST wrapper. The wrapper applies request timeouts and preserves recovery for operations whose remote outcome may be unknown after a timeout or network failure. Replacing it with a platform SDK is appropriate only when the replacement can preserve those guarantees through supported APIs.

## State ownership

- Server Components / Route Handlers: server-side rendering and server operations where appropriate.
- TanStack Query: client-side server state requiring refetching, invalidation, lifecycle refresh or mutation status.
- React Hook Form: non-trivial form state.
- `useState` / `useReducer`: feature-local UI state.
- URL/search params: navigable or shareable state.

Zustand or Redux should be introduced only if a concrete global client-only state responsibility appears that is not already covered by the above.

## Validation boundary

Zod is used for structural validation of untrusted input such as request bodies, relevant query/path parameters, client API responses, environment data and non-trivial form inputs.

Zod does not replace business rules such as authorization, company lifecycle, membership, monthly locks, closing periods, database existence, or race/recovery logic.

## Authentication and security boundary

TNA delegates standard primitives but keeps application-specific security policy in domain code:

- Argon2id for new password/PIN hashes.
- `otplib` for HOTP/TOTP primitives.
- Node.js `crypto` for secure randomness.
- SimpleWebAuthn for standard WebAuthn ceremonies; TNA owns session-bound enrollment, account binding, challenge consumption and revocation.
- TNA domain code for authorization, session revocation, company suspension invalidation, OTP replay policy, recovery-code one-time use, rate limiting and security events.

## Testing responsibility

Jest is the normal runner. Pure logic, server behavior and ordinary module-level tests run in Node by default. RTL runs through Jest only for React UI behavior and uses jsdom explicitly; its assertions should follow accessible, user-observable behavior rather than CSS/animation implementation details.

A small focused `tsx` regression layer remains only for high-risk checks that need real local SQLite state or native dependency chains that are unnatural to force through `next/jest`. It protects persisted lifecycle/security behavior rather than source-code shape or statement ordering. MSW is not currently active. If a Jest/RTL test later needs a network-level API mock, MSW is the selected option for that auxiliary role; it must not become its own test layer. Playwright does not use MSW. TOTP keeps its focused primitive dependency check.

Playwright owns browser-critical flows. Chromium is the primary E2E browser, WebKit provides limited Safari-family smoke coverage, and small-mobile/desktop guard projects cover important responsive/device boundaries.

See [testing.md](./testing.md) for commands and validation scope.

## Intentionally not selected

| Technology                              | Decision                                                                                       |
| --------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Vitest                                  | Not used; Jest remains the normal unit/component/integration runner                            |
| Cypress                                 | Not used; overlaps Playwright                                                                  |
| Real-environment mutation E2E framework | Removed; no production/staging mutation framework is maintained without a concrete requirement |
| Zustand / Redux Toolkit                 | Not currently required by TNA state ownership                                                  |
| SWR                                     | Not used; overlaps TanStack Query                                                              |
| Prisma / Drizzle                        | Not used; explicit SQL and transactions remain appropriate                                     |
| Axios                                   | Not used; native `fetch` covers current generic HTTP requirements                              |
| Sass/LESS/vanilla-extract/CSS-in-JS     | Not introduced; overlaps Tailwind + required custom CSS                                        |
| Husky / lint-staged / commitlint        | Not currently required; repository validation is centralized in scripts/CI                     |
| Offline service-worker synchronization  | Not currently required and would add data conflict/security complexity                         |

## Change control

Do not change the stack merely because another tool is popular or technically possible. Re-evaluate when a concrete requirement, verified incompatibility/security issue, or meaningful upstream change alters the trade-off.

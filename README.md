# TNA 勤怠管理 PWA

Next.jsで構築した勤怠管理PWAです。

一般利用者の勤怠記録、Hostによる利用者・会社設定の管理、Adminによる会社ライフサイクル・認証・運用管理を1つのアプリケーションで扱います。ルート画面は利用中のSessionに応じてLogin / Host / User画面を切り替え、Admin機能は`/admin`配下に分離しています。

## 主な機能

- User
  - 勤怠記録の作成・編集・削除
  - 月単位の履歴確認
  - パスキー認証（従来のPIN認証も利用可能）
  - 会社設定に基づく締め日・休憩・丸め・深夜/時間外設定の反映
- Host
  - Userの作成・更新・無効化
  - User PIN管理・パスキーの取り消し
  - Host自身のパスキー認証
  - 会社の基本設定、締め日、勤怠丸め、休憩、時間外設定
  - 月次勤怠の確認
- Admin
  - 会社の作成・停止・再開・置換・完全削除
  - Admin Password + TOTP MFA
  - Hostのパスキー取り消し
  - Recovery Code、Session、Security Event管理
  - 失敗・中断した管理操作のRecovery
- Internal API
  - 将来の親サイトから会社作成・検証・設定変更・停止・再開・置換を行うためのserver-to-server API

詳細なAdmin仕様は[ADMIN_SETUP.md](./ADMIN_SETUP.md)、DB構成は[DB_SETUP.md](./DB_SETUP.md)、運用Recoveryは[OPS_RECOVERY.md](./OPS_RECOVERY.md)を参照してください。

## 開発方針

AIを活用して設計・実装・テストを行ったプロジェクトです。変更の検証は自動テストとCIを通じて行い、実運用への適用は別途確認します。

## 技術スタック

| 分類                    | 採用技術                                           |
| ----------------------- | -------------------------------------------------- |
| Framework               | Next.js 16 / App Router                            |
| UI                      | React 19 / TypeScript 6 / Tailwind CSS 4 / Motion  |
| Form / Validation       | React Hook Form / Zod                              |
| Client server state     | TanStack Query                                     |
| Icons                   | Lucide React                                       |
| Database                | Turso / `@tursodatabase/serverless`                |
| Security primitives     | Argon2id (`argon2`) / `otplib` / Node.js `crypto`  |
| Unit / Module Test      | Jest 30                                            |
| React UI Test           | React Testing Library / Testing Library User Event |
| E2E                     | Playwright                                         |
| Lint / Format / Cleanup | ESLint / Stylelint / Prettier / Knip               |
| Runtime                 | Node.js 24                                         |

バージョンの正確な値は[package.json](./package.json)、技術選定と責務分離は[docs/technology-stack.md](./docs/technology-stack.md)を正とします。

アプリケーションのremote Turso SQL accessは`@tursodatabase/serverless/compat`を使用しています。`@libsql/client`は`file:` SQLiteを作成するローカル回帰テストのために残しています。Turso Platformのdatabase作成・削除・token操作は、既存のtimeout / unknown-outcome recovery保証を維持するため現行REST wrapperを保持しています。

## アーキテクチャ概要

### アプリケーション

```text
app/
  admin/          Admin UI
  api/            Route Handlers
  layout.tsx      App Router root layout
  page.tsx        勤怠PWA entry

src/
  components/     共通UI
  features/       UI機能・controller
  screens/        Login / Host / User画面
  server/         認証・DB・業務処理・security
  utils/          共通ロジック

db/
  schema/         現行SQL schema

scripts/          DB・Admin・maintenance CLI
test/regression/  Node回帰テスト
e2e/              Playwright E2E
```

### Database

DBは責務ごとに3層へ分離しています。

```text
Admin DB
  └─ Admin認証 / MFA / Session / Audit / Security Event

Management DB
  └─ Company / Host / User / Login / Session / Internal API / 運用状態

Company DB
  └─ Attendance / Edit log / Export log / Monthly lock
```

公開Company IDはCompany DBへ複製せず、Management DBの会社mappingから対象Company DBを解決します。

詳細なテーブル構成、schema適用、reset手順は[DB_SETUP.md](./DB_SETUP.md)を参照してください。

## 開発環境

### 必要条件

- Node.js 24.x
- npm
- Turso Admin DB
- Turso Management DB

Node.jsのmajor versionは`.nvmrc`と`package.json#engines`で固定しています。

### 1. Dependencyをインストール

```bash
npm ci
```

### 2. 環境変数を準備

```bash
cp .env.local.example .env.local
```

`.env.local.example`を基準に、利用するTurso DBとApplication Secret等を設定してください。

Secret、TOTP Secret、Recovery Code、DB Tokenなどの実値はリポジトリへcommitしないでください。

### 3. DB schemaを適用

既存データを保持して現行schemaを適用する場合:

```bash
npm run db:apply:all
```

開発・テストDBを破壊的に作り直す場合は、先に[DB_SETUP.md](./DB_SETUP.md)のreset条件と注意事項を確認してください。

### 4. Admin Passwordを設定

```bash
npm run admin:set-password
```

Admin MFAの初回登録・Recovery Code・reset手順は[ADMIN_SETUP.md](./ADMIN_SETUP.md)を参照してください。

### 5. 開発サーバーを起動

```bash
npm run dev
```

## パスキー認証

User・Hostは、有効なログインセッションがあれば、追加のPIN入力や管理者の承認なしに対応端末でパスキーを登録できます。登録後は端末の本人確認でログインでき、従来のPIN認証も利用できます。Admin自身の認証はPassword + TOTP MFAを維持します。

パスキーを有効にするには、Management DBへの追加スキーマ適用と、実際のHTTPS Originに対応する`PASSKEY_ORIGIN`の設定が必要です。既存運用環境への適用順序・取り消し方法・検証範囲は[docs/passkeys.md](./docs/passkeys.md)を参照してください。

## 品質チェック

Node.js 24.xとnpmを使用します。依存関係のインストール後、検証を一括実行できます。

```bash
npm ci
npx playwright install chromium webkit
npm run verify
```

`verify` はPrettier・Stylelint・Knip・ESLint・型チェック・Next.jsビルド・Jest/RTL・Node回帰テスト・Playwright E2E・Netlify Functionsビルド・依存関係のセキュリティ監査を実行します。Storybookの静的ビルドは別コマンドです。

個別コマンド:

```bash
npm test
npm run test:jest
npm run test:jest:watch
npm run test:e2e
npm run storybook
npm run build-storybook
npm run build:netlify-functions
npm run audit:security
```

テストの責務と実行条件は[docs/testing.md](./docs/testing.md)を参照してください。

## CI

GitHub Actionsでは、`main`へのpushとPull RequestでCIを実行します。新しいリポジトリではGitHub-hosted Ubuntuランナーを使用します。Storybookのビルド検証は別ワークフローで実行します。

依存関係の監査はCIで実行します。CIを通過していても全依存関係の脆弱性がゼロとは限りません。監査の合格基準は`package.json`の`audit:security`で確認できます。

## 主な運用コマンド

```bash
# Schema
npm run db:apply:admin
npm run db:apply:management
npm run db:apply:all

# DB状態確認
npm run db:inspect

# Admin credential
npm run admin:set-password
npm run admin:reset-mfa

# Security / maintenance data
npm run db:maintenance
```

destructiveなDB resetや運用Recoveryを行う場合は、READMEだけで判断せず[DB_SETUP.md](./DB_SETUP.md)と[OPS_RECOVERY.md](./OPS_RECOVERY.md)の手順を確認してください。

## ドキュメント

- [DB_SETUP.md](./DB_SETUP.md) — DB分離、schema、reset、Turso運用
- [ADMIN_SETUP.md](./ADMIN_SETUP.md) — Admin認証、MFA、Recovery Code、Internal API
- [OPS_RECOVERY.md](./OPS_RECOVERY.md) — 中断・失敗した運用処理のRecovery
- [docs/technology-stack.md](./docs/technology-stack.md) — 現行技術選定と責務分離
- [docs/passkeys.md](./docs/passkeys.md) — User・Hostのパスキー認証、登録・失効・展開手順
- [docs/testing.md](./docs/testing.md) — テスト/validation/CI方針
- [.env.local.example](./.env.local.example) — 環境変数template

## Security上の注意

Userの通常ログインでは、導入先の要件に基づき、認証失敗回数による制限や待機時間を設けていません。勤怠記録の即時性を優先し、認証失敗に伴う記録の先送りや記録漏れを避けるための設計判断です。PINの推測による不正ログインのリスクは残ります。Hostの通常ログインは管理権限を考慮し、アカウント単位の短時間の試行制限を設けます。Hostの重要操作時の再認証およびAdminの認証には独立した試行制限を設けています。

- Admin認証情報は専用Admin DBへ分離します。
- 新規作成・明示変更されるAdmin Password / User・Host PINのhashにはArgon2idを使用し、legacyまたは旧key versionのhashは成功verification時にcurrent Argon2id / current key versionへCAS移行します。
- Admin MFAの標準Base32 / TOTP primitiveは`otplib`を使用し、replay prevention、Recovery Code一回利用、Session revocation等のTNA固有policyはapplication側で管理します。
- 高リスクAdmin操作では操作時のcredential確認を行います。
- Secretやcredentialの実値をソース、log、documentationへ残さないでください。
- reset系commandは開発・テスト用の破壊的操作です。実行条件を必ず[DB_SETUP.md](./DB_SETUP.md)で確認してください。

## License

現在、このリポジトリには公開利用を許諾するLicense fileを置いていません。

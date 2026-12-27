# TNA テスト・検証ガイド

この文書は現行の`package.json`、`playwright.config.ts`、`jest.config.mjs`、GitHub Actionsワークフローに基づく実行ガイドです。

## 一括検証

Node.js 24.xで依存関係をインストールし、Playwrightのブラウザを準備してから実行します。

```bash
npm ci
npx playwright install chromium webkit
npm run verify
```

`npm run verify` は書式・Lint・未使用コード・型・Next.jsビルド・Jest/RTL・Node回帰テスト・Playwright E2E・Netlify Functionsビルド・依存関係監査を確認します。

## テストの役割

- **Jest**: サーバー処理、認証・権限、勤怠集計、バリデーションなどのモジュール単位の振る舞い。通常はNode.js環境で実行します。
- **React Testing Library**: Jest上でReactの表示とユーザー操作を検証します。必要なテストだけjsdomを使用します。
- **Node標準テスト**: `test/regression/*.test.mjs`でSQLの競合制御やTOTPなどの回帰を検証します。
- **Playwright**: `e2e/`で実ブラウザのログイン、勤怠、Host/Admin操作、画面復帰、端末条件などの重要な経路を検証します。
- **WebAuthn**: `e2e/passkey-ceremony.spec.ts`ではChromium CDP仮想認証器と一時SQLite DBを用い、実際の署名によるUser・Hostの登録、ログイン、再利用拒否、取り消しを確認します。HTTPルート全体や実機の動作確認とは別です。
- **Storybook**: `.stories.tsx`を使って画面や状態を手動確認します。Storybook内に別の自動テスト層を設けません。

## 個別コマンド

```bash
npm test                          # JestとNode回帰テスト
npm run test:jest                 # Jest・RTL
npm run test:jest:watch           # Jest監視モード
node --test test/regression/*.test.mjs
npm run build                     # Next.js製品ビルド
npm run test:e2e                  # Playwright（先にビルドが必要）
npm run storybook                 # Storybookのローカルプレビュー
npm run build-storybook           # Storybook静的ビルド
npm run build:netlify-functions   # Netlify Functionsビルド
npm run audit:security            # 依存関係の監査基準
```

Playwrightの実行時には`playwright.config.ts`がテスト用サーバーを起動します。CIでは`npm run build`の成功後にE2Eを実行します。テスト用のモックデータと実運用データを混同しないでください。

## GitHub Actions

`.github/workflows/ci.yml`は`main`へのpushとPull Requestで実行します。`.github/workflows/storybook-verify.yml`はStorybook設定・アプリケーションのソース・公開アセット・依存関係などの変更を検出した場合のビルド確認です。

セキュリティ監査は`npm audit --audit-level=critical`と`npm audit --omit=dev --audit-level=high`を実行します。通過してもModerateや開発用のHighが残る場合があります。

テストの追加・変更は、正常な運用で起こり得る重要なリスクを守るために必要な場合に限ります。単なる実装詳細の確認や、Storybookの手動プレビューの自動化を目的にテストを増やしません。

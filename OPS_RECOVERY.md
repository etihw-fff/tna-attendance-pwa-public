# TNA 運用・復旧手順

この文書は、TNAの通常運用で自動回復できない状態や、Turso側の障害・誤操作から復旧するための最低限のRunbookです。勤怠データの保持期間を定める文書ではありません。

## 1. 日常監視

Adminの `Operations` 画面で次を確認します。

- Company DB cleanup の pending / failed / processing停滞
- Overtime reconciliation の未完了
- Internal API の `unknown`
- Security / Audit event delivery の未完了
- Active Company Write Lease
- Maintenance の最終正常完了時刻

安全に自動再試行できるCleanup/Overtime/Security-Audit配送処理はMaintenanceから再試行します。`unknown` のInternal Operationは、外形的な会社状態だけで成功扱いにしません。requestId自身の `internal_api_logs.applied_at` checkpointと安全なpostconditionで当該操作の結果を証明できる場合だけ自動成功へ収束します。証明できないものは `unknown` のまま、要求内容と現在状態を照合してから新しいrequestIdで再操作するか、手動復旧します。

Company ID変更はManagement DB内の単一transactionで実行され、Company DB側に公開Company IDを保存しません。そのためCompany ID変更専用の分散migration/recovery手順やCompany ID reservation recoveryはありません。失敗時はtransaction全体がrollbackされ、再読み込み後に通常操作として再実行します。

## 2. Backup方針

TNAはAdmin DB、Management DB、会社ごとのCompany DBを別DBとして扱います。Provider側のPoint-in-Time Recovery / Backup機能を利用する場合も、Management DBだけを復旧してCompany DBを復旧しない、といった片側だけの復旧を避けます。

最低限、以下を復旧対象として管理します。

- Admin DB
- Management DB
- Management DBの `company_databases` に登録されている全Company DB
- Netlify等のDeployment環境変数
- `APP_SECRET` の現在Versionと、旧Versionで作成されたcredential / encrypted valueが残る間に必要な旧Version
- Turso Platform API Token（Repositoryへ保存しない）

Secret/Tokenの平文をRepository、Patch ZIP、ログ、Backup説明ファイルへ保存してはいけません。

## 3. Restore手順

1. 書込みを止めるか、対象Companyを安全に停止する。
2. ProviderのPITR/Backupから、必要な時点のAdmin / Management / Company DBを復元する。
3. 復元によってDB URLやDB Tokenが変わった場合、Deployment環境変数またはManagement DBのCompany DB mappingを更新する。
4. Company DB Tokenは必要に応じて新規発行し、古いTokenを無効化する。
5. `npm run db:inspect` とAdmin `Operations` 画面で、Schema・Mapping・未完了Jobを確認する。
6. 代表Companyについて、Admin Login、Host Login、User Login、勤怠参照、月締め状態、過去の残業計算を確認する。
7. 復旧時点より後に失われた可能性がある更新を、Audit/Security/Internal logと照合する。
8. 動作確認後に書込みを再開する。

## 4. Restore verification

「DBが開ける」だけでは復旧完了にしません。少なくとも次を確認します。

- Admin / Management / Company DBのSchema readiness
- `companies` と `company_databases` の対応
- `company_databases` のmappingが意図した物理Company DBを指していること
- 各Company DBに `attendance_records` / `attendance_edit_logs` / `export_logs` / `monthly_locks` が存在すること
- active Hostが最低1人存在すること
- active User数とPlan上限の整合
- 月締め履歴が保持されていること
- `attendance_edit_logs` を含む勤怠履歴が保持されていること
- 残業Policy履歴と対象日計算の整合
- 失効させるべきSessionが復活していないこと

## 5. Secret / Key custody

- `APP_SECRET` はDeployment Secretとして保持し、Repositoryへ保存しない。
- Rotation時は `APP_SECRET_VERSION` を更新し、旧Versionを `APP_SECRET_PREVIOUS_JSON` に保持する。PIN / Admin passwordのhash、User PIN / Admin MFA secret / Company DB tokenのsealed value、未使用Recovery Codeなど、旧Versionに依存する保存値が残っている間は対応する旧Secretを削除しない。旧Version依存の保存値をすべて現在Versionへ置換・再発行・失効できたことを確認してから旧Secretを削除する。
- Turso Platform Tokenは必要最小限のScopeで発行し、定期的または漏洩疑い時にRotationする。
- Company DB Tokenは有効期限付きで発行し、`company_databases.token_expires_at`へ期限を保存する。Maintenanceで期限前Rotationする。漏洩時はProvider側で古いTokenを明示的に無効化する。
- Recovery CodeはHashのみDB保存し、平文Codeは発行時だけAdminへ表示する。

## 6. Provider障害

Turso/Hosting Provider障害中に「成功したか不明」な破壊的操作を繰り返し送信しません。Internal APIは同じrequestIdの意味を保持し、状態不明なら `unknown` として止めます。Provider復旧後、Admin `Operations` 画面・Provider側状態・TNA DB状態を照合してから再開します。

## 7. 定期Restore試験

本番運用を始める場合、Backupが存在するだけでなく、隔離した検証環境でRestoreして上記Verificationを実施できることを定期的に確認します。Restore試験では本番DB URL・本番Tokenへ誤接続しないようにします。

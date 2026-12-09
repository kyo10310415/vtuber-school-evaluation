# VTuberスクール 成長度リザルトシステム

## 開発用Cloudflareツール

Wranglerは4.153.0に固定しています。内部依存はMiniflare 5のベータ版を含むため、
更新時はセキュリティテストとビルドに加え、`npm run dev`、`npm run dev:sandbox`、
`npm run cf-typegen` のローカル互換性を確認してください。実APIの認証情報や本番DBは
検証に使いません。Render向けビルドでは既存の処理により開発依存を除去します。

Miniflareが `ws` 8.21.0 を固定しているため、Miniflare配下の `ws` だけを
[GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr) の修正版 `8.23.0` に
上書きしています。Wranglerの更新時に、Miniflareが修正版を採用していればこの上書きを削除してください。

## Node.jsの実行バージョン

ローカルとRenderのNode.jsは、`.node-version`の`22.23.5`を使用します。依存パッケージの更新とは別に、実行環境のセキュリティ更新を適用するための固定です。Renderに`NODE_VERSION`が設定されている場合はそちらが優先されるため、配備後のログで実際のバージョンを確認してください。今後のパッチ更新時は、`npm run test:security`と`npm run build`を隔離環境で確認してから、このファイルを更新します。

## SEC-018 / SEC-020：配備前の認証設定

全業務APIと画面はSSOのadmin/leaderを要求します。crewは許可しません。従来のAPI認証除外は撤去し、公開するのはGET/HEAD `/api/health`の固定応答のみです。匿名APIは401、認証済みでも権限不足は403です。APIのqueryにauth_tokenを指定しても認証できません。HTMLのSSO着地時のみtokenをcookieへ移し、URLから取り除きます。SSOはHS256・1時間以内・このサービスのtargetUrl.originを検証します。

配備前にRenderのEnvironmentへ以下を設定し、既存利用者のadmin/leader roleとWannaV-mainの登録URLを確認してください。秘密値はコード・ログ・チャットへ貼り付けません。

| Key | 設定 |
|---|---|
| JWT_SECRET | WannaV-mainと同じ、32文字以上の既存の強い共有鍵。公開された既定値は禁止 |
| EVALUATION_JOB_TOKEN | JWT_SECRETとは別の、32文字以上のランダムなジョブ署名鍵 |
| APP_ORIGIN | 実際のHTTPS origin。通常は https://vtuber-school-evaluation.onrender.com （パス・queryなし） |
| DASHBOARD_URL | 共通ダッシュボードURL。既定値は https://wannav-main.onrender.com |

JWT_SECRET・ジョブ鍵・APP_ORIGINが不十分なら起動を拒否します。既存の安全な共有鍵を不要に交換しません。過去に公開既定鍵を使用した場合は、所有者が全SSO連携先での鍵交換と既存セッション失効を調整してください。

daily/weekly GitHub Actionsは、同じEVALUATION_JOB_TOKENをリポジトリのSettings → Secrets and variables → Actionsへ登録してから切り替えます。任意のrepository variable EVALUATION_BASE_URLは公開originです。Actionsはscope・audience・issuer・90秒有効期限・一意のjtiを持つHS256 JWTをリクエストごとに発行します。鍵自体やtokenはログへ出さず、応答も許可した件数・状態だけに制限します。既存の匿名curlや単純なBearer共有鍵はそのまま使えません。

ジョブ認証で許可するのはPOST `/api/analytics/auto-fetch`、`/api/auto-evaluate`、`/api/auto-evaluate-x-only`、`/api/x/evaluate-batch-auto`だけです。ジョブ鍵で生徒一覧・診断・その他管理APIを操作できません。使用済みjtiは有効期限まで同一プロセス内で拒否し、再試行時は新しいJWTを発行します。再送防止の記録はプロセス内メモリであり、複数インスタンスや再起動をまたぐ厳密な一意性は保証しません。実行したバッチ自体の冪等性は別途設計が必要です。

POST等のブラウザ変更要求はAPP_ORIGINとOriginの一致を要求します。従来のGET評価APIにも副作用があるため、OAuth戻り先以外のAPIはブラウザのcross-site/same-site呼出しを拒否します。OAuthのstate等の別所見を解消したものとは扱いません。

`/api/admin/run-migrations`は全員に410を返し、公開HTTPからDB移行を実行できません。DB移行は既存の運用手順で所有者が別途実行します。この変更でDBschema・本番DB・cronを変更しません。定期処理はこのリポジトリでは外部Actionsであり、今回は実行していません。

`npm run test:security`はmockのHono appと署名clientを使い、実DB・Google・Gemini・本番へ接続しません。既存npm testはlocalhostへcurlするコマンドのため、隔離検証では使用しません。既存package-lockにプラットフォーム依存の欠落がありnpm ciは失敗します。依存版やlockを修正せず、検証環境のみnpm install --ignore-scripts --package-lock=falseで導入しました。既存buildは静的ファイルcopyのみで、dist/_worker.jsはsrc/index.tsxを再exportします。Node本番起動とWrangler本番環境の実SSO・外部APIは配備後に別途確認が必要です。

注意：SEC-019で検出した現行テストスクリプトとGit履歴のGoogleキー形式固定値は、この2所見の修正では失効できません。所有者による管理画面での失効・再発行・利用履歴確認が別途必要で、キーの値は報告しません。切戻し時も匿名APIや公開既定鍵を復活させず、必要なら上流で公開を止めてから対応してください。

VTuber育成スクールの生徒様の成長度を評価・可視化するシステムです。Google Gemini AIを活用してトークメモを自動分析し、S〜Dの5段階評価でプロレベルセクションの採点を行います。

## 📊 プロジェクト概要

### 完成済み機能

✅ **プロレベルセクション評価（6項目）**
- 欠席評価（生徒管理のレッスン報告から取得）
- 遅刻評価（トークメモのAI分析：S or D）
- ミッション評価（トークメモのAI分析：S〜D）
- 支払い評価（支払い管理APIから取得）
- アクティブリスニング評価（トークメモのAI分析：S〜D）
- 理解度評価（トークメモのAI分析：先生の質問への回答内容で評価）

✅ **YouTube評価（S～D の5段階評価）**

チャンネル指定は `UC` から始まる24文字のID、`@handle`（ドット・日本語を含む）、YouTubeの `/channel/UC...`・`/@handle` URLに対応します。URLは `youtube.com`・`www.youtube.com`・`m.youtube.com` のみ受け付けます。メールアドレスや `/user/`・`/c/` 形式は対応していません。ハンドルは公式APIの `forHandle` で正式なチャンネルIDへ解決し、そのIDで動画を取得します。

- 週4回の配信達成度
- 1回90分以上の配信達成度
- 登録者伸び率
- エンゲージメント率
- タイトル・サムネイル品質

✅ **X（Twitter）評価（S～D の5段階評価）**
- 1日2回の投稿達成度
- 週2回の企画投稿達成度
- フォロワー伸び率
- エンゲージメント率
- インプレッション伸び率

✅ **YouTube Analytics 詳細データ**
- OAuth 2.0 認証による個人データアクセス
- 動画タイプ別分析（ショート/通常動画/ライブ配信）
- 再生回数、高評価、コメント、視聴時間などの詳細メトリクス
- **自動週次データ取得**（毎週水曜日 10:00 JST）
- **履歴データ保存**（PostgreSQLに自動保存）
- **グラフ表示**（Chart.jsで推移を可視化：2軸グラフ対応）

✅ **バックエンドAPI**
- `/api/evaluate` - **統合評価実行エンドポイント**（プロレベル + YouTube + X）
  - プロレベル評価を実行
  - YouTube評価を実行（YouTubeチャンネルIDがある生徒のみ）
  - X評価を実行（Xアカウントがある生徒のみ）
  - 評価結果を自動的にキャッシュに保存
- `/api/students` - 生徒一覧取得
- `/api/evaluation/complete/:studentId` - 統合評価取得（プロレベル + YouTube + X）
  - キャッシュ優先で取得（cache=trueパラメータ）
- `/api/youtube/evaluate/:studentId` - YouTube評価
- `/api/x/evaluate/:studentId` - X評価
- `/api/prolevel/:studentId` - プロレベル評価
- `/api/monthly-report/:studentId` - 月次レポート（複数月比較）
- `/api/auto-evaluate` - バッチ処理による自動評価（全生徒一括評価）
- `/api/analytics/by-type` - 動画タイプ別アナリティクス取得（履歴保存対応）
- `/api/analytics/history/:studentId` - アナリティクス履歴取得
- `/api/analytics/auto-fetch` - 週次自動データ取得（Cron用）
- `/api/health` - ヘルスチェック

✅ **フロントエンド（グラフ・チャート可視化対応）**
- **トップページ** (`/`)
  - 生徒一覧表示
  - 採点実行ボタン
  - 学籍番号検索
  - ステータスフィルター
  
- **評価詳細ページ** (`/evaluation-detail`)
  - プロレベル評価の詳細表示
  - **YouTube評価の可視化**:
    - 登録者数・再生回数・配信頻度（Chart.js ドーナツチャート）
    - エンゲージメント率（Chart.js ドーナツチャート）
    - コンテンツ品質（Chart.js 棒グラフ）
    - 最近の動画一覧表示
  - **X評価の可視化**:
    - フォロワー数・投稿数・インプレッション（Chart.js パイチャート）
    - エンゲージメント内訳（いいね・リツイート・リプライ）（Chart.js パイチャート）
    - 投稿活動（日別・週別）（Chart.js 棒グラフ）
    - 最近のツイート一覧表示
    
- **月次レポートページ** (`/monthly-report`)
  - **複数月の成長推移比較**（Chart.js 折れ線グラフ）:
    - YouTube: 登録者数・再生回数・月間動画数・平均配信時間・エンゲージメント率
    - X: フォロワー数・月間投稿数・インプレッション数・エンゲージメント率
  - 使い方: 学籍番号と評価月をカンマ区切りで入力（例: `2024-11,2024-12,2025-01`）
  
- **ナビゲーション**
  - トップページへ戻るボタン
  - ページ間のスムーズな遷移

✅ **自動実行スケジュール**

**1. プロレベル + YouTube + X の統合評価（月次）**
- **エンドポイント**: `/api/auto-evaluate`
- **頻度**: 毎月1日 午前10時（JST）
- **Cron設定**: `0 10 1 * *`
- **対象**: 全生徒の総合評価（プロレベル + YouTube + X）
- **バッチ処理**: 300名ずつに分割して評価（15分間隔）
- **ステータスフィルタリング**: 「アクティブ」のみ評価、「永久会員」は除外

**2. YouTube Analytics データ取得（週次）**
- **エンドポイント**: `/api/analytics/auto-fetch`
- **頻度**: 毎週水曜日 午前10時（JST）
- **Cron設定**: `0 10 * * 3`
- **対象**: OAuth認証済み生徒のアナリティクス履歴
- **取得期間**: 前週月曜日〜日曜日（1週間分）
- **保存先**: PostgreSQL（`analytics_history`テーブル）
- **⚠️ セットアップ必要**: [週次アナリティクス自動セットアップガイド](./WEEKLY_ANALYTICS_AUTO_SETUP.md)

✅ **評価結果キャッシング**
- YouTube/X評価結果をスプレッドシートにキャッシュ
- APIクォータ/レート制限対策
- 24時間以内のキャッシュを再利用
- バッチ処理での重複評価を回避

✅ **Google Apps Script連携**
- 月次自動採点スクリプト（`gas-script.js`）
- トークメモ自動移動システム（学籍番号フォルダへ自動振り分け）
- SNS情報自動更新（Notion連携）
- トークメモフォルダURL自動入力

## プロレベル評価の再採点

対象月のトークメモがなければ未評価、Gemini や Google API の失敗はエラーになります。どちらの場合も評価行は追加されません。既存の失敗コメント付きの評価は評価画面から除外されます。

Gemini の 429 が解消したら、プロレベル評価の一括実行欄で対象月を選び、「過去にメモ不足や分析エラーで保存された評価だけを再採点」を選択します。過去の失敗を示すコメントがあり、有効な評価がない生徒を再採点します。成功した評価は同じ月の結果シートに追記されます。

プロジェクトに適用されている Gemini の上限は [Google AI Studio](https://aistudio.google.com/rate-limit) で確認できます。429 の応答に制限の識別子が含まれる場合は、Render ログの `[GeminiAnalyzer] Quota exceeded` に出力します。定期実行では、バッチの失敗を GitHub Actions で確認できます。学籍番号不備は生徒マスターで修正が必要です。X の利用量確認が失敗した場合は、GitHub Actions の HTTP ステータスと Render の `[X Quota]` ログを確認してください。

## ⚠️ 現在の状況（2026-01-04）

### YouTube OAuth認証について

✅ **YouTube Analytics OAuth認証システム**
- **認証専用アプリ**: https://youtube-oauth-auth.onrender.com/
- **データ保存**: PostgreSQL（Render Postgres）
- **自動トークンリフレッシュ**: 有効期限5分前に自動更新
- **有効期限**: アクセストークン1時間、リフレッシュトークンは無期限（取り消しまで）

⚠️ **認証が必要な場合**
- 初回利用時
- リフレッシュトークンが無効化された場合
- Googleアカウントでアプリの権限を取り消した場合

🔄 **認証情報の管理**
- **保存場所**: PostgreSQL（`youtube_oauth_tokens`テーブル）
- **自動リフレッシュ**: 有効期限切れ5分前に自動更新
- **エラーハンドリング**: リフレッシュ失敗時は自動的に再認証を促す
- **データ永続化**: デプロイ後もデータベースに保存されているため再認証不要

### 評価対象生徒
- **総生徒数**: 1,377名
- **アクティブ生徒**: 669名（「永久会員」を除く）
- **評価対象**: 527名（YouTubeチャンネルID または Xアカウント設定済み）
- **必要バッチ数**: 2バッチ（300名/バッチ）
- **推定時間**: 30分

### YouTube評価
- ❌ **YouTube API クォータ超過** (403 quotaExceeded) または **APIキー期限切れ** (400 API key expired)
- 原因: 全生徒評価でクォータ（10,000ユニット/日）を消費、またはAPIキーが期限切れ
- 対策: 
  - ✅ キャッシュシステム実装済み（24時間以内は再利用）
  - ✅ バッチ処理で段階的に評価
  - ⚠️ 新しいYouTube APIキーの設定が必要
- リセット: 毎日午前0時（PT）にクォータがリセット

### X評価
- ✅ **正常動作中** (2026-01-04修正完了)
- 修正内容: `fetchRecentTweets` 関数のスコープエラー修正
  - 問題: `data` 変数がtryブロック外でアクセスされていた
  - 解決: `return` 文をtryブロック内に移動
- 対策: 
  - ✅ キャッシュシステム実装済み（24時間以内は再利用）
  - ✅ バッチ処理（300名/15分）で制限内に収める
  - ✅ 15分間隔で段階的に評価
- レート制限: 
  - User lookup: 300 requests / 15 minutes
  - User tweets: 900 requests / 15 minutes
  - 月間制限: 1,200,000（余裕あり）
- 詳細: [X評価修正サマリー](./docs/X_EVALUATION_FIX_SUMMARY.md)

### プロレベル評価
- ✅ 正常動作中
- Gemini AI分析は問題なし（新しいAPIキー設定済み）

### 次のステップ: GitHub Actionsワークフローの追加

⚠️ **重要**: GitHub Actionsワークフローは手動で追加する必要があります

月次自動評価を有効にするには、以下の手順でワークフローを追加してください：

1. **GitHubリポジトリにアクセス**
   - https://github.com/kyo10310415/vtuber-school-evaluation

2. **Actionsタブ** → **New workflow** → **set up a workflow yourself**

3. **ワークフローファイルを作成**
   - ファイル名: `.github/workflows/monthly-evaluation-batch.yml`
   - 内容: [`.github/WORKFLOW_MANUAL_SETUP.md`](./.github/WORKFLOW_MANUAL_SETUP.md) を参照

4. **動作確認**
   - **Run workflow** ボタンで手動テストを実行
   - 評価月を指定（例: `2025-12`）または空欄で前月を自動計算

**詳細な手順**: [`.github/WORKFLOW_MANUAL_SETUP.md`](./.github/WORKFLOW_MANUAL_SETUP.md)

### 未実装機能

⏳ **今後の拡張**
- 評価結果の自動スプレッドシート保存
- 評価完了時のSlack/メール通知
- API エラー時の自動リトライ機能

## 🏗️ システムアーキテクチャ

```
┌─────────────────────┐
│ Google Spreadsheet  │ 生徒マスター、欠席データ、支払いデータ
└──────────┬──────────┘
           │
┌──────────▼──────────┐
│ Google Drive/Docs   │ 学籍番号フォルダ内のトークメモ
└──────────┬──────────┘
           │
┌──────────▼──────────┐
│ Cloudflare Workers  │ Hono API
│ + Google Gemini AI  │ トークメモ分析
└──────────┬──────────┘
           │
┌──────────▼──────────┐
│ Result Spreadsheet  │ 評価結果書き込み
└─────────────────────┘
           ▲
           │
┌──────────┴──────────┐
│ Google Apps Script  │ 月次自動実行トリガー
└─────────────────────┘
```

## 📂 データ構造

### 生徒マスタースプレッドシート

| 学籍番号 | 氏名 | トークメモフォルダURL | 入学年月 | ステータス |
|---------|------|---------------------|----------|----------|
| 2024001 | 山田太郎 | https://drive.google.com/drive/folders/... | 2024-04 | 在籍中 |

### トークメモ（Googleドキュメント）

学籍番号フォルダ内に保存されたGeminiメモ形式：

```
先生: 今日のミッションは〇〇です
山田太郎: はい、承知しました
先生: では質問です。〇〇とは何ですか?
山田太郎: それは〇〇のことです
```

### 欠席データスプレッドシート

URL: `https://docs.google.com/spreadsheets/d/19dlNvTEp3SaFgXK7HWEamyhJDKpAODqoTnRhqOtNC4k/edit`

| 学籍番号 | 欠席回数 | 対象月 |
|---------|---------|--------|
| 2024001 | 0 | 2024-12 |

### 支払いデータ

支払い管理サービスの読み取り専用API `GET /integrations/chatgpt/v1/query` の `billing` を使います。評価月の前月分の統合支払い状況を学籍番号で照合します。参照値は取得時点で保存されている前月分の記録です。

### 結果スプレッドシート（自動生成）

| 評価月 | 学籍番号 | 氏名 | 欠席 | 遅刻 | ミッション | 支払い | アクティブリスニング | 理解度 | 総合評価 | 評価日時 |
|--------|---------|------|------|------|---------|--------|-----------------|--------|---------|---------|
| 2024-12 | 2024001 | 山田太郎 | S | S | A | S | B | A | A | 2024-12-11T... |

## 🚀 セットアップ手順

### 1. 必要な環境変数

`.dev.vars`ファイルを作成（`.dev.vars.example`を参考）：

```bash
# Google Service Account JSON（改行なしの1行）
GOOGLE_SERVICE_ACCOUNT='{"type":"service_account",...}'

# Gemini API Key
GEMINI_API_KEY=your-api-key

# スプレッドシートID
STUDENT_MASTER_SPREADSHEET_ID=your-id
ABSENCE_SPREADSHEET_ID=19dlNvTEp3SaFgXK7HWEamyhJDKpAODqoTnRhqOtNC4k
RESULT_SPREADSHEET_ID=your-result-id

# 支払い管理API
PAYMENT_MANAGEMENT_BASE_URL=https://payment-management-ogpb.onrender.com
PAYMENT_MANAGEMENT_READ_TOKEN=your-payment-read-token
```

### 2. Google Cloud Projectの設定

1. Google Cloud Consoleでプロジェクト作成
2. 以下のAPIを有効化：
   - Google Sheets API
   - Google Drive API
   - Google Docs API
3. サービスアカウントを作成してJSONキーをダウンロード
4. スプレッドシートに共有権限を付与（サービスアカウントのメールアドレスに編集権限）

### 3. Gemini APIキーの取得

1. [Google AI Studio](https://makersuite.google.com/app/apikey) にアクセス
2. APIキーを作成してコピー

### 4. ローカル開発

```bash
# 依存関係インストール
npm install

# ビルド
npm run build

# 開発サーバー起動
pm2 start ecosystem.config.cjs

# テスト
npm test
```

### 5. Cloudflare Pagesへデプロイ

```bash
# Cloudflare認証設定
setup_cloudflare_api_key

# プロジェクト作成
npx wrangler pages project create webapp --production-branch main

# 環境変数を設定
npx wrangler pages secret put GOOGLE_SERVICE_ACCOUNT --project-name webapp
npx wrangler pages secret put GEMINI_API_KEY --project-name webapp
npx wrangler pages secret put STUDENT_MASTER_SPREADSHEET_ID --project-name webapp
npx wrangler pages secret put ABSENCE_SPREADSHEET_ID --project-name webapp
npx wrangler pages secret put PAYMENT_MANAGEMENT_BASE_URL --project-name webapp
npx wrangler pages secret put PAYMENT_MANAGEMENT_READ_TOKEN --project-name webapp
npx wrangler pages secret put RESULT_SPREADSHEET_ID --project-name webapp

# デプロイ
npm run deploy:prod
```

### 6. Google Apps Scriptの設定

1. `gas-script.js`の内容をコピー
2. Google スプレッドシートで「拡張機能」→「Apps Script」
3. コードを貼り付けて`API_BASE_URL`を変更
4. トリガーを設定：
   - 実行する関数: `runMonthlyEvaluation`
   - イベントのソース: 時間主導型
   - 月タイマー、毎月1日、午前9時〜10時

## 📋 API仕様

### POST /api/evaluate

採点を実行します。

**リクエスト:**
```json
{
  "month": "2024-12",
  "studentIds": ["2024001", "2024002"]  // オプション
}
```

**レスポンス:**
```json
{
  "success": true,
  "message": "2件の評価が完了しました",
  "results": [
    {
      "evaluationMonth": "2024-12",
      "studentId": "2024001",
      "studentName": "山田太郎",
      "scores": {
        "absence": "S",
        "lateness": "S",
        "mission": "A",
        "payment": "S",
        "activeListening": "B",
        "comprehension": "A"
      },
      "overallGrade": "A",
      "comments": "【強み】皆勤、遅刻なし...",
      "evaluatedAt": "2024-12-11T..."
    }
  ],
  "errors": []
}
```

### GET /api/students

生徒一覧を取得します。

**レスポンス:**
```json
{
  "success": true,
  "students": [
    {
      "studentId": "2024001",
      "name": "山田太郎",
      "talkMemoFolderUrl": "https://...",
      "enrollmentDate": "2024-04",
      "status": "在籍中"
    }
  ]
}
```

### GET /api/health

ヘルスチェックを行います。

**レスポンス:**
```json
{
  "status": "ok",
  "timestamp": "2024-12-11T..."
}
```

## 🎯 評価基準

### 欠席
- 評価月とその前3か月の無断キャンセルを、レッスン報告から集計
- S: 0回
- A: 1回
- B: 2回
- C: 3回
- D: 4回以上

### 遅刻
- S: 遅刻の言及なし
- D: 遅刻の言及あり

### ミッション・アクティブリスニング
- S: 非常に優れている
- A: 良好
- B: 普通
- C: やや不十分
- D: 不十分

### 理解度
先生がレッスンの理解を確認するために実際に出した質問を対象に、回答の正確さ・具体性・説明の深さをS〜Dで評価します。質問数は固定しません。対象の質問が確認できない場合は理解度を未評価とし、ミッションとアクティブリスニングの平均を学習項目の点に使います。

### 支払い
- D: 評価月の前月分の統合支払い状況が「未払い（連絡なし）」「未払い（遅れ）」「未払い（期限切れ）」のいずれか
- S: それ以外（一部入金・未確認や一致する学籍番号がない場合を含む）

本番の環境変数 `PAYMENT_MANAGEMENT_READ_TOKEN` に、支払い管理サービス側で有効な `CHATGPT_READ_TOKEN` を設定します。既存のRenderサービスには環境変数を設定してから切り替えます。APIの認証エラー、取得失敗、切り詰め、不正な応答の場合は採点処理をエラーにします。

### 総合評価
S=5点、A=4点、B=3点、C=2点、D=1点に換算します。欠席・遅刻・支払いの平均点を15%、評価できた学習項目（ミッション・アクティブリスニング・理解度）の平均点を85%として合算し、四捨五入して総合ランクに戻します。欠席・遅刻・支払いがすべてSで、学習3項目がすべてBの場合、3.3点で総合Bになります。

## 📊 次のステップ

1. **スプレッドシートの準備**
   - 生徒マスターシート作成
   - 結果出力用シート作成
   - サービスアカウントに共有権限付与

2. **トークメモの整理**
   - 各生徒の学籍番号フォルダ作成
   - トークメモドキュメントの保存

3. **初回テスト実行**
   - ローカル環境でテスト
   - 少数の生徒でAPI動作確認

4. **本番デプロイ**
   - Cloudflare Pagesへデプロイ
   - 環境変数設定
   - Google Apps Scriptトリガー設定

5. **将来の機能追加**
   - Xセクション実装
   - YouTubeセクション実装
   - ダッシュボード強化

## 🛠️ 技術スタック

- **バックエンド**: Hono (Cloudflare Workers)
- **AI分析**: Google Gemini 1.5 Flash
- **データソース**: Google Sheets API, Google Drive API, Google Docs API
- **フロントエンド**: Tailwind CSS, Vanilla JavaScript, Chart.js
- **データベース**: PostgreSQL (Render Postgres)
- **デプロイ**: Render.com
- **自動実行**: Google Apps Script

## 🔧 セットアップ手順

### 1. データベースマイグレーション

初回デプロイ時、または新機能追加時にマイグレーションを実行：

```bash
cd /home/user/webapp
./scripts/run-migration.sh
```

これにより`analytics_history`テーブルが作成されます。

### 2. 週次自動データ取得の設定

**外部Cronサービスの設定（推奨）**

[cron-job.org](https://cron-job.org/) などで以下の2つのジョブを設定：

**1. YouTube Analytics 週次データ取得**
- **Title**: VTuber Analytics Weekly Fetch
- **URL**: `https://vtuber-school-evaluation.onrender.com/api/analytics/auto-fetch`
- **Method**: POST
- **スケジュール**: 毎週水曜日 午前10:00（日本時間）
- **Cron式**: `0 10 * * 3`

**2. プロレベル + YouTube + X の月次評価**
- **Title**: VTuber Monthly Evaluation
- **URL**: `https://vtuber-school-evaluation.onrender.com/api/auto-evaluate`
- **Method**: POST
- **スケジュール**: 毎月1日 午前10:00（日本時間）
- **Cron式**: `0 10 1 * *`

**Render.comのCron Jobs（将来的に移行可能）**

Render.comのダッシュボードでCron Jobを設定：

**YouTube Analytics 週次取得**:
```bash
curl -X POST https://vtuber-school-evaluation.onrender.com/api/analytics/auto-fetch
```

**月次評価**:
```bash
curl -X POST https://vtuber-school-evaluation.onrender.com/api/auto-evaluate
```

### 3. 履歴データの表示

各生徒のアナリティクス履歴は以下のURLで確認できます：

```
https://vtuber-school-evaluation.onrender.com/analytics-history/{学籍番号}
```

または `/analytics-data` ページから生徒名をクリックして「履歴を見る」ボタンをクリック。

### 4. 手動でデータ取得（テスト用）

```bash
curl -X POST https://vtuber-school-evaluation.onrender.com/api/analytics/auto-fetch
```

レスポンス例：
```json
{
  "success": true,
  "period": {
    "startDate": "2026-01-20",
    "endDate": "2026-01-26"
  },
  "summary": {
    "total": 5,
    "success": 4,
    "errors": 1
  },
  "results": [...]
}
```

## 📝 ライセンス

© 2024 VTuberスクール. All rights reserved.
# Trigger redeploy

## crewの閲覧専用アクセス

crewは生徒一覧、保存済み評価、月次レポート、アナリティクス履歴、利用回数を閲覧できます。画面・APIの両方に役割を適用します。評価実行ボタンとOAuth管理への導線は非表示にし、閲覧専用の案内を表示します。

サーバーはcrewの許可経路を明示的な一覧で制限します。全ての書込みメソッド、自動・個別評価、同期、診断、OAuth/token管理、未知の経路は拒否します。GETでも評価やtoken更新を行うAPIは許可しません。`/analytics-data`は表示時にtoken更新へ進むためcrewは閲覧不可ですが、保存済み履歴ページは閲覧できます。

`/api/evaluation/complete/:studentId`はcrewの場合に保存済みキャッシュだけを読み取ります。`cache=false`でも再評価しません。キャッシュがないときは未保存の案内を返し、評価APIや保存処理を呼びません。admin/leaderの既存の評価・保存動作は維持します。

個人別の担当生徒制限は今回追加していません。crewの閲覧は本システム内の生徒一覧・許可済み結果に対する権限です。共通ダッシュボードのシステムリンクがcrewに表示される設定かも配備前に所有者が確認してください。実DBのリンク設定や利用者roleは今回変更していません。

`npm run test:security`はcrewの閲覧成功、書込み/副作用GETの拒否、UI制御、実統合評価ハンドラーのcache miss・cache=false・正常cache hitとadmin/leaderの互換を含め20件成功。Google・AI・実DBを呼ばない検証です。配備には従来案と同じAPP_ORIGINとEVALUATION_JOB_TOKEN（Render/Actions）が必要です。

### API確認スクリプトの認証情報（SEC-019）
`test-apis.mjs`は`YOUTUBE_API_KEY`と`X_BEARER_TOKEN`の既存環境変数だけを参照します。未設定のAPIは外部通信せず失敗として終了し、ソース中の固定値へfallbackしません。実APIを呼ぶスクリプトなので、通常の回帰テストや本番配備確認として無条件に実行しないでください。
過去に公開されたGoogle APIキーは、現行版から削除しても履歴・コピーに残ります。所有者による失効・再発行と利用ログ確認が必要です。今回、キー有効性の試験・実API通信・履歴書換は実施していません。秘密値はGitやチャットへ記載しないでください。
API確認スクリプトは例外原文やAPIエラー応答オブジェクトも出力せず、固定の失敗表示だけを残します。

### 2026-10-25 第12バッチ依存更新

Hono/Node adapter、Viteと安定版で更新可能な推移依存を既存manifest範囲内でlock更新。認証・API・業務コード・DBスキーマ・環境設定は変更しません。Node22.23.4でinstall scripts無効のclean install、21テスト、差分チェック成功。HTTP adapterの保護付き静的配信・エンコードされたパス・JSON処理は架空fixtureで検証。

稼働用audit: Critical0/High6/Moderate1/Low0。全依存audit: Critical0/High6/Moderate1/Low0。警告件数と実際の攻撃成立は別に評価します。静的ファイルbuildとtsx経由worker import成功。Renderの起動はnpm run startを確認。Wrangler/Miniflare系High6は残存し、新しいalpha/betaを導入しないためツール移行を保留。実AI評価・Google通信・DB更新なし。

### 2026-10-25 Render成果物からの開発ツール除外

Cloudflare/Viteのツール4件をdevDependenciesへ移動し、ローカル/Cloudflare用の既存コマンドは維持します。テストが直接使用するesbuild0.27.2をdevDependencyとして明示しました。アプリのstartは従来どおりtsx server.jsです。

buildはNode標準APIで静的ファイルをコピーします。Render（RENDER=true）でだけ、コピー後にnpm prune --omit=dev --ignore-scriptsを実行し、Vite/Wrangler/Miniflare等を成果物から除去します。ローカルのnpm run buildでは開発ツールを削除しません。ローカル/Cloudflareの開発・試験はnpm ci --include=devで導入してください。Blueprintも既存本番と同じnpm run start、npm ci --omit=devでの構築へ揃えました。

21テスト、Renderビルドの実行、開発ツールが存在しない状態のworker importと未認証students401を隔離環境で確認。稼働用audit Critical/High0・Moderate1。全依存には開発ツールのHigh6が残り、版の脆弱性を修正したとは判定しません。実Google・AI・DB更新は試験していません。

## 開発ツールの互換更新（2026-10-25）

Wranglerを4.116.0へ固定しました。内部Miniflare4.20260730.0を使う安定版構成で、Miniflare5系のalpha/betaへは移行しません。Node本番構成と環境変数は変更しません。本番のRENDER=true buildで開発ツールを除外する方針は維持します。

21セキュリティテスト・Node build・Cloudflare worker buildが成功。試験コードのimport除去がCRLFにも対応するよう修正しました。隔離したNode構成では匿名API401と本番artifactからツール7種の除外を確認しました。全依存auditはHigh6→4/Moderate1、本番依存はHigh0/Moderate1。High4は開発用sharp/undiciと推移依存の警告で未解消です。

Cloudflare向けにViteで新規生成したworkerのローカル起動は認証設定を読み込めず失敗しました。生成物中のprocess.env参照が空オブジェクトへ置換されている点を確認していますが、Cloudflare構成の実稼働互換性は未確認です。この更新で解消したとは扱いません。Render Nodeでは既存のworkerを維持します。

## 推移依存qsの更新（2026-10-26）

Google API SDK経由のqsを6.14.0から6.16.1へ、既存の互換範囲内でlock更新しました。SDK本体、認証設定、API・DB・業務処理は変更しません。現在の本番依存auditはCritical/High/Medium/Lowすべて0件です。開発用のHigh4（Wrangler/Miniflare/sharp/undici）は未解消です。

npmが提案するWrangler4.152.0はMiniflare5のbetaに依存するため、この更新では導入しません。RenderのNode起動とRENDER=true時の開発ツール除去を維持します。Cloudflare向けの起動互換性に関する上記の制限も残ります。過去の日付のaudit件数は当時の結果です。

## 起動ログとローカル開発（2026-10-26）

Nodeサーバーは起動時にシートID・連携URLなどの環境設定一覧を表示しません。設定値は引き続きアプリへ渡します。DBマイグレーション失敗も例外本文を表示せず、固定メッセージと終了コード1を返し、接続を終了します。既存ログ・DBは変更しません。

`dev:sandbox`、`start:wrangler`、`preview`の待受先を127.0.0.1へ明示しました。同じPCから利用してください。別PCやコンテナ外からの直接アクセスはできなくなります。Renderの`npm start`と待受先は変更しません。開発依存のHigh4は未解消であり、実認証情報・未信頼入力を持ち込む用途を安全とは扱いません。

## PostgreSQLのTLS方針（2026-10-26）

DB接続設定は`src/lib/database-config.js`へ集約しました。Render上（`RENDER=true`）で短い`dpg-...`形式の内部ホストへ接続する場合だけ、自己署名証明書を許可してTLSを必須にします。それ以外の接続先はOS/Nodeの信頼ストアで証明書とホスト名を検証します。検証失敗から非検証・平文へ自動で切り替えません。Renderの内部TLSは自己署名でverify-full非対応という[公式仕様](https://render.com/docs/postgresql-creating-connecting)に合わせています。

URL内の`ssl*`/`uselibpqcompat`は共通方針を上書きしないよう除去します。`?host=`による別ホスト指定と`NODE_TLS_REJECT_UNAUTHORIZED=0`は拒否します。接続先・認証情報はURL本体に設定し、秘密値をログへ貼らないでください。外部DBが独自CAを使う場合はNodeの`NODE_EXTRA_CA_CERTS`等で信頼設定を用意する必要があります。既存URLのsslcert/sslkey/sslrootcertによるクライアント証明書・CAファイル設定は維持し、検証方針だけを共通設定で強制します。証明書ファイルを読めない場合は値を表示せず失敗します。

対象はOAuthトークン・分析履歴・欠席参照・アプリ内/手動マイグレーション・X評価進捗の6接続経路です。スキーマ・SQL・認証情報は変更しません。実DBへの接続試験・マイグレーションは今回実行していないため、本番の認証後DB業務確認は別途必要です。

## 手動診断と旧DB認証情報（2026-10-26）

check-tokens.js/test-production.jsの固定DB接続情報を削除しました。過去の値は再利用せず、Renderで接続する全サービスの設定を更新し、旧認証情報を失効させてください。コードからの削除ではGit履歴や既存の接続権限は無効になりません。2026-10-26時点で旧評価DB認証情報の失効は所有者申告「未完了」です。

`node check-tokens.js`は実行環境のDATABASE_URLを必須とし、登録件数と期限切れ件数だけを読み取って表示します。個人別のID・トークン・期限・応答データを列挙しません。`node test-production.js`はDB接続とテーブル存在を読取り確認します。DIAGNOSTIC_ORIGINを明示した場合だけ、そのoriginの/healthを確認し、個人情報やトークンAPIは呼びません。対象はHTTPS origin（ローカルのみHTTPも可）で、認証情報・パス・query・fragment付きURLを拒否します。

import時には実行せず、直接CLI実行のみ実行します。失敗は固定メッセージと終了コード1。両コマンドは共通TLS設定を使用します。この変更の検証は模擬DB/HTTPのみで、実DB・本番診断は実行していません。

### 評価キャッシュの診断ログ

評価キャッシュのログには取得・候補選択・hit/miss・保存・シート初期化の固定イベントだけを記録し、学籍番号・氏名・評価月・キャッシュ日時・個別指標・評価JSONのpreview・provider応答本文・例外メッセージは出力しません。Googleへのリクエスト本文/認証、保存列の順序とRAW方式、90日の有効期限、最新の完全データの選択やzeroデータ除外、null/true/falseの返却は変更していません。

この匿名化は「保存済みデータなし」の原因を修正したものではありません。従来どおり取得失敗・不正ヘッダー・JSON不正・対象データなし等がnullになる場合があります。実シート内容・実jobの稼働やデータの完全性は別途確認が必要です。回帰テストでは合成データとfetch stubだけを使い、実Google呼び出し・AI評価・job起動は行いません。

### 日次workflowの対象と計画

日次評価はアクティブな実生徒の学籍番号を安定hashで1〜9日に分け、各日の対象を学籍番号順に並べます。固定31バッチ上限は撤去し、その日の計画で返る必要バッチ数だけを先頭から処理します。人数や行順が変わっても既存IDの担当日は変わりません。手動day指定は最終確定後に後続stepへ渡し、月初1〜9日・通常前月という月の方針は維持します。

- `POST /api/auto-evaluate/plan` は `partitionDay=1..9`・`month=YYYY-MM`・`batchSize=1..100` で計画を返します。厳密な生徒マスター読取以外のGemini生成・AI・DB・シート書込みをしません。HTTP取得失敗や不正な値構造を正常0件にしません。正規の空rangeは0件計画として扱います。
- `POST /api/auto-evaluate/partition` は同じ条件と非負整数の `batchIndex`、専用 `X-Evaluation-Roster-Revision` headerが必須です。旧serverでは新しいscope/pathを受け付けないため、旧workerが計画を実評価と誤認して実行することはありません。既存jobの短期HMAC・path scope、admin/leaderのOrigin方針を適用し、crewや未認証は拒否します。
- 計画は行数・適格生徒数・空テンプレート数・不正ID行数・当日人数・必要バッチ数だけを返します。例外として64桁のopaque `rosterRevision` をprotocolに含めます。revisionはversion/月/day/batchSize/並び順込みのID集合のSHA256で、IDや評価本文は返しません。実行時に再照合し変化はAI/DB/write前に409で停止します。workflowはrevisionをechoせず、権限制限したrunner一時fileから専用headerへ渡します。URLやstep outputsには載せません。
- statusだけactiveでID/氏名/プラン/連携項目が全て空のテンプレートは `emptyTemplateCount` として正常除外します。ID欠損でも他データがある行や非文字列IDは `invalidActiveCount` として可視化し最終jobを未完了にします。重複IDは曖昧なため計画を拒否します。名簿を自動修正しません。
- 新partition経路では `studentId`・`onlyWithTalkMemo=true`・`skipEvaluated=true`・`planOnly`・`dayCount` 等の曖昧な組合せを拒否します。既存の手動対象や未評価先頭処理は従来の `/api/auto-evaluate` を使い、通常の取得・保存キー・cache優先・zeroデータ選択は維持します。旧endpointに `planOnly` queryを付けてread-onlyとみなしてはいけません。
- HTTP200の評価失敗・cache保存失敗は再AI試行せず次のバッチへ進み、HTTP失敗だけ既存の最大3回を維持します。409は直ちに共通バッチを止め自動再計画しません。Xは独立した月次resume jobで実行し、共通バッチの失敗には依存しません。両jobともtimeout120分は増やしません。

同じ日の処理途中に対象が変わった場合は、所有者が新計画を確認して先頭から再実行してください。既存cacheを優先し、force再評価は追加していません。既に処理済みのProLevel等が再度処理される可能性や、担当日終了後に新たにactiveとなった生徒の手動追補は、月全体の固定snapshotを持たない運用上の限界です。実行計画のcoverageと実際の完了を区別してください。

回帰テストは合成名簿/Google・AI・DB stubと実Bash断片だけを使用します。WindowsはGit for Windows標準Bash、LinuxはPATH上のbashが必要です。本修正だけではGitHubに10月runが作られなかった理由や実cacheが見つからなかった全原因を解消したとは判定しません。handler-level logsと新API/helper応答は最小化しますが、呼出先ライブラリの全ログをscrubした保証ではありません。別途承認されたログアクセス/保持方針の下で運用してください。

生徒マスター取得（fetchStudents）の運用ログは固定イベントと取得行数だけを記録します。先頭行・スプレッドシートID・シート名を出力せず、取得URL、認証、列のマッピング、空データ/例外の返却・伝播は変更しません。この境界以外のログや過去ログ全体を匿名化済みとする保証ではありません。

### 文書取得・AI解析の診断ログ

トークメモの取得・解析では、文書名・文書ID・タブ名・本文・発言者/発言内容・AI応答のpreview・例外本文を運用consoleへ出力せず、固定phase、行数・文字数・件数だけを記録します。文書取得URL・認証、月別選択、本文fallback、解析用prompt、AI応答の正規化、失敗時の既存返却は変更しません。診断時に本文やproviderの詳細原因をログだけから確認できなくなる点に注意してください。

回帰は合成文書とprovider stubで正常取得・fallback・AI正常/失敗を検証します。実Google/AI通信は行いません。過去ログの削除や、この経路以外の全ログの匿名化を保証する変更ではありません。

### X評価の対象月と進捗再開

X専用評価は要求された評価月で進捗を取得し、その月の次のbatchから再開します。評価月が現在月より古いという理由だけで、取得済み進捗を破棄しません。完了済み月は従来どおり評価を省略し、別の評価月はその月の進捗を新規作成します。`reset=true` は要求月の進捗を明示的に削除して最初のbatchを実行する既存契約のままです。

回帰は実handlerを合成DB・キャッシュで実行し、前月の連続batch、完了済み、明示reset、別月新規を検証します。実DB・Google・Xへの接続、実評価や実進捗更新は行いません。同時実行のDB競合、途中で変わるX対象順序、キャッシュ保存やproviderの成功保証はこの変更の対象外です。

### X月次進捗の継続と時間予算

X評価は同じdaily workflowの独立した `x-evaluation` jobで月初1〜9日に要求月の保存済み進捗から続けます。共通のProLevel/YouTube jobへ `needs` を付けず、同じmanual month/day設定に従います。workflowからの自動resetは行いません。完了済みなら最初の状態応答で終了し、明示reset API自体は従来のまま維持します。

- 1日最大2batch、間は30分です。helperの各HTTP request上限30分を含めても処理の最大待ち予算は30+30+30=90分、step上限95分です。checkout5分・日付1分・health4分・対象月1分を含むstep上限合計106分、job上限120分を維持します。healthは接続5秒/全体10秒の有限試行です。
- 1〜8日のエラーなし未完了は継続状態とし、次のwindowで同じ月の進捗を再開します。9日目の未完了は失敗です。途中の評価/保存エラー、HTTP失敗、不正応答・setup失敗は日付にかかわらず失敗として可視化します。HTTP不明状態に自動で別requestを重ねず、providerへの追加再評価retryは増やしません。
- schedule/manualは固定のworkflow concurrency groupを共用し、`cancel-in-progress: false` とします。実行中のworkflowを新しいmanual実行で取り消さず、同workflow内の月/day違いも同時実行させません。これは他workflowや直接API操作の排他、HTTP abort後のサーバー/外部処理停止を保証する仕組みではありません。手動操作前は保存済み進捗と実行状況を確認してください。

9日×2batchの枠は処理能力の上限計画であり、API quota・rate limit・データ不備・スケジューラやprovider障害があれば完了を保証しません。理論容量や合成進捗検証を実運用の全員完了と混同しないでください。テストは保存進捗の合成応答と実Bash断片のみで、実X/Google/AI・本番DB・実jobを起動しません。


### 月次評価の未評価・再開

定期実行の月と処理日は日本時間で決まります。対象月のメモがない場合はプロレベル未評価です。YouTubeにメールアドレスなどの不正な登録がある場合は、その生徒のYouTube評価を未評価としてGitHub Actionsに件数を警告します。YouTube APIや保存が失敗した場合は、ワークフローを失敗として扱います。学籍番号の欠けたアクティブ行は引き続き名簿の修正が必要です。

トークメモの文字起こしは、空行を挟んでも最初に見つかった発言から抽出します。日次のプロレベル評価では、Gemini が HTTP 500 または 503 を返したときだけ最大2回再試行します。再試行後も取得できない場合や、評価内容が不正な場合は、評価を保存せずジョブの失敗件数に含めます。

定期評価はバッチごとにキャッシュと前月の結果を一度ずつ取得し、Xの保存はバッチ単位でまとめて追記します。読み取り制限や認証の失敗をキャッシュなしと誤認して再取得しません。

Xではキャッシュ済みの完全な結果も完了件数に含めます。登録形式不正、存在しないアカウント、または提供元が閲覧不可と明示したXアカウントは、採点せずに件数を警告します。利用可能なPost数から新規取得を制限し、バッチを途中で再開する場合も既存のバッチ位置を維持します。レート制限による部分データや保存失敗があるバッチは次へ進めず、再開時に完全な結果はキャッシュから読み込みます。既存のX進捗で完了フラグと件数が矛盾する場合はHTTP 409を返します。対象月の保存結果と進捗を確認してから、必要に応じて明示的に対象月をリセットしてください。

X API がフォロワー0人と対象月の投稿0件を両方確認できる応答を返した場合は、その結果を再開時に再利用できます。確認情報のない過去の0件キャッシュや、レート制限で取得が途中になった結果は再取得の対象です。

### Xの消費Post数・提供元期間による予算判定

X定期評価の予算判定は、提供元の `GET https://api.x.com/2/usage/tweets` の `project_usage`（消費Post数）、`project_cap`、`cap_reset_day` を使います。許可上限は `min(14000, project_cap)`、許可残量は `max(0, 許可上限 - project_usage)` です。例：消費624／提供元上限3,000,000の場合、アプリ上限14,000・許可残量13,376 Posts。提供元上限は無料枠や残高の保証ではありません。

月初に使用量0を作らず、提供元counterが示す期間・リセット日を使います。`month`は互換表示だけでリセット条件ではありません。正確な期間開始／終了日時はレスポンスから推定せず、`resetDay`・`periodSource: provider_counter` を返します。使用量0は提供元が実際に0を返した場合だけ既知として扱います。成功生徒数をPost数へ加算しません。旧 `totalRequests` と `lastReset` は誤った意味に流用せず `null`、実数は `totalPosts` です。

HTTP・network・timeout・不正数値・欠落・部分エラーなどで取得を確認できない場合は `status: unknown`, `totalPosts: null`, `remainingQuota: 0` とし、評価を許可しません。rawエラー、Bearer Token、project/app IDは返却・ログ出力しません。旧 `X_API_Quota` シートは過去記録として保持し、判定には使わず、推計値の追記・0初期化・既存記録の書換えも行いません。既存の非破壊ヘッダー作成APIは管理用として維持します。

**配備だけでX定期評価を再開しません。** `X_SCHEDULED_EVALUATION_ENABLED` は未設定／`true`以外では停止し、専用評価APIは認証後503 `X scheduled evaluation paused` を返します。明示的に再開する場合だけ所有者の運用判断で `true` にしてください。読取り用 `/api/x/quota` は停止中でも使用量を取得しますが、`usage.executionEnabled`・`canEvaluate` はfalseです。既存のSSO・role・Origin・専用job認証は維持します。停止はX定期評価の専用経路が対象で、他の管理者用評価経路の再設計は含みません。

現在のXクライアントは未キャッシュ生徒1人につき最大1page／100 Postsです。バッチ全員が未キャッシュの場合の最大値 `対象人数 * 100` を残量と比較し、不足時は429で進捗作成・advance前に止めます。保存済みcacheも含む保守的見積もりなので、少ない残量ではcacheがあるbatchも止まる場合があります。動的にbatchSizeを縮めるとoffsetが変わり生徒を飛ばすため、縮小しません。`estimatedMaxUncachedStudents` は `floor(許可残量/100)` で、1 Post=1生徒とは扱いません。処理後は提供元counterを再取得してから進捗をadvanceします。再取得失敗前に済んだ外部処理やcache保存は巻き戻しません。

14,000はこの専用経路の事前予算判定です。共有projectの他writer・他endpoint・providerの計数遅延をまたぐ原子的なglobal hard capを保証せず、利用料金も見積もりません。完全な排他・予約台帳・外部spending limitの追加は今回の範囲外です。

X専用評価の進捗DBには、評価サービスの `DATABASE_URL` の接続先へ `migrations/003_x_evaluation_progress.sql` を管理作業として適用してください。通常の `npm run migrate` はOAuth用001だけで003は適用しません。003は進捗table/indexの追加だけです。HTTP移行APIを有効化せず、transaction・timeout・構造確認を伴う手順で実施してください。移行・旧Sheetヘッダー作成だけで実評価を起動しません。

提供元仕様: https://docs.x.com/x-api/usage/get-usage ・ https://docs.x.com/x-api/usage/introduction

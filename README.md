# Myエール（本番用）

## 中身

| ファイル | 役割 |
|---|---|
| `web/index.html` | ファンがLINEの中で開く画面（さがす・日記・ガチャ・紹介・マイ推し） |
| `web/kanri.html` | 管理画面。運営（BizLab）・事務所・候補生が同じ画面からログイン |
| `web/config.js` | 本番の設定（LIFF ID・APIのURL・紹介リンク） |
| `supabase/schema.sql` | データベースの作り（SQL Editor に貼って Run） |
| `supabase/functions/api/index.ts` | 裏側の処理（本人確認・推し・エール・ガチャ・チケット・管理） |

## だれが何をするか

- **運営（BizLab）**：ログインID `bizlab`。事務所・候補生の登録、写真、公開、ログインの発行、当たりの確率、配信
- **事務所**：運営が発行したIDでログイン。候補生のようす、裏方エール、ひとことのチェック、景品、チケット台帳
- **候補生**：運営か事務所が発行したIDでログイン。日記を書く、ひとことを出す（事務所がOKしたらガチャに入る）
- **ファン**：公式LINEのメニューからMyエールを開く。LINEで本人確認するので登録はいりません

## 本番にする手順

### 1. LINE
- Myエール用の LINE公式アカウントを作る
- LINE Developers で
  - Messaging API チャネル（公式アカウントとつなぐ）→ 配信に使う「チャネルアクセストークン（長期）」
  - LINEミニアプリ チャネル → エンドポイントURL に `https://（GitHubのユーザー名）.github.io/myyell/` 、スコープ `openid` `profile`
- LIFF ID とチャネルID を控える

### 2. Supabase
- 新しいプロジェクトを作る
- SQL Editor に `supabase/schema.sql` を貼って Run
- Edge Function「api」を作り `supabase/functions/api/index.ts` を貼ってデプロイ（Verify JWT はオフ）
- Edge Function の Secrets

| 名前 | 中身 |
|---|---|
| `LINE_LOGIN_CHANNEL_ID` | LINEミニアプリのチャネルID |
| `OPS_PASSWORD` | 運営ログイン（ID `bizlab`）のパスワード。8文字以上。**ご本人が入力** |
| `LINE_MESSAGING_TOKEN` | Messaging API のチャネルアクセストークン（配信を使うとき）。**ご本人が入力** |
| `ALLOWED_ORIGIN` | `https://（GitHubのユーザー名）.github.io` |

※ `DEV_FAKE_AUTH` は開発用です。本番では絶対に設定しないでください。

### 3. 画面を公開（GitHub Pages）
- リポジトリ `myyell` に `web/` の中身を入れて Pages を有効にする
- `config.js` に LIFF ID・APIのURL（`https://（プロジェクトID）.supabase.co/functions/v1/api`）・紹介リンク（`https://miniapp.line.me/（LIFF ID）`）を書く

### 4. 公式LINEのリッチメニュー
- 「Myエールをひらく」ボタンに `https://miniapp.line.me/（LIFF ID）` をつなぐ

## チケットとスプレッドシート
- ガチャで当たると、チケット番号（MY-0000-0000）を発行して台帳に記録します
- 事務所ごとに Google スプレッドシートを用意し、管理画面の「事務所 → 編集」にある手順で Apps Script を貼ると、当たりが出るたびにそのシートへ1行ずつ自動で書き込まれます（使用済みにすると「状態」も変わります）
- 管理画面のチケット台帳から CSV でも保存できます

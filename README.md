# quiz-buzzer

早押しアプリ（静的サイト）。GitHub の main に push すると Cloudflare に自動デプロイ（ビルド不要）。

| 版 | URL | ルーム（Firebase） | スライド |
|---|---|---|---|
| NYクイズ大会（USJ版・黄×青） | `/` | `rec2027` | `slides/` |
| クリスマスクイズ大会（アイドル版・パステルピンク） | `/idol/` | `xmas-idol` | `idol/slides/`（無ければスライド機能なしで動く） |

- `app.js` … 画面の部品と動き（両方の版で共通）
- `app.css` … 共通のスタイル。各版の `index.html` で色・デザインを上書き
- `sounds.js` … 効果音（OtoLogic CC BY 4.0）
- `index.html` / `idol/index.html` … 版ごとの設定（`window.APP` の brand / room / colors）とデザイン
- `slides/t/` … 運営画面用の縮小版スライド

参加者は名前入力なしで、チームを選ぶだけで参加。押した順はチーム名で表示。

運営用URLの合言葉（`&k=...`）はこのリポジトリに書かないこと。

## Spotify 連携（イントロクイズ）

- `spotify.js` … 運営画面で Spotify を操作（PKCE ログイン、Client Secret 不要、Premium 必須）
- `slides/spotify.json` … イントロ問題スライドのラベル（`♪1`〜）→ 曲。`start_ms` を足すと途中から再生
- 問題スライドに進むと自動再生、押されたら一時停止、✕の後は続きを再生、こたえスライドでサビから再生（未登録なら続き）、出題の効果音が鳴り終わってから再生（運営画面の「自動の設定」で切替）
- サビの位置：運営画面の「今の位置をサビに登録」で Firebase（rooms/<room>/spotify/chorus/s<番号>）に保存。`spotify.json` の `chorus_ms`（ミリ秒）にも書ける（登録が優先）
- Spotify Developer のアプリの Redirect URI は `https://quiz-buzzer.shiryu052712.workers.dev/` と `…/idol/`
- アイドル版は `idol/slides/spotify.json`（♪1〜♪27）

## 手書きクイズ（全チーム一斉回答）

- スライドのステージ名が「手書きクイズ」の問題（`slides.json` の `hw: true`）では早押しを受け付けず、参加者のスマホに手書き欄が出る（チームの誰が送ってもOK、最後に送った答えがチームの答え）
- 答えは Firebase の `rooms/<room>/hw/<round>/t<チーム>`（PNG の dataURL）。運営画面の「せーの！」で `hw/<round>/open` → プロジェクターに全チームの答えを一斉表示、参加者は書き換え不可
- 運営画面で正解のチームをタップして選び（複数可）「加点して こたえへ」で、加点とこたえスライドへの移動を1回で書き込む
- 「得点と記録を全部リセット」で手書きの答えも消える

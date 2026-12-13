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

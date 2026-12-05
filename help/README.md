# 緊急ヘルプ（日本語＋ベトナム語）

スマホのホーム画面から1タップで電話できる、緊急時用の小さなページです。

- 公開URL: `https://yhide917.github.io/hide/help/`
- 本人用の専用URL: 末尾に `#d=<URL-safe Base64のJSON>` を付けたもの（このリポジトリには載せません）

## しくみ

| 部分 | 役割 |
| --- | --- |
| `index.html` | 画面のすべて（CSS・JSを内包）。個人情報は一切含みません |
| `#d=...` | 氏名・予定日・病院・連絡先のJSON。<br>開いた瞬間に `localStorage`（キー `emergency_help_v1`）へ保存し、`history.replaceState` でURLから消します |
| `⚙️ 設定 / Cài đặt` | 端末の中だけで番号の追加・編集・削除。保存先は `localStorage` のみ |
| `sw.js` | 画面をキャッシュして、電波が弱いときでも開けるようにする（network-first） |
| `manifest.json` / `icon-*.png` | ホーム画面に追加したときのアイコンと名前 |

## 注意

- 個人情報（電話番号・氏名・病院・住所・予定日）は **HTML/JS/JSONに書かない**。追加・変更はすべて `#d=` のURLで渡します。
- URLを作り直すときは、JSONをUTF-8で `JSON.stringify` → Base64url（`+`→`-`, `/`→`_`, 末尾`=`削除）にします。
- 既存のクイズアプリ（ルートの `index.html` / `sw.js` / `quiz.json`）とは独立しています。

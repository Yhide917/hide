# 🧠 成形知識クイズ（PWA）

1日5問・自然に身につく・不良に強くなる。成形（射出成形）の知識クイズを、スマホのホーム画面からアプリのように使える PWA です。

- **公開URL: https://yhide917.github.io/hide/**
- 全109問／ふりがなON・OFF／用語タップでミニ解説／Stage1〜3（正解率90%で解放）／Lv＆称号
- **登録不要のスマホ通知（Web Push）**: 時間帯（1直・2直・3直・日中・カスタム）と間隔（30〜120分／1日5回おまかせ）を選んで「通知をON」を押すだけ。メールアドレスもアカウントも要りません。

## しくみ

| 部分 | 役割 |
| --- | --- |
| GitHub Pages (`index.html`, `sw.js`, `manifest.json`) | アプリ本体と Service Worker。`push` を受けて通知を表示 |
| Google Apps Script「成形知識クイズ Push API」 | 購読情報（endpoint・鍵・時間帯・間隔）の保存 |
| GitHub Actions `send-push.yml`（15分おき） | 時間が来た購読者へ `web-push` で通知を送信。404/410 の購読は自動削除 |

公開してよい設定は `push-config.json`（GASのURL・VAPID公開鍵・公開URL）に、秘密は GitHub Secrets に置いています。

## Secrets（2つ）

| 名前 | 中身 |
| --- | --- |
| `PUSH_API_TOKEN` | GAS 側の合言葉（購読一覧の取得・更新に必要） |
| `VAPID_PRIVATE_KEY` | Web Push の署名鍵（秘密）。リポジトリには入れていません |

## iPhone

iOS 16.4 以降、共有ボタン →「ホーム画面に追加」で開いた状態でだけ通知を受け取れます（アプリ内にも案内を表示）。

## 問題データ

`quiz.json`（109問）。アプリの表示と通知の文面の両方がこのファイルを使います。

## メモ

- 通知の送信判定は日本時間（Asia/Tokyo）で行います。cron は UTC 基準で15分おき。
- GitHub の仕様で、60日間リポジトリに更新がないとスケジュール実行が止まります。その時は Actions タブから Enable してください。

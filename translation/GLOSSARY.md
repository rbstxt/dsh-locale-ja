# 日本語 UI 翻訳用語集 / Glossary for the Japanese UI language pack

DSH (DeepSeek Harness) Web GUI の日本語化で用いる標準訳です。迷ったらこの表の訳語を使います。

| English | 日本語 | 備考 |
|---|---|---|
| Agent | エージェント | |
| Agent preset | エージェントプリセット | |
| Approval | 承認 | |
| Attachment | 添付ファイル | |
| Block | ブロック | trajectory のブロック |
| Call / Tool call | 呼び出し / ツール呼び出し | |
| Chat | チャット | |
| Compaction / Compact | 圧縮 / 圧縮する | コンテキスト圧縮 |
| Composer | 入力欄 | 入力エリア |
| Connection | 接続 | |
| Context | コンテキスト | |
| Conversation | 会話 | |
| Deliverables | 成果物 | |
| Directory | ディレクトリ | |
| Draft | 下書き | |
| Event | イベント | |
| Feedback | フィードバック | |
| File | ファイル | |
| Goal | ゴール | |
| Job | ジョブ | |
| Message | メッセージ | |
| Model | モデル | |
| Panel | パネル | |
| Permission | 権限 | |
| Plan mode | プランモード | |
| Plugin | プラグイン | |
| Preview | プレビュー | |
| Prompt | プロンプト | |
| Provider | プロバイダー | |
| Reference | 参照 | |
| Request | リクエスト | |
| Round | ラウンド | ゴールのラウンド |
| Schedule | スケジュール | |
| Session | セッション | |
| Settings | 設定 | |
| Sidebar | サイドバー | |
| Skill | スキル | |
| Slot | スロット | |
| Step | ステップ | |
| Subagent | サブエージェント | |
| Subtool | サブツール | |
| Summary | 要約 | |
| System Prompt | システムプロンプト | |
| Timeline | タイムライン | |
| Token | トークン | |
| Tool | ツール | |
| Trajectory | トラジェクトリ | 実行履歴ビューの名称。固有名として維持 |
| Turn | ターン | |
| Usage | 使用量 | |
| User | ユーザー | |
| Workspace | ワークスペース | |
| Workflow | ワークフロー | |

## 文体・表記ルール

- ボタン・ラベルは体言止め（「保存」「キャンセル」「再試行」）。「してください」は付けない。
- 説明文・エラーメッセージは「〜できません」「〜に失敗しました」など簡潔な常体〜丁寧体。
- 三人称の "you/your" は原則訳出しない（日本語 UI では冗長なため）。
- `{placeholder}` は一字も変えずそのまま保持する（`{count}`, `{name}`, `{value}` など）。
- 省略記号は英語と同じ `…`（U+2026）を使う。
- 全角括弧 `（）` は日本語文中で使う。ただしコード・識別子・パスは ASCII のまま。
- ラテン文字と日本語の間は半角スペース1つ（`Web 検索`、`DeepSeek の検索`）。日本語の助詞が
  続く場合も同じ（`{name} を削除`）。一方、数字と助数詞・単位は続ける（`{n}件`、`1回`、`2つ`）。
- 時に関する単位は日本語に開く：`{seconds}秒`, `{minutes}分{seconds}秒`, `{hours}時間`,
  `{days}日`, `~{months}mo` → `約{months}か月`, `{years}年`, `{value} ms` → `{value} ミリ秒`。
- トークンの単位は原綴りのまま：`{value} tok`, `{value} tok/s`, `{value}K`, `{value}M`
  （中国語版 `zh` 辞書と同じ扱い）。
- 大文字ラベル（例 `SYSTEM`, `USER`）は日本語の語（「システム」「ユーザー」）にする。全角大文字化はしない。
- 技術用語（API, JSON, CLI, ID, URL, Markdown, PDF, HTML, Diff, Schema, TTFT など）は原綴りのまま。
- `aria` / `title` / `placeholder` 系のキーは、スクリーンリーダーやツールチップで自然に読める日本語にする。
- 英語にない句点は足さない。英語に `.` があれば `。` を付ける。
- 同じ英語表現は同じ日本語に訳す（訳語の揺れを避ける）。

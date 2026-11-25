# certadomain MCPサーバー

[English](README.md)

[certadomain.com](https://certadomain.com/) のドメインセキュリティ診断を、AIアシスタントから使えるようにするMCPサーバーです。メール認証（SPF / DKIM / DMARC）、DNSの健全性、フィッシングリスク、サブドメイン、サブドメイン乗っ取りの危険、類似ドメイン、TLS証明書を確認できます。

- **無料・登録不要。** certadomain.com の公開APIを使います。APIキーは要りません。
- **ローカル（stdio）専用。** 手元のPCで動くので、無料枠（IP単位の制限）を他の人と分け合うことはありません。
- **共有レポート。** `share: true` を指定すると、結果を certadomain.com のレポートページ（30日間有効）として保存し、そのリンクを返します。

## インストール

Node.js 20 以上が必要です。

### Claude Code

```bash
claude mcp add certadomain -- npx -y @certadomain/mcp
```

### Claude Desktop

`claude_desktop_config.json`（設定 → 開発者 → 構成を編集）に追加します。

```json
{
  "mcpServers": {
    "certadomain": {
      "command": "npx",
      "args": ["-y", "@certadomain/mcp"]
    }
  }
}
```

### Cursor

`~/.cursor/mcp.json`（全プロジェクト）または `.cursor/mcp.json`（プロジェクト単位）に追加します。

```json
{
  "mcpServers": {
    "certadomain": {
      "command": "npx",
      "args": ["-y", "@certadomain/mcp"]
    }
  }
}
```

## ツール

| ツール | わかること | ポイント |
| --- | --- | --- |
| `check_domain_overview` | 総合スコア（0〜100）とグレード（A〜E）、優先して直すべき点。**最初に使うツール** | 1 |
| `check_dns_health` | ネームサーバーの冗長性、SOA/委任、DNSSEC、CAA、MX | 1 |
| `check_email_auth` | SPF、DKIM（よく使われるセレクタ）、DMARC、MX | 1 |
| `assess_phishing_risk` | ドメイン名のパターン、DNS、登録日からフィッシングリスクを推定 | 1 |
| `find_subdomains` | CTログから見つかったサブドメイン（先頭50件を表示し、総数も示す） | 1 |
| `check_tls_certificate` | 証明書の期限・チェーン・鍵、TLSバージョン、HSTS、MTA-STS | 2 |
| `check_subdomain_takeover` | 最大100件のサブドメインからダングリングCNAMEを検出 | 5 |
| `find_lookalike_domains` | 登録済みのタイポスクワッティング・ホモグラフドメイン（上位20件を表示し、総数も示す） | 5 |
| `get_report` | 保存済みレポートをIDまたは共有URLから取得 | 1 |

`check_tls_certificate` 以外の診断ツールには `share` 引数があります（既定は `false`）。レポートの作成には1ポイントを追加で使います。一覧を返すツールは `limit` で表示件数を変えられます。APIの応答全体は常に `structuredContent` で返します。

### 無料枠

公開APIの制限は **IPアドレスごとに5分間で60ポイント**（固定ウィンドウ）です。これとは別に、CDNでIPごとに5分間100リクエストの制限があります。レポートの作成はIPごとに5分間で20件までです。同じネットワークから certadomain.com をブラウザで使った分も、同じ枠から引かれます。上限に達すると待ち時間を伝えます。自動での再試行はしません。

## 設定

| 変数 | 内容 |
| --- | --- |
| `CERTADOMAIN_API_KEY` | 有料プランのAPIキー。**有料プランは準備中です**（[料金](https://certadomain.com/pricing.html)）。無料枠では不要です |
| `CERTADOMAIN_LANG` | 共有リンクの言語。`en`（既定）または `ja` |
| `CERTADOMAIN_BASE_URL` | APIのベースURL（既定 `https://certadomain.com/api/v1`）。検証用。`https://` のみ |

Claude Code でキーを設定する例:

```bash
claude mcp add certadomain -e CERTADOMAIN_API_KEY=your-key -e CERTADOMAIN_LANG=ja -- npx -y @certadomain/mcp
```

## 利用上の注意

自分が管理するドメイン、または調査の許可を得たドメインにのみ使ってください。[利用規約](https://certadomain.com/terms.html)をご確認ください。

## 免責事項

本サービスはベストエフォートで提供しており、保証はありません。結果は DNS、レジストリ（RDAP）、Certificate Transparency などの外部データ源に基づくため、欠けていたり古かったりすることがあります（多くの結果は約1時間キャッシュされます）。スコアは対応の優先順位を決めるための目安で、安全性を保証するものではありません。

## 開発

```bash
npm install
npm run build
npm test                         # ユニットテスト（fetchはモック）
CERTADOMAIN_LIVE=1 npm test      # 実APIも呼ぶ（約17ポイント）
npx @modelcontextprotocol/inspector node dist/index.js
```

API仕様: [OpenAPI](https://certadomain.com/api/v1/openapi.json) · [certadomain-api](https://github.com/certadomain/certadomain-api)

## ライセンス

MIT

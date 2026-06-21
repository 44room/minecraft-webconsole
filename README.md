# Minecraft Web Console（マイクラ管理用Webコンソール）

ブラウザ（スマホ・PC）から、自宅の **マインクラフト(Paper)サーバー** を管理するためのWebページです。

できること：

- 🧑‍🤝‍🧑 **参加中プレイヤー一覧**を見る
- 📜 **サーバーログをリアルタイム表示**（テレビの実況のように流れます）
- ⌨️ **コマンドを実行**（例：`say こんにちは`、`time set day`）
- 🔐 **IDとパスワードでログイン**（インターネット公開しても安全なように）

---

## はじめに：これは何でできている？

- **Node.js**（JavaScriptを動かす道具）で作られた、小さなWebサーバーです。
- マイクラへの命令は **RCON** という公式の窓口を通します。
- ログは **journalctl**（Linuxがためているログ）から読み取ります。
- インターネット公開は、すでに動いている **Cloudflare トンネル** を使います。

専門用語が分からなくても大丈夫です。下の手順どおりに進めれば動きます。
困ったら、各ファイルの中の「日本語コメント」も読んでみてください。

---

## フォルダの中身（どのファイルが何をするか）

```
minecraft-webconsole/
├─ README.md            … この説明書
├─ package.json         … 使う部品（ライブラリ）の一覧
├─ .gitignore           … Gitに保存しないファイルの指定
├─ .env                 … パスワード等の秘密の設定（自分で作る。Git非保存）
├─ .env.example         … .env の見本（これを見ながら .env を作る）
├─ webconsole.service   … この管理画面を自動起動させる設定（systemd用）
├─ scripts/
│   └─ hash-password.js … パスワードを安全な形に変換する小道具
├─ src/                  … プログラム本体（役割ごとに分割）
│   ├─ server.js        … 全体の入口。Webサーバーを起動する中心
│   ├─ config.js        … .env の設定を読み込む
│   ├─ auth.js          … ログイン処理（ID/パスワード確認・CSRF対策）
│   ├─ rcon.js          … マイクラへコマンドを送る窓口(RCON)
│   ├─ logstream.js     … マイクラのログをリアルタイムに取り出す
│   ├─ players.js       … 今いるプレイヤーを調べて一覧にする
│   ├─ ws.js            … ブラウザへ実況中継する(WebSocket)
│   ├─ audit.js         … コマンド実行の記録（監査ログ）
│   └─ routes.js        … URLごとの交通整理
└─ public/              … ブラウザに表示する画面
    ├─ login.html       … ログイン画面
    ├─ console.html     … メイン管理画面
    └─ assets/
        ├─ app.js       … 画面の動き
        └─ styles.css   … 画面の見た目
```

---

## セットアップ手順

> `sudo` が付くコマンドは管理者権限です。パスワードを聞かれたら、あなたのログインパスワードを入れてください。

### ステップ1：マイクラの命令窓口（RCON）を開ける

いまはコマンドを送る窓口が閉じています。開けないと「コマンド実行」が使えません。

1. マイクラの設定ファイル `/opt/minecraft/server/server/server.properties` を開いて、次のように直します
   （`sudo -u minecraft nano /opt/minecraft/server/server/server.properties` など。正確な場所は環境で確認）：

   ```properties
   enable-rcon=true
   rcon.port=25575
   rcon.password=（ここに推測されにくい長い合言葉）
   ```

   合言葉の作成例： `openssl rand -base64 24`

2. 設定を反映するため、マイクラを1回だけ再起動します（接続中の人は数十秒切断されます）：

   ```bash
   sudo systemctl restart minecraft.service
   ```

3. 窓口がちゃんと開いたか確認：

   ```bash
   ss -tlnp | grep 25575
   ```

4. この窓口を外部から触れないようにブロック（安全対策）：

   ```bash
   sudo ufw deny 25575
   ```

### ステップ2：管理画面プログラムを用意する

1. このフォルダで、必要な部品をインストール：

   ```bash
   npm install
   ```

2. `.env`（秘密の設定）を作る：

   ```bash
   cp .env.example .env
   ```

   そして `.env` を開き、`SESSION_SECRET`・`RCON_PASSWORD` を埋めます。
   `RCON_PASSWORD` はステップ1で決めた合言葉と**まったく同じ**にしてください。

3. ログイン用パスワードを安全な形に変換：

   ```bash
   npm run hash-password
   ```

   表示された `$2a$...` の文字列を、`.env` の `ADMIN_PASSWORD_HASH=` に貼り付けます。

4. 試しに起動：

   ```bash
   npm start
   ```

   別のターミナルで次を実行し、`200 OK` 付近が返れば成功です：

   ```bash
   curl -I http://127.0.0.1:3000/login
   ```

   ※ローカルPCのブラウザ（`http://127.0.0.1:3000`）でログインまで試したい場合は、
   `.env` の `COOKIE_SECURE=false` にしてから `npm start` し直してください
   （`http` ではセキュアCookieが使えないため）。Cloudflare公開時は `true` に戻します。

### ステップ3：自動で起動し続けるようにする（systemd）

PCを再起動しても勝手に立ち上がるようにします。

1. `webconsole.service` を編集し、`User=` と `WorkingDirectory=` を自分の環境に合わせます
   （このフォルダの絶対パスにします）。
2. 設定を登録して起動：

   ```bash
   sudo cp webconsole.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now webconsole
   ```

3. 動作確認（エラーが出ていないか）：

   ```bash
   journalctl -u webconsole -f
   ```

### ステップ4：インターネットに公開する

すでに動いている Cloudflare トンネルに「公開アドレス」を1つ足すだけです。

1. ブラウザで **Cloudflare Zero Trust** ダッシュボードを開く → Networks → Tunnels
2. 使っているトンネルの **Edit** → **Public Hostname** → **Add a public hostname**
   - Subdomain：好きな名前（例 `mc-console`）
   - Domain：自分のドメイン
   - Type：`HTTP`、URL：`localhost:3000`
   - 保存
3. （推奨）二重ロック：Zero Trust → Access → Applications で、上のアドレスを保護対象にし、
   入れる人（メールアドレス等）を指定します。

これで `https://mc-console.あなたのドメイン` から使えるようになります。

---

## 困ったときは

- **ログインしてもまたログイン画面に戻る** → Cookieの問題です。ローカルhttpなら `.env` の `COOKIE_SECURE=false`、
  Cloudflare(https)経由なら `COOKIE_SECURE=true` かつ `TRUST_PROXY=1` を確認してください。
- **コマンドを送るとエラーになる** → RCONが開いているか（ステップ1）、`.env` の `RCON_PASSWORD` が
  server.properties と一致しているかを確認してください。
- **ログが出てこない** → 管理画面を動かすユーザーがログを読める権限（admグループ）にいるか確認してください。
  確認コマンド： `journalctl -u minecraft.service -n 5`

---

## 安全性について

- 管理画面は `127.0.0.1`（自分自身）だけで待ち受け、外部から直接はつながりません。到達経路はCloudflareだけです。
- パスワードは bcrypt で変換して保存し、元のパスワードはどこにも保存しません。
- ログインの連続失敗には回数制限があり、総当たり攻撃を防ぎます。
- コマンド送信には「なりすまし送信(CSRF)」対策が入っています。
- 実行されたコマンドはすべて `logs/audit.log` に記録されます。

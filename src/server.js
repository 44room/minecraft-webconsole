// ============================================================
//  server.js
//  役割：すべての部品を組み立てて、Webサーバーを起動する「入口」。
//        ここを `node src/server.js`（または `npm start`）で実行する。
// ============================================================

const http = require('http');
const path = require('path');
const express = require('express');

const config = require('./config');
const auth = require('./auth');
const routes = require('./routes');
const logstream = require('./logstream');
const players = require('./players');
const { setupWebSocket } = require('./ws');

// 最初に、必須の設定（パスワード等）がそろっているか確認する。
config.validate();

const app = express();

// Cloudflareなど「間に入る転送装置」を信頼する。
// これがないと、公開時に本当のアクセス元IPや https 判定が正しく取れない。
if (config.trustProxy) app.set('trust proxy', 1);

// すべての応答に「安全のためのヘッダー」を付ける（多層防御）。
app.use((req, res, next) => {
  res.setHeader('X-Frame-Options', 'DENY'); // 他サイトに埋め込ませない（クリックジャッキング対策）
  res.setHeader('X-Content-Type-Options', 'nosniff'); // 中身の種類を勝手に推測させない
  res.setHeader('Referrer-Policy', 'no-referrer'); // 外部に参照元URLを送らない
  // このサイト自身の資源だけを読み込ませる（万一の不正スクリプト混入を防ぐ）。
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; frame-ancestors 'none'; base-uri 'self'"
  );
  next();
});

// 送られてきたフォーム/JSONを受け取れるようにする。
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// ログイン状態を覚えるセッションを有効にする。
app.use(auth.sessionParser);

// 画面の見た目(CSS)・動き(JS)は秘密情報を含まないので、ログインなしで配信。
// ※ HTML本体はログイン確認つきで routes.js から返すので、ここでは配信しない。
app.use('/assets', express.static(path.join(__dirname, '..', 'public', 'assets')));

// その他のURLは routes.js に任せる。
app.use('/', routes);

// HTTPサーバーを作り、その上に WebSocket（実況中継）を乗せる。
const server = http.createServer(app);
setupWebSocket(server, auth.sessionParser);

// ログの読み取りと、プレイヤー監視を開始する。
logstream.start();
players.start();

// 待ち受け開始。BIND_ADDR=127.0.0.1 なので外部から直接はつながらない。
server.listen(config.port, config.bindAddr, () => {
  console.log(`Minecraft Web Console を起動しました → http://${config.bindAddr}:${config.port}`);
  console.log('（外部からは Cloudflare トンネル経由でのみアクセスできます）');
});

// ============================================================
//  ws.js
//  役割：ブラウザへログとプレイヤー一覧を「実況中継」する担当。
//        WebSocket という「つなぎっぱなしの通信」を使う。
//        ・つなぐ前にログイン済みかを確認する（未ログインは拒否）
//        ・ログが流れたら、つながっている全員に送る
//        ・プレイヤー一覧が変わったら、全員に送る
// ============================================================

const { WebSocketServer } = require('ws');
const logstream = require('./logstream');
const players = require('./players');

function setupWebSocket(server, sessionParser) {
  // 自動でアップグレードせず、自分でログイン確認してから受け入れる。
  const wss = new WebSocketServer({ noServer: true });

  // ブラウザが「WebSocketでつなぎたい」と言ってきたときの処理。
  server.on('upgrade', (req, socket, head) => {
    // /ws へのリクエストだけを扱う（それ以外は接続を放置せず切断する）。
    if (!req.url || !req.url.startsWith('/ws')) {
      socket.destroy();
      return;
    }

    // セッションを読み込んで、ログイン済みかを確認する。
    sessionParser(req, {}, () => {
      if (!req.session || !req.session.user) {
        // 未ログインなら丁寧に断って切断する。
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      // ログイン済みなら接続を受け入れる。
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    });
  });

  // 新しくつながった人には、まず直近ログと今の一覧を送る。
  wss.on('connection', (ws) => {
    safeSend(ws, { type: 'log-backlog', lines: logstream.getRecent() });
    safeSend(ws, { type: 'players', ...players.getState() });
  });

  // ログが流れてきたら全員へ送る。
  logstream.on('line', (line) => broadcast(wss, { type: 'log', line }));
  // プレイヤー一覧が変わったら全員へ送る。
  players.on('update', (state) => broadcast(wss, { type: 'players', ...state }));

  return wss;
}

// つながっている全員に同じメッセージを送る。
function broadcast(wss, obj) {
  const msg = JSON.stringify(obj);
  for (const client of wss.clients) {
    if (client.readyState === 1) client.send(msg); // 1 = 接続中(OPEN)
  }
}

// 1人に安全に送る（途中で切れていてもエラーで落ちないように）。
function safeSend(ws, obj) {
  if (ws.readyState === 1) {
    try {
      ws.send(JSON.stringify(obj));
    } catch {
      /* 送信できなくても無視 */
    }
  }
}

module.exports = { setupWebSocket };

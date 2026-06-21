// ============================================================
//  rcon.js
//  役割：マイクラへコマンドを送る窓口(RCON)とのやり取り担当。
//        ・任意のコマンドを送って返事を受け取る
//        ・list コマンドで参加中プレイヤーを調べる
// ============================================================

const { Rcon } = require('rcon-client');
const config = require('./config');

// いま使っている接続を覚えておく（毎回つなぎ直さず使い回すため）。
let connection = null;
// 接続作業中の状態（同時にいくつも接続しないようにするため）。
let connecting = null;

// 接続を用意する（すでにあればそれを返す）。
async function getConnection() {
  if (connection) return connection;
  if (connecting) return connecting; // 接続作業中なら、それを待つ

  connecting = Rcon.connect({
    host: config.rcon.host,
    port: config.rcon.port,
    password: config.rcon.password,
  })
    .then((conn) => {
      connection = conn;
      connecting = null;
      // 接続が切れたら、覚えていた接続を捨てる（次回つなぎ直す）。
      conn.on('end', () => { connection = null; });
      conn.on('error', () => { connection = null; });
      return conn;
    })
    .catch((err) => {
      connecting = null;
      throw err;
    });

  return connecting;
}

// コマンドを1つ送り、サーバーからの返事（文字列）を受け取る。
async function sendCommand(command) {
  const conn = await getConnection();
  try {
    return await conn.send(command);
  } catch (err) {
    // 送信に失敗したら接続を捨てて、次回つなぎ直せるようにする。
    connection = null;
    throw err;
  }
}

// "list" コマンドの返事を解析して、参加中プレイヤーの情報にする。
function parseList(text) {
  // マイクラの色指定(§a など)が混ざることがあるので取り除く。
  const clean = text.replace(/§./g, '');
  // 例: "There are 2 of a max of 20 players online: Alice, Bob"
  const m = clean.match(/There are (\d+) of a max of (\d+) players online:?\s*(.*)/i);
  if (!m) {
    return { online: 0, max: 0, players: [] };
  }
  const online = parseInt(m[1], 10);
  const max = parseInt(m[2], 10);
  const namePart = (m[3] || '').trim();
  const players = namePart
    ? namePart.split(',').map((s) => s.trim()).filter(Boolean)
    : [];
  return { online, max, players };
}

// 参加中プレイヤーを取得する。
async function getPlayerList() {
  const res = await sendCommand('list');
  return parseList(res);
}

module.exports = { sendCommand, getPlayerList, parseList };

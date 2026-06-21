// ============================================================
//  players.js
//  役割：いま参加しているプレイヤーの一覧を管理する。
//        2つの方法を組み合わせて、正確さと速さを両立する：
//          (1) 数秒ごとに list コマンドで正確な一覧を取り直す（正確）
//          (2) ログの「joined / left the game」を見て即座に反映（速い）
//        一覧が変わるたびに 'update' の合図を出す（ws.js が受け取る）。
// ============================================================

const EventEmitter = require('events');
const config = require('./config');
const rcon = require('./rcon');
const logstream = require('./logstream');

class Players extends EventEmitter {
  constructor() {
    super();
    this.players = new Set(); // 名前の集合（重複しない）
    this.online = 0;          // 現在の人数
    this.max = 0;             // 最大人数
    this.lastError = null;    // 直近の取得エラー（あれば）
  }

  start() {
    // (1) すぐ1回取得し、その後は一定間隔で取り直す。
    this._poll();
    this.timer = setInterval(() => this._poll(), config.playerPollSec * 1000);

    // (2) ログの参加/退出メッセージを監視する。
    logstream.on('line', (line) => this._onLogLine(line));
  }

  // list コマンドで正確な一覧を取得する。
  async _poll() {
    try {
      const { online, max, players } = await rcon.getPlayerList();
      this.online = online;
      this.max = max;
      this.players = new Set(players);
      this.lastError = null;
      this._emit();
    } catch (err) {
      // 取得に失敗しても一覧はそのまま保ち、エラーだけ覚えておく。
      this.lastError = err.message;
    }
  }

  // ログ1行を見て、参加/退出なら一覧をすぐ更新する。
  _onLogLine(line) {
    // 「]: 名前 joined the game」で行末まで、の形だけを拾う。
    // 先頭が < や [ の行（チャットやシステム表示）は除外する。
    // → プレイヤーがチャットで「○○ joined the game」と打って一覧を偽装するのを防ぐ。
    //   （万一すり抜けても、数秒ごとの list 取得で正しい一覧に戻る）
    const joined = line.match(/]: ([^\s<\[][^\n]*?) joined the game\r?$/);
    if (joined) {
      this.players.add(joined[1]);
      this.online = this.players.size;
      this._emit();
      return;
    }
    const left = line.match(/]: ([^\s<\[][^\n]*?) left the game\r?$/);
    if (left) {
      this.players.delete(left[1]);
      this.online = this.players.size;
      this._emit();
    }
  }

  // いまの状態をまとめて返す。
  getState() {
    return {
      online: this.online,
      max: this.max,
      players: [...this.players],
      error: this.lastError,
    };
  }

  _emit() {
    this.emit('update', this.getState());
  }
}

// このファイルでも1つだけ作って共有する。
module.exports = new Players();

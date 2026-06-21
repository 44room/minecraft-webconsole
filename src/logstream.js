// ============================================================
//  logstream.js
//  役割：マイクラのログをリアルタイムに取り出す担当。
//        Linux の journalctl コマンドを「追尾モード(-f)」で動かし、
//        新しいログが出るたびに 'line' という合図（イベント）を出す。
//        ・ws.js   … この合図を受けてブラウザへログを送る
//        ・players.js … 参加/退出メッセージを見てプレイヤー一覧を更新
// ============================================================

const { spawn } = require('child_process');
const EventEmitter = require('events');
const config = require('./config');

class LogStream extends EventEmitter {
  constructor() {
    super();
    // 直近のログを少し覚えておく（後から接続した人にもすぐ見せるため）。
    this.recent = [];
    this.maxRecent = config.logBacklogLines;
    // まだ改行が来ていない途中の文字を一時的にためる場所。
    this.buffer = '';
    this.child = null;
  }

  // ログの読み取りを開始する。
  start() {
    // journalctl の意味：
    //   -u <サービス名>  … マイクラのサービスのログだけ
    //   -f               … 新しいログを追い続ける（tail -f と同じ）
    //   -o cat           … 余計な日付などを付けず、ログ本文だけ
    //   --no-pager       … 一画面ずつ止めない
    //   -n <行数>        … 最初に直近の行も出す
    const args = [
      '-u', config.mcUnit,
      '-f',
      '-o', 'cat',
      '--no-pager',
      '-n', String(config.logBacklogLines),
    ];

    this.child = spawn('journalctl', args);

    // ログ本文が届いたときの処理。
    this.child.stdout.on('data', (chunk) => this._onData(chunk));
    // 何か問題（権限不足など）が起きたら表示する。
    this.child.stderr.on('data', (d) => {
      console.error('journalctl エラー出力:', d.toString().trim());
    });
    // journalctl が止まってしまったら、5秒後に再挑戦する。
    this.child.on('exit', (code) => {
      console.error(`journalctl が終了しました (code=${code})。5秒後に再起動します。`);
      this.child = null;
      setTimeout(() => this.start(), 5000);
    });
    this.child.on('error', (err) => {
      console.error('journalctl を起動できませんでした:', err.message);
    });
  }

  // 届いたデータを「1行ずつ」に切り分ける。
  _onData(chunk) {
    this.buffer += chunk.toString('utf8');
    const lines = this.buffer.split('\n');
    // 最後の要素は「まだ改行が来ていない途中の行」なので次回に持ち越す。
    this.buffer = lines.pop();
    for (const line of lines) {
      this._emitLine(line);
    }
  }

  // 1行を記録し、'line' の合図を出す。
  _emitLine(line) {
    this.recent.push(line);
    if (this.recent.length > this.maxRecent) this.recent.shift();
    this.emit('line', line);
  }

  // 直近のログ（覚えている分）を返す。
  getRecent() {
    return this.recent.slice();
  }
}

// このファイルでは1つだけ作って共有する（みんなが同じログを見るため）。
module.exports = new LogStream();

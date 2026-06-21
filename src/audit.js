// ============================================================
//  audit.js
//  役割：「誰が・いつ・どんなコマンドを実行したか」を
//        ファイル(logs/audit.log)に1行ずつ記録する（監査ログ）。
//        後から「何をしたか」をたどれるようにするための安全機能。
// ============================================================

const fs = require('fs');
const path = require('path');
const config = require('./config');

// 記録先フォルダ（logs/ など）が無ければ作る。
function ensureDir() {
  const dir = path.dirname(config.auditLog);
  fs.mkdirSync(dir, { recursive: true });
}

// 1件分の記録を追記する。
//   user     … 実行したログインID
//   ip       … アクセス元のIPアドレス
//   command  … 実行したコマンド
//   response … サーバーからの返事（長すぎる場合は切り詰める）
function record({ user, ip, command, response }) {
  try {
    ensureDir();
    const entry = {
      time: new Date().toISOString(),
      user: user || '(不明)',
      ip: ip || '(不明)',
      command,
      response: (response || '').toString().slice(0, 500),
    };
    // JSON形式で1行ずつ追記する（後で機械的に読みやすい形）。
    fs.appendFile(config.auditLog, JSON.stringify(entry) + '\n', (err) => {
      if (err) console.error('監査ログの書き込みに失敗:', err.message);
    });
  } catch (err) {
    console.error('監査ログの準備に失敗:', err.message);
  }
}

module.exports = { record };

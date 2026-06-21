// ============================================================
//  service.js
//  役割：マイクラ本体（systemd の minecraft.service）を
//        起動・停止・再起動する担当と、稼働状態の確認担当。
//        ・systemctl コマンドを execFile で実行（シェルを介さない＝安全）
//        ・操作は start / stop / restart の3種類だけに限定
//  ※ start/stop/restart には権限が必要。polkit ルールで
//    「このユーザーが minecraft.service を操作する」のを許可しておくこと。
//    （手順は README と deploy/minecraft-webconsole.rules を参照）
// ============================================================

const { execFile } = require('child_process');
const config = require('./config');

// 操作の対象となるサービス名（.env の MC_UNIT。既定は minecraft.service）。
const UNIT = config.mcUnit;

// 許可する操作はこの3つだけ（それ以外は受け付けない）。
const ALLOWED = ['start', 'stop', 'restart'];

// systemctl を実行する小さなヘルパー。
//   args      … systemctl に渡す引数の配列（例: ['restart', 'minecraft.service']）
//   timeoutMs … この時間を超えたら打ち切る
// 成功なら標準出力を、失敗なら分かりやすいエラーで reject する。
function runSystemctl(args, timeoutMs) {
  return new Promise((resolve, reject) => {
    execFile('systemctl', args, { timeout: timeoutMs }, (err, stdout, stderr) => {
      if (err) {
        // 権限不足のときは「Interactive authentication required」などが入る。
        const msg = (stderr || stdout || err.message || '').toString().trim();
        return reject(new Error(msg || 'systemctl の実行に失敗しました。'));
      }
      resolve((stdout || '').toString().trim());
    });
  });
}

// マイクラ本体を start / stop / restart する。
async function power(action) {
  if (!ALLOWED.includes(action)) {
    throw new Error('不明な操作です: ' + action);
  }
  // stop は終了処理を待つため少し余裕を持って90秒で打ち切る。
  await runSystemctl([action, UNIT], 90000);
}

// 稼働状態を調べる。
// systemctl is-active は停止中だと終了コードが0以外になるが、
// その場合でも標準出力に "inactive" / "failed" などの状態名を出す。
// なので終了コードに関わらず、出力された状態名をそのまま返す。
function status() {
  return new Promise((resolve) => {
    execFile('systemctl', ['is-active', UNIT], { timeout: 10000 }, (err, stdout) => {
      const state = (stdout || '').toString().trim();
      resolve(state || 'unknown');
    });
  });
}

module.exports = { power, status };

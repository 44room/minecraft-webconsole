// ============================================================
//  scripts/hash-password.js
//  役割：ログイン用パスワードを「安全な形(bcrypt)」に変換する小道具。
//        変換後の文字列を .env の ADMIN_PASSWORD_HASH= に貼り付けて使う。
//
//  使い方： npm run hash-password
//          （実行後、パスワードを入力してEnter。文字は画面に表示されません）
// ============================================================

const bcrypt = require('bcryptjs');
const readline = require('readline');

// パスワードを画面に表示せずに入力させる関数。
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: true,
    });
    // まず質問文だけ表示する。
    process.stdout.write(question);
    // 以降の出力（入力した文字のエコー）をすべて隠す。
    rl._writeToOutput = () => {};
    rl.question('', (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

(async () => {
  console.log('ログイン用パスワードを安全な形(bcrypt)に変換します。');
  const pw = await askHidden('パスワードを入力してEnter: ');

  if (!pw) {
    console.error('パスワードが空です。中止します。');
    process.exit(1);
  }

  // 12 は「変換の手間の強さ」。大きいほど安全だが少し時間がかかる。
  const hash = await bcrypt.hash(pw, 12);

  console.log('\n=== 変換結果 ===');
  console.log('↓ この1行を .env の ADMIN_PASSWORD_HASH= に貼り付けてください');
  console.log(hash);
})();

// ============================================================
//  config.js
//  役割：.env（秘密の設定ファイル）を読み込んで、
//        プログラム全体で使いやすい形（config オブジェクト）にまとめる。
// ============================================================

// dotenv が .env を読み込み、process.env に設定を入れてくれる。
require('dotenv').config();

// "true"/"1"/"yes" などの文字を、本当の true/false に変換する小さな関数。
function parseBool(value, defaultValue) {
  if (value === undefined || value === '') return defaultValue;
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
}

// 文字を数値に変換する小さな関数（変換できなければ既定値を使う）。
function parseIntOr(value, defaultValue) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) ? n : defaultValue;
}

const nodeEnv = process.env.NODE_ENV || 'development';

// ここで設定をまとめる。各項目の意味は .env.example のコメントを参照。
const config = {
  // --- Web画面の基本 ---
  port: parseIntOr(process.env.PORT, 3000),
  bindAddr: process.env.BIND_ADDR || '127.0.0.1',
  nodeEnv,
  trustProxy: parseBool(process.env.TRUST_PROXY, true),
  // COOKIE_SECURE が未指定なら、本番モードのときだけ true にする。
  cookieSecure: parseBool(process.env.COOKIE_SECURE, nodeEnv === 'production'),
  sessionSecret: process.env.SESSION_SECRET || '',

  // --- ログイン情報 ---
  adminUsername: process.env.ADMIN_USERNAME || 'admin',
  adminPasswordHash: process.env.ADMIN_PASSWORD_HASH || '',

  // --- マイクラへの命令窓口(RCON) ---
  rcon: {
    host: process.env.RCON_HOST || '127.0.0.1',
    port: parseIntOr(process.env.RCON_PORT, 25575),
    password: process.env.RCON_PASSWORD || '',
  },

  // --- ログ取得 ---
  mcUnit: process.env.MC_UNIT || 'minecraft.service',
  logBacklogLines: parseIntOr(process.env.LOG_BACKLOG_LINES, 200),

  // --- その他 ---
  playerPollSec: parseIntOr(process.env.PLAYER_POLL_SEC, 5),
  loginRateMax: parseIntOr(process.env.LOGIN_RATE_MAX, 5),
  loginRateWindowMin: parseIntOr(process.env.LOGIN_RATE_WINDOW_MIN, 15),
  auditLog: process.env.AUDIT_LOG || 'logs/audit.log',
};

// 必須の設定が入っているか確認する。足りなければ分かりやすく知らせて停止。
function validate() {
  const missing = [];
  if (!config.sessionSecret) missing.push('SESSION_SECRET');
  if (!config.adminPasswordHash) missing.push('ADMIN_PASSWORD_HASH');
  if (!config.rcon.password) missing.push('RCON_PASSWORD');

  if (missing.length > 0) {
    console.error('【設定エラー】.env に次の項目が設定されていません: ' + missing.join(', '));
    console.error('→ まず `cp .env.example .env` で .env を作り、中身を埋めてください。');
    console.error('→ パスワードのハッシュは `npm run hash-password` で作れます。');
    process.exit(1); // これ以上は動けないので終了
  }
}

config.validate = validate;
module.exports = config;

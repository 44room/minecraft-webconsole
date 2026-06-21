// ============================================================
//  auth.js
//  役割：ログイン関係の安全機能をまとめる。
//        ・セッション（ログイン状態を覚える仕組み）
//        ・ログインの回数制限（総当たり攻撃を防ぐ）
//        ・パスワード照合（bcryptで安全に比較）
//        ・CSRF対策（なりすまし送信を防ぐ合言葉）
// ============================================================

const session = require('express-session');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const config = require('./config');

// --- セッション設定（ログイン状態を覚えるCookieの仕組み）---
const sessionParser = session({
  secret: config.sessionSecret,   // 改ざんを防ぐための鍵
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,               // JavaScriptからCookieを盗めないようにする
    secure: config.cookieSecure,  // HTTPSのときだけ送る（公開時は true）
    sameSite: 'lax',              // 他サイトからの送信を制限
    maxAge: 1000 * 60 * 60 * 8,   // 8時間でログイン切れ
  },
});

// --- ログインの回数制限（例：15分に5回まで）---
const loginLimiter = rateLimit({
  windowMs: config.loginRateWindowMin * 60 * 1000,
  max: config.loginRateMax,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'ログインの試行回数が多すぎます。しばらく待ってからやり直してください。',
});

// --- 関門：ページを見るのにログインを必須にする（未ログインならログイン画面へ）---
function requireAuthPage(req, res, next) {
  if (req.session && req.session.user) return next();
  return res.redirect('/login');
}

// --- 関門：API用（未ログインなら 401 エラーを返す）---
function requireAuthApi(req, res, next) {
  if (req.session && req.session.user) return next();
  return res.status(401).json({ error: 'ログインが必要です。' });
}

// --- パスワード照合（IDが合っていて、かつパスワードが正しいか）---
async function verifyLogin(username, password) {
  if (username !== config.adminUsername) return false;
  if (!config.adminPasswordHash) return false;
  try {
    // bcrypt.compare は「変換後の文字列」と入力パスワードを安全に比べる。
    return await bcrypt.compare(password, config.adminPasswordHash);
  } catch {
    return false;
  }
}

// --- CSRFトークン（なりすまし送信を防ぐ合言葉）を用意する ---
function getCsrfToken(req) {
  if (!req.session.csrfToken) {
    req.session.csrfToken = crypto.randomBytes(24).toString('hex');
  }
  return req.session.csrfToken;
}

// --- 関門：送られてきた合言葉が正しいか確認する ---
function checkCsrf(req, res, next) {
  // フォーム送信は _csrf、fetch送信は X-CSRF-Token ヘッダーで届く。
  const token = (req.body && req.body._csrf) || req.headers['x-csrf-token'];
  const expected = req.session && req.session.csrfToken;
  if (expected && token && safeEqual(token, expected)) return next();
  return res
    .status(403)
    .json({ error: '不正なリクエスト（CSRF検証に失敗）です。ページを再読み込みしてください。' });
}

// 文字列を「時間差で中身を推測されない」安全な方法で比較する。
function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

module.exports = {
  sessionParser,
  loginLimiter,
  requireAuthPage,
  requireAuthApi,
  verifyLogin,
  getCsrfToken,
  checkCsrf,
};

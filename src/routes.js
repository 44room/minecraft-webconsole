// ============================================================
//  routes.js
//  役割：URLごとに「何を返すか／何をするか」を決める交通整理。
//        例： GET /login → ログイン画面、 POST /api/command → コマンド実行
// ============================================================

const express = require('express');
const path = require('path');
const fs = require('fs');
const auth = require('./auth');
const rcon = require('./rcon');
const players = require('./players');
const audit = require('./audit');
const service = require('./service');

const router = express.Router();

// HTMLファイルが置いてある場所。
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

// HTMLを読み込み、{{KEY}} の部分を値に置き換えて返す小さな関数。
// （CSRFトークンやログインIDをページに埋め込むために使う）
function renderHtml(res, fileName, replacements) {
  let html = fs.readFileSync(path.join(PUBLIC_DIR, fileName), 'utf8');
  for (const [key, value] of Object.entries(replacements)) {
    html = html.split(`{{${key}}}`).join(value);
  }
  res.type('html').send(html);
}

// --- ログイン画面を表示 ---
router.get('/login', (req, res) => {
  if (req.session.user) return res.redirect('/'); // すでにログイン済みなら本画面へ
  const token = auth.getCsrfToken(req);
  const error = req.query.error ? 'IDまたはパスワードが違います。' : '';
  renderHtml(res, 'login.html', { CSRF_TOKEN: token, ERROR: error });
});

// --- ログイン処理（回数制限＋CSRF確認のあとに実行）---
router.post('/login', auth.loginLimiter, auth.checkCsrf, async (req, res) => {
  const username = req.body.username || '';
  const password = req.body.password || '';
  const ok = await auth.verifyLogin(username, password);
  if (!ok) return res.redirect('/login?error=1'); // 失敗：もう一度ログイン画面へ
  // 成功：まずセッションを作り直してからログイン状態を記録する。
  // （ログインのたびにセッションIDを新しくして「セッション固定化攻撃」を防ぐ）
  req.session.regenerate((err) => {
    if (err) {
      console.error('セッションの再生成に失敗:', err.message);
      return res.redirect('/login?error=1');
    }
    req.session.user = username;
    res.redirect('/');
  });
});

// --- ログアウト ---
router.post('/logout', auth.checkCsrf, (req, res) => {
  req.session.destroy(() => res.redirect('/login'));
});

// --- メイン管理画面（ログイン必須）---
router.get('/', auth.requireAuthPage, (req, res) => {
  const token = auth.getCsrfToken(req);
  renderHtml(res, 'console.html', { CSRF_TOKEN: token, USERNAME: req.session.user });
});

// --- コマンド実行API（ログイン必須＋CSRF確認）---
router.post('/api/command', auth.requireAuthApi, auth.checkCsrf, async (req, res) => {
  // 改行を空白に変えて1行にする（変な命令の混入を防ぐ）。
  const command = (req.body.command || '').toString().replace(/[\r\n]+/g, ' ').trim();
  if (!command) return res.status(400).json({ error: 'コマンドが空です。' });

  try {
    const response = await rcon.sendCommand(command);
    audit.record({ user: req.session.user, ip: req.ip, command, response });
    res.json({ response });
  } catch (err) {
    audit.record({ user: req.session.user, ip: req.ip, command, response: 'ERROR: ' + err.message });
    res.status(502).json({ error: 'コマンド送信に失敗しました：' + err.message });
  }
});

// --- サーバー操作API（起動/停止/再起動）（ログイン必須＋CSRF確認）---
// 操作は service.js 側で start/stop/restart の3種類だけに限定している。
router.post('/api/server/:action', auth.requireAuthApi, auth.checkCsrf, async (req, res) => {
  const action = req.params.action;
  // 受け付ける操作かどうかをここでも確認する（念のための二重チェック）。
  const labels = { start: '起動', stop: '停止', restart: '再起動' };
  if (!labels[action]) {
    return res.status(400).json({ error: '不明な操作です。' });
  }

  try {
    await service.power(action);
    // 誰がどのサーバー操作をしたかを監査ログに残す。
    audit.record({ user: req.session.user, ip: req.ip, command: `[サーバー操作] ${action}`, response: 'OK' });
    res.json({ ok: true, message: `サーバーを${labels[action]}しました。` });
  } catch (err) {
    audit.record({ user: req.session.user, ip: req.ip, command: `[サーバー操作] ${action}`, response: 'ERROR: ' + err.message });
    res.status(502).json({ error: `${labels[action]}に失敗しました：` + err.message });
  }
});

// --- サーバーの稼働状態API（ログイン必須）---
// active（稼働中）/ inactive（停止）/ failed（異常終了）などの状態名を返す。
router.get('/api/server/status', auth.requireAuthApi, async (req, res) => {
  const state = await service.status();
  res.json({ state });
});

// --- プレイヤー一覧API（ログイン必須）※通常はWebSocketで届くが、念のため用意 ---
router.get('/api/players', auth.requireAuthApi, (req, res) => {
  res.json(players.getState());
});

// --- 健康チェック（ログイン不要・監視用）---
router.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

module.exports = router;

// ============================================================
//  app.js （ブラウザの中で動く、画面の動き担当）
//  ・WebSocketでサーバーにつなぎ、ログとプレイヤー一覧を受け取って表示
//  ・コマンドを入力して送信
// ============================================================

// CSRFトークン（なりすまし送信を防ぐ合言葉）をHTMLのmetaタグから取り出す。
const csrfToken = document.querySelector('meta[name="csrf-token"]').content;

// 画面の各部品を取得しておく。
const logEl = document.getElementById('log');
const connEl = document.getElementById('conn');
const playersEl = document.getElementById('players');
const playerCountEl = document.getElementById('player-count');
const cmdForm = document.getElementById('cmd-form');
const cmdInput = document.getElementById('cmd-input');

// サーバー操作まわりの部品。
const serverStateEl = document.getElementById('server-state');
const btnStart = document.getElementById('btn-start');
const btnStop = document.getElementById('btn-stop');
const btnRestart = document.getElementById('btn-restart');

// ---- ログを1行追加する ----
function appendLog(line) {
  // いま一番下を見ているか？（見ているときだけ自動で下にスクロールする）
  const nearBottom =
    logEl.scrollTop + logEl.clientHeight >= logEl.scrollHeight - 40;

  const div = document.createElement('div');
  // textContent を使うと、特殊な文字もそのまま安全に表示できる（XSS対策）。
  div.textContent = line;
  logEl.appendChild(div);

  // 行が増えすぎると重くなるので、古い行から消す（最大1000行）。
  while (logEl.childNodes.length > 1000) {
    logEl.removeChild(logEl.firstChild);
  }

  if (nearBottom) logEl.scrollTop = logEl.scrollHeight;
}

// ---- プレイヤー一覧を表示し直す ----
function renderPlayers(state) {
  playerCountEl.textContent = `${state.online} / ${state.max}`;
  playersEl.innerHTML = '';

  if (!state.players || state.players.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = '誰もいません';
    playersEl.appendChild(li);
    return;
  }

  for (const name of state.players) {
    const li = document.createElement('li');
    li.textContent = name;
    playersEl.appendChild(li);
  }
}

// ---- WebSocket（つなぎっぱなしの通信）に接続する ----
function connect() {
  // ページが https なら wss（暗号化）、http なら ws を使う。
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}/ws`);

  ws.onopen = () => {
    connEl.textContent = '接続済み';
    connEl.classList.add('ok');
  };

  ws.onclose = () => {
    connEl.textContent = '切断（再接続します）';
    connEl.classList.remove('ok');
    // 切れたら3秒後に自動でつなぎ直す。
    setTimeout(connect, 3000);
  };

  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.type === 'log-backlog') {
      // つないだ直後にまとめて届く、直近のログ。
      msg.lines.forEach(appendLog);
    } else if (msg.type === 'log') {
      // 新しいログ1行。
      appendLog(msg.line);
    } else if (msg.type === 'players') {
      // プレイヤー一覧の更新。
      renderPlayers(msg);
    }
  };
}
connect();

// ---- コマンドを送信する ----
cmdForm.addEventListener('submit', async (e) => {
  e.preventDefault(); // ページの再読み込みを止める
  const command = cmdInput.value.trim();
  if (!command) return;

  appendLog(`> ${command}`); // 自分が打ったコマンドも画面に出す
  cmdInput.value = '';

  try {
    const res = await fetch('/api/command', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': csrfToken, // 合言葉をヘッダーで送る
      },
      body: JSON.stringify({ command }),
    });

    // ログインが切れていたらログイン画面へ。
    if (res.status === 401) {
      location.href = '/login';
      return;
    }

    const data = await res.json();
    if (data.error) {
      appendLog(`[エラー] ${data.error}`);
    } else if (data.response) {
      appendLog(data.response);
    }
  } catch (err) {
    appendLog(`[エラー] 送信に失敗しました: ${err.message}`);
  }
});

// ============================================================
//  サーバー本体の操作（起動 / 停止 / 再起動）
// ============================================================

// いま操作の送信中かどうか（連打や二重実行を防ぐ）。
let actionInProgress = false;

// ---- 稼働状態を取り直して、バッジとボタンの見た目を更新する ----
async function refreshStatus() {
  try {
    const res = await fetch('/api/server/status');
    if (res.status === 401) {
      location.href = '/login';
      return;
    }
    const data = await res.json();
    applyState(data.state);
  } catch {
    // 取得に失敗しても画面は壊さず、不明状態として扱う。
    applyState('unknown');
  }
}

// 状態名（active/inactive など）に応じて、バッジの表示とボタンの有効/無効を切り替える。
function applyState(state) {
  const running = state === 'active';

  // バッジの文言と色。
  serverStateEl.classList.remove('ok', 'down');
  if (running) {
    serverStateEl.textContent = '稼働中';
    serverStateEl.classList.add('ok');
  } else if (state === 'failed') {
    serverStateEl.textContent = '異常停止';
    serverStateEl.classList.add('down');
  } else if (state === 'unknown') {
    serverStateEl.textContent = '状態不明';
  } else {
    // inactive / deactivating / activating など。
    serverStateEl.textContent = '停止';
    serverStateEl.classList.add('down');
  }

  // 操作の送信中はすべて無効。それ以外は状態に応じて切り替える。
  if (actionInProgress) {
    btnStart.disabled = true;
    btnStop.disabled = true;
    btnRestart.disabled = true;
    return;
  }
  // 稼働中なら「停止・再起動」、停止中なら「起動」だけ押せる。
  btnStart.disabled = running;
  btnStop.disabled = !running;
  btnRestart.disabled = !running;
}

// ---- 起動 / 停止 / 再起動 を実行する ----
async function serverAction(action) {
  if (actionInProgress) return;

  // 停止・再起動は全員が切断されるので、念のため確認する。
  const labels = { start: '起動', stop: '停止', restart: '再起動' };
  if (action === 'stop' || action === 'restart') {
    const ok = window.confirm(
      `サーバーを${labels[action]}します。接続中のプレイヤーは全員切断されます。よろしいですか？`
    );
    if (!ok) return;
  }

  actionInProgress = true;
  applyState(serverStateEl.classList.contains('ok') ? 'active' : 'inactive'); // ボタンを一旦すべて無効化
  appendLog(`> [サーバー操作] ${labels[action]}中…`);

  try {
    const res = await fetch(`/api/server/${action}`, {
      method: 'POST',
      headers: { 'X-CSRF-Token': csrfToken },
    });

    if (res.status === 401) {
      location.href = '/login';
      return;
    }

    const data = await res.json();
    if (data.error) {
      appendLog(`[エラー] ${data.error}`);
    } else if (data.message) {
      appendLog(data.message);
    }
  } catch (err) {
    appendLog(`[エラー] ${labels[action]}の送信に失敗しました: ${err.message}`);
  } finally {
    actionInProgress = false;
    // すぐに状態を取り直し、少し待ってからもう一度（起動直後の反映待ち）。
    refreshStatus();
    setTimeout(refreshStatus, 3000);
  }
}

btnStart.addEventListener('click', () => serverAction('start'));
btnStop.addEventListener('click', () => serverAction('stop'));
btnRestart.addEventListener('click', () => serverAction('restart'));

// 最初に1回、その後は約8秒ごとに状態を取り直す。
refreshStatus();
setInterval(refreshStatus, 8000);

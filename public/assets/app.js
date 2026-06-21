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

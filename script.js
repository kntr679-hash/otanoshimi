// ★自分のSupabase情報を入れる★
const SUPABASE_URL = 'https://wzhzrprggbepbcxodxll.supabase.co';
const SUPABASE_KEY = 'sb_publishable_LCFdH9tXvFOfn-4sti9Qrw_16n6OP7T';
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let myTeam = 1;
let myTurn = 1;
let timerId = null;
let isSubmitted = false;

// --- 1. タイルボタンの選択処理 ---
function setupChoiceButtons(groupId, callback) {
  const buttons = document.querySelectorAll(`#${groupId} .choice-btn`);
  buttons.forEach(btn => {
    btn.addEventListener('click', () => {
      buttons.forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      callback(parseInt(btn.dataset.val));
    });
  });
}

setupChoiceButtons('team-group', val => myTeam = val);
setupChoiceButtons('turn-group', val => myTurn = val);

// --- 2. 画面切り替え ---
function showScreen(screenId) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(screenId).classList.add('active');
}

// --- 3. スタートボタン ---
document.getElementById('join-btn').addEventListener('click', () => {
  if (myTurn === 1) {
    document.getElementById('draw-guide').innerText = '1番目！お題の絵を描こう！';
    startDrawPhase();
  } else {
    document.getElementById('wait-info').innerText = `${myTeam}号車・${myTurn}番目`;
    showScreen('wait-screen');
    waitForPrevious();
  }
});

// --- 4. 前の人の絵を待つ（2段構え） ---
async function waitForPrevious() {
  // ① すでに送信済みかチェック
  const { data } = await sb.from('drawings')
    .select('*')
    .eq('team_num', myTeam)
    .eq('turn_num', myTurn - 1)
    .order('created_at', { ascending: false })
    .limit(1);

  if (data && data.length > 0) {
    startWatchPhase(data.image_data);
    return;
  }

  // ② まだ無ければリアルタイムで待機
  sb.channel('relay-channel')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'drawings' }, payload => {
      const row = payload.new;
      if (row.team_num === myTeam && row.turn_num === myTurn - 1) {
        startWatchPhase(row.image_data);
      }
    })
    .subscribe();
}

// --- 5. 前の人の絵を見る（5秒） ---
function startWatchPhase(imageData) {
  document.getElementById('prev-img').src = imageData;
  showScreen('watch-screen');
  let sec = 5;
  document.getElementById('watch-timer').innerText = `あと ${sec} 秒`;

  timerId = setInterval(() => {
    sec--;
    document.getElementById('watch-timer').innerText = `あと ${sec} 秒`;
    if (sec <= 0) {
      clearInterval(timerId);
      document.getElementById('draw-guide').innerText = 'さっき見た絵を描こう！';
      startDrawPhase();
    }
  }, 1000);
}

// --- 6. お絵描きフェーズ（30秒） ---
function startDrawPhase() {
  showScreen('draw-screen');
  let sec = 30;
  document.getElementById('draw-timer').innerText = `残り ${sec} 秒`;

  timerId = setInterval(() => {
    sec--;
    document.getElementById('draw-timer').innerText = `残り ${sec} 秒`;
    if (sec <= 0) {
      clearInterval(timerId);
      submitDrawing();
    }
  }, 1000);
}

// --- 7. 送信処理 ---
document.getElementById('send-btn').addEventListener('click', submitDrawing);

async function submitDrawing() {
  if (isSubmitted) return;
  isSubmitted = true;
  clearInterval(timerId);

  const imageData = canvas.toDataURL('image/png');
  showScreen('done-screen');

  await sb.from('drawings').insert([{
    team_num: myTeam,
    turn_num: myTurn,
    image_data: imageData
  }]);
}

// --- 8. キャンバスお絵描き処理 ---
const canvas = document.getElementById('canvas');
const ctx = canvas.getContext('2d');
ctx.lineWidth = 5;
ctx.lineCap = 'round';
ctx.strokeStyle = '#1e293b';
let isDrawing = false;

// 色変更
document.querySelectorAll('.color-dot').forEach(dot => {
  dot.addEventListener('click', () => {
    document.querySelectorAll('.color-dot').forEach(d => d.classList.remove('active'));
    dot.classList.add('active');
    ctx.strokeStyle = dot.dataset.color;
  });
});

// 全消し
document.getElementById('clear-btn').addEventListener('click', () => {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
});

// 描画イベント
function getPos(e) {
  const rect = canvas.getBoundingClientRect();
  const touch = e.touches ? e.touches : e;
  return { x: touch.clientX - rect.left, y: touch.clientY - rect.top };
}

const startPos = (e) => { if (e.touches) e.preventDefault(); isDrawing = true; const p = getPos(e); ctx.beginPath(); ctx.moveTo(p.x, p.y); };
const movePos = (e) => { if (e.touches) e.preventDefault(); if (!isDrawing) return; const p = getPos(e); ctx.lineTo(p.x, p.y); ctx.stroke(); };
const endPos = () => { isDrawing = false; };

canvas.addEventListener('mousedown', startPos);
canvas.addEventListener('mousemove', movePos);
canvas.addEventListener('mouseup', endPos);
canvas.addEventListener('touchstart', startPos, { passive: false });
canvas.addEventListener('touchmove', movePos, { passive: false });
canvas.addEventListener('touchend', endPos);

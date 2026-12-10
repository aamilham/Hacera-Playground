import { bindMuteButton, playClick, playPlace, playExplode, playCapture, playWin } from '/shared/audio.js';

// Daftar kata cadangan (dipakai saat offline / kamus online gagal dimuat)
const FALLBACK_WORDS = [
    "ABOUT", "ABOVE", "ABUSE", "ACTOR", "ACUTE", "ADMIT", "ADOPT", "ADULT", "AFTER", "AGAIN",
    "AGENT", "AGREE", "AHEAD", "ALARM", "ALBUM", "ALERT", "ALIEN", "ALIGN", "ALIKE", "ALIVE",
    "ALLOW", "ALONE", "ALONG", "ALTER", "AMONG", "ANGER", "ANGLE", "ANGRY", "APART", "APPLE",
    "APPLY", "ARENA", "ARGUE", "ARISE", "ARRAY", "ASIDE", "ASSET", "AUDIO", "AUDIT", "AVOID",
    "AWARD", "AWARE", "BADLY", "BAKER", "BASES", "BASIC", "BASIS", "BEACH", "BEGAN", "BEGIN",
    "BEING", "BELOW", "BENCH", "BILLY", "BIRTH", "BLACK", "BLAME", "BLIND", "BLOCK", "BLOOD",
    "BOARD", "BOOST", "BOOTH", "BOUND", "BRAIN", "BRAND", "BREAD", "BREAK", "BREED", "BRIEF",
    "BRING", "BROAD", "BROKE", "BROWN", "BUILD", "BUILT", "BUYER", "CABLE", "CALIF", "CARRY",
    "CATCH", "CAUSE", "CHAIN", "CHAIR", "CHART", "CHASE", "CHEAP", "CHECK", "CHEST", "CHIEF",
    "CHILD", "CHINA", "CHOSE", "CIVIL", "CLAIM", "CLASS", "CLEAN", "CLEAR", "CLICK", "CLOCK",
    "CLOSE", "COACH", "COAST", "COULD", "COUNT", "COURT", "COVER", "CRAFT", "CRASH", "CREAM",
    "CRIME", "CROSS", "CROWD", "CROWN", "CURVE", "CYCLE", "DAILY", "DANCE", "DATED", "DEALT",
    "DEATH", "DEBUT", "DELAY", "DEPTH", "DOING", "DOUBT", "DOZEN", "DRAFT", "DRAMA", "DRAWN",
    "DREAM", "DRESS", "DRILL", "DRINK", "DRIVE", "DROVE", "DYING", "EAGER", "EARLY", "EARTH",
    "EIGHT", "ELITE", "EMPTY", "ENEMY", "ENJOY", "ENTER", "ENTRY", "EQUAL", "ERROR", "EVENT",
    "EVERY", "EXACT", "EXIST", "EXTRA", "FAITH", "FALSE", "FAULT", "FIBER", "FIELD", "FIFTH",
    "FIFTY", "FIGHT", "FINAL", "FIRST", "FIXED", "FLASH", "FLEET", "FLOOR", "FLUID", "FOCUS",
    "FORCE", "FORTH", "FORTY", "FORUM", "FOUND", "FRAME", "FRANK", "FRAUD", "FRESH", "FRONT",
    "FRUIT", "FULLY", "FUNNY", "GIANT", "GIVEN", "GLASS", "GLOBE", "GOING", "GRACE", "GRADE",
    "GRAND", "GRANT", "GRASS", "GREAT", "GREEN", "GROSS", "GROUP", "GROWN", "GUARD", "GUESS",
    "GUEST", "GUIDE", "HAPPY", "HARRY", "HEART", "HEAVY", "HENCE", "HENRY", "HORSE", "HOTEL",
    "HOUSE", "HUMAN", "IDEAL", "IMAGE", "INDEX", "INNER", "INPUT", "ISSUE", "JAPAN", "JIMMY",
    "JOINT", "JONES", "JUDGE", "KNOWN", "LABEL", "LARGE", "LASER", "LATER", "LAUGH", "LAYER",
    "LEARN", "LEASE", "LEAST", "LEAVE", "LEGAL", "LEVEL", "LEWIS", "LIGHT", "LIMIT", "LINKS",
    "LIVES", "LOCAL", "LOGIC", "LOOSE", "LOWER", "LUCKY", "LUNCH", "LYING", "MAGIC", "MAJOR",
    "MAKER", "MARCH", "MARIA", "MATCH", "MAYBE", "MAYOR", "MEANT", "MEDIA", "METAL", "MIGHT",
    "MINOR", "MINUS", "MIXED", "MODEL", "MONEY", "MONTH", "MORAL", "MOTOR", "MOUNT", "MOUSE",
    "MOUTH", "MOVIE", "MUSIC", "NEEDS", "NEVER", "NEWLY", "NIGHT", "NOISE", "NORTH", "NOTED",
    "NOVEL", "NURSE", "OCCUR", "OCEAN", "OFFER", "OFTEN", "ORDER", "OTHER", "OUGHT", "PAINT",
    "PANEL", "PAPER", "PARTY", "PEACE", "PETER", "PHASE", "PHONE", "PHOTO", "PIECE", "PILOT",
    "PITCH", "PLACE", "PLAIN", "PLANE", "PLANT", "PLATE", "POINT", "POUND", "POWER", "PRESS",
    "PRICE", "PRIDE", "PRIME", "PRINT", "PRIOR", "PRIZE", "PROOF", "PROUD", "PROVE", "QUEEN",
    "QUICK", "QUIET", "QUITE", "RADIO", "RAISE", "RANGE", "RAPID", "RATIO", "REACH", "READY",
    "REFER", "RIGHT", "RIVAL", "RIVER", "ROBIN", "ROGER", "ROMAN", "ROUGH", "ROUND", "ROUTE",
    "ROYAL", "RURAL", "SCALE", "SCENE", "SCOPE", "SCORE", "SENSE", "SERVE", "SEVEN", "SHALL",
    "SHAPE", "SHARE", "SHARP", "SHEET", "SHELF", "SHELL", "SHIFT", "SHIRT", "SHOCK", "SHOOT",
    "SHORT", "SHOWN", "SIGHT", "SINCE", "SIXTH", "SIXTY", "SIZED", "SKILL", "SLEEP", "SLIDE",
    "SMALL", "SMART", "SMILE", "SMITH", "SMOKE", "SOLID", "SOLVE", "SORRY", "SOUND", "SOUTH",
    "SPACE", "SPARE", "SPEAK", "SPEED", "SPEND", "SPENT", "SPLIT", "SPOKE", "SPORT", "STAFF",
    "STAGE", "STAKE", "STAND", "START", "STATE", "STEAM", "STEEL", "STICK", "STILL", "STOCK",
    "STONE", "STOOD", "STORE", "STORM", "STORY", "STRIP", "STUCK", "STUDY", "STUFF", "STYLE",
    "SUGAR", "SUITE", "SUPER", "SWEET", "TABLE", "TAKEN", "TASTE", "TAXES", "TEACH", "TEETH",
    "TERRY", "TEXAS", "THANK", "THEFT", "THEIR", "THEME", "THERE", "THESE", "THICK", "THING",
    "THINK", "THIRD", "THOSE", "THREE", "THREW", "THROW", "TIGHT", "TIMES", "TIRED", "TITLE",
    "TODAY", "TOPIC", "TOTAL", "TOUCH", "TOUGH", "TOWER", "TRACK", "TRADE", "TRAIN", "TREAT",
    "TREND", "TRIAL", "TRIED", "TRIES", "TRUCK", "TRULY", "TRUST", "TRUTH", "TWICE", "UNDER",
    "UNDUE", "UNION", "UNITY", "UNTIL", "UPPER", "UPSET", "URBAN", "USAGE", "USUAL", "VALID",
    "VALUE", "VIDEO", "VIRUS", "VISIT", "VITAL", "VOICE", "WASTE", "WATCH", "WATER", "WHEEL",
    "WHERE", "WHICH", "WHILE", "WHITE", "WHOLE", "WHOSE", "WOMAN", "WOMEN", "WORLD", "WORRY",
    "WORSE", "WORST", "WORTH", "WOULD", "WOUND", "WRITE", "WRONG", "WROTE", "YIELD", "YOUNG",
    "YOUTH"
].filter(word => word.length === 5).map(w => w.toUpperCase());

const WORD_LENGTH = 5;
const MAX_GUESSES = 6;
const STATS_KEY = 'wordle_en_stats';
const $ = (id) => document.getElementById(id);

const VALID_WORDS_SET = new Set(FALLBACK_WORDS);
const TARGET_WORDS = [...FALLBACK_WORDS];

let secretWord = '';
let currentRow = 0;
let currentTile = 0;
let guesses = [];
let isGameOver = false;
let isAnimating = false;
let activeTimers = [];
let stats = JSON.parse(localStorage.getItem(STATS_KEY)) || { played: 0, wins: 0, streak: 0, maxStreak: 0 };

const later = (fn, ms) => activeTimers.push(setTimeout(fn, ms));

async function fetchEnglishDictionary() {
  const urls = [
    'https://raw.githubusercontent.com/tabatkins/wordle-list/main/words',
    'https://raw.githubusercontent.com/charlesreid1/five-letter-words/master/sgb-words.txt'
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const words = (await res.text()).split(/\r?\n/).map((w) => w.trim().toUpperCase()).filter((w) => /^[A-Z]{5}$/.test(w));
      if (words.length) {
        words.forEach((w) => VALID_WORDS_SET.add(w));
        break;
      }
    } catch (err) {
      console.warn(`Gagal memuat kamus dari ${url}:`, err);
    }
  }
}

function initGame() {
  activeTimers.forEach(clearTimeout);
  activeTimers = [];
  secretWord = TARGET_WORDS[Math.floor(Math.random() * TARGET_WORDS.length)];
  currentRow = 0;
  currentTile = 0;
  guesses = Array.from({ length: MAX_GUESSES }, () => Array(WORD_LENGTH).fill(''));
  isGameOver = false;
  isAnimating = false;

  const board = $('board');
  board.innerHTML = '';
  for (let r = 0; r < MAX_GUESSES; r++) {
    const rowEl = document.createElement('div');
    rowEl.className = 'row';
    rowEl.id = `row-${r}`;
    for (let c = 0; c < WORD_LENGTH; c++) {
      const tile = document.createElement('div');
      tile.className = 'tile';
      tile.id = `tile-${r}-${c}`;
      rowEl.appendChild(tile);
    }
    board.appendChild(rowEl);
  }
  document.querySelectorAll('.key').forEach((k) => k.removeAttribute('data-state'));
  $('resultBanner').classList.add('hidden');
  $('statsTitle').textContent = 'Statistik';
}

let toastTimer;
function showToast(message, duration = 1800) {
  clearTimeout(toastTimer);
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  $('toastContainer').replaceChildren(toast);
  toastTimer = setTimeout(() => toast.remove(), duration);
}

function rejectRow(message) {
  const rowEl = $(`row-${currentRow}`);
  rowEl.classList.remove('shake');
  void rowEl.offsetWidth;
  rowEl.classList.add('shake');
  playExplode();
  showToast(message);
}

function handleInput(key) {
  if (isGameOver || isAnimating) return;

  if (key === 'BACKSPACE') {
    if (currentTile > 0) {
      currentTile--;
      guesses[currentRow][currentTile] = '';
      const tile = $(`tile-${currentRow}-${currentTile}`);
      tile.textContent = '';
      tile.removeAttribute('data-state');
      playClick();
    }
    return;
  }

  if (key === 'ENTER') {
    if (currentTile < WORD_LENGTH) return rejectRow('Huruf belum cukup');
    return evaluateRow();
  }

  if (/^[A-Z]$/.test(key) && currentTile < WORD_LENGTH) {
    guesses[currentRow][currentTile] = key;
    const tile = $(`tile-${currentRow}-${currentTile}`);
    tile.textContent = key;
    tile.setAttribute('data-state', 'active');
    currentTile++;
    playPlace();
  }
}

function evaluateRow() {
  const guessWord = guesses[currentRow].join('');
  if (!VALID_WORDS_SET.has(guessWord)) return rejectRow('Kata tidak ada di kamus');

  isAnimating = true;
  const rowIndex = currentRow;
  const rowTiles = guesses[rowIndex].map((_, i) => $(`tile-${rowIndex}-${i}`));
  const secretChars = secretWord.split('');
  const guessChars = guessWord.split('');
  const states = Array(WORD_LENGTH).fill('absent');
  const charCount = {};
  secretChars.forEach((ch) => { charCount[ch] = (charCount[ch] || 0) + 1; });

  // Tahap 1: posisi tepat (hijau)
  guessChars.forEach((ch, i) => {
    if (ch === secretChars[i]) { states[i] = 'correct'; charCount[ch]--; }
  });
  // Tahap 2: huruf ada tapi posisi salah (kuning)
  guessChars.forEach((ch, i) => {
    if (states[i] !== 'correct' && charCount[ch] > 0) { states[i] = 'present'; charCount[ch]--; }
  });

  rowTiles.forEach((tile, idx) => {
    later(() => {
      tile.classList.add('flip');
      playCapture();
      later(() => {
        tile.setAttribute('data-state', states[idx]);
        updateKeyboardState(guessChars[idx], states[idx]);
      }, 250);
    }, idx * 250);
  });

  later(() => {
    isAnimating = false;
    if (guessWord === secretWord) handleWin(rowTiles);
    else if (rowIndex === MAX_GUESSES - 1) handleLoss();
    else { currentRow++; currentTile = 0; }
  }, WORD_LENGTH * 250 + 300);
}

function updateKeyboardState(letter, newState) {
  const keyBtn = document.querySelector(`.key[data-key="${letter}"]`);
  if (!keyBtn) return;
  const priority = { correct: 3, present: 2, absent: 1 };
  if (priority[newState] > (priority[keyBtn.dataset.state] || 0)) keyBtn.dataset.state = newState;
}

function showResult(title, message, ok, delay) {
  later(() => {
    $('statsTitle').textContent = title;
    $('resultMessage').textContent = message;
    $('resultMessage').style.color = ok ? 'var(--accent-mint-dark)' : 'var(--accent-coral-dark)';
    $('secretReveal').textContent = secretWord;
    $('resultBanner').classList.remove('hidden');
    openModal('modalStats');
  }, delay);
}

function handleWin(rowTiles) {
  isGameOver = true;
  playWin();
  showToast(['Jenius!', 'Luar biasa!', 'Hebat!', 'Keren!', 'Bagus!', 'Fiuh!'][currentRow] || 'Menang!', 2200);
  rowTiles.forEach((tile, idx) => later(() => tile.classList.add('bounce'), idx * 100));
  stats.played++;
  stats.wins++;
  stats.streak++;
  stats.maxStreak = Math.max(stats.maxStreak, stats.streak);
  renderStats();
  showResult('Selamat!', `Berhasil dalam ${currentRow + 1} percobaan!`, true, 1300);
}

function handleLoss() {
  isGameOver = true;
  playExplode();
  stats.played++;
  stats.streak = 0;
  renderStats();
  showResult('Kesempatan Habis', 'Coba lagi lain kali!', false, 600);
}

function renderStats() {
  localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  $('statPlayed').textContent = stats.played;
  $('statWinPct').textContent = `${stats.played ? Math.round((stats.wins / stats.played) * 100) : 0}%`;
  $('statStreak').textContent = stats.streak;
  $('statMaxStreak').textContent = stats.maxStreak;
}

function openModal(id) {
  document.querySelectorAll('.modal-overlay').forEach((m) => m.classList.remove('open'));
  $(id).classList.add('open');
}

function closeModals() {
  document.querySelectorAll('.modal-overlay').forEach((m) => m.classList.remove('open'));
}

function newWord() {
  closeModals();
  initGame();
  showToast('Kata baru dimulai!');
}

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (document.querySelector('.modal-overlay.open')) {
    if (e.key === 'Escape') closeModals();
    return;
  }
  if (e.key === 'Enter') { e.preventDefault(); handleInput('ENTER'); }
  else if (e.key === 'Backspace') { e.preventDefault(); handleInput('BACKSPACE'); }
  else if (/^[a-zA-Z]$/.test(e.key)) handleInput(e.key.toUpperCase());
});

document.querySelectorAll('.key').forEach((btn) => {
  btn.addEventListener('click', () => { btn.blur(); handleInput(btn.dataset.key); });
});

$('rulesBtn').addEventListener('click', () => openModal('modalHelp'));
$('statsBtn').addEventListener('click', () => { renderStats(); openModal('modalStats'); });
$('revealBtn').addEventListener('click', () => { playClick(); showToast(`Jawaban: ${secretWord}`, 3000); });
$('restartBtn').addEventListener('click', newWord);
$('playAgainBtn').addEventListener('click', newWord);
document.querySelectorAll('.close-btn').forEach((b) => b.addEventListener('click', closeModals));
document.querySelectorAll('.modal-overlay').forEach((o) => o.addEventListener('click', (e) => { if (e.target === o) closeModals(); }));

bindMuteButton($('soundToggle'));
renderStats();
initGame();
fetchEnglishDictionary();

// Configuration
const GRID_SIZE = 24; // cells per row/col
const CELL_PX = 20; // pixel size of a cell (canvas is 480x480 by default)
const BOARD_PX = GRID_SIZE * CELL_PX;

// Canvas and UI elements
const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const highScoreEl = document.getElementById('high-score');
const btnStart = document.getElementById('btn-start');
const btnPause = document.getElementById('btn-pause');
const btnRestart = document.getElementById('btn-restart');
const speedSelect = document.getElementById('speed-select');

// Game state
let snake = [];
let direction = { x: 1, y: 0 }; // moving right initially
let nextDirection = { x: 1, y: 0 };
let food = { x: 12, y: 12 };
let score = 0;
let highScore = Number(localStorage.getItem('snake_highscore') || '0');
let tickMs = Number(speedSelect.value);
let tickHandle = null;
let isRunning = false;
let isPaused = false;
let growSegments = 0;

// Colors
const COLORS = {
	bg0: '#0b1020',
	bg1: '#0f152b',
	grid: 'rgba(255,255,255,.04)',
	snakeHead: '#6ee7b7',
	snakeBody: '#34d399',
	food: '#ef4444',
	shadow: 'rgba(0,0,0,.35)'
};

// Utilities
function randomInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }
function positionsEqual(a, b) { return a.x === b.x && a.y === b.y; }
function inBounds(pos) { return pos.x >= 0 && pos.x < GRID_SIZE && pos.y >= 0 && pos.y < GRID_SIZE; }

function placeFood() {
	while (true) {
		const candidate = { x: randomInt(0, GRID_SIZE - 1), y: randomInt(0, GRID_SIZE - 1) };
		if (!snake.some(p => positionsEqual(p, candidate))) {
			food = candidate;
			return;
		}
	}
}

function resetGame() {
	snake = [ { x: 8, y: 12 }, { x: 7, y: 12 }, { x: 6, y: 12 } ];
	direction = { x: 1, y: 0 };
	nextDirection = { x: 1, y: 0 };
	score = 0;
	growSegments = 0;
	placeFood();
	updateScoreUI();
	isPaused = false;
}

function updateScoreUI() {
	scoreEl.textContent = String(score);
	highScoreEl.textContent = String(highScore);
}

function setHighScoreIfNeeded() {
	if (score > highScore) {
		highScore = score;
		localStorage.setItem('snake_highscore', String(highScore));
		updateScoreUI();
	}
}

// Rendering
function drawBackground() {
	// Clear
	ctx.clearRect(0, 0, BOARD_PX, BOARD_PX);

	// Grid background
	ctx.fillStyle = COLORS.bg1;
	ctx.fillRect(0, 0, BOARD_PX, BOARD_PX);

	// Light grid lines
	ctx.strokeStyle = COLORS.grid;
	ctx.lineWidth = 1;
	ctx.beginPath();
	for (let i = 0; i <= GRID_SIZE; i++) {
		const p = i * CELL_PX + 0.5;
		ctx.moveTo(p, 0); ctx.lineTo(p, BOARD_PX);
		ctx.moveTo(0, p); ctx.lineTo(BOARD_PX, p);
	}
	ctx.stroke();
}

function drawCell(x, y, color) {
	ctx.fillStyle = color;
	ctx.fillRect(x * CELL_PX + 2, y * CELL_PX + 2, CELL_PX - 4, CELL_PX - 4);
}

function render() {
	drawBackground();

	// Food glow
	ctx.shadowColor = COLORS.food;
	ctx.shadowBlur = 10;
	drawCell(food.x, food.y, COLORS.food);
	ctx.shadowBlur = 0;

	// Snake
	for (let i = snake.length - 1; i >= 0; i--) {
		const seg = snake[i];
		const isHead = i === 0;
		ctx.shadowColor = isHead ? COLORS.snakeHead : COLORS.snakeBody;
		ctx.shadowBlur = isHead ? 14 : 8;
		drawCell(seg.x, seg.y, isHead ? COLORS.snakeHead : COLORS.snakeBody);
	}
	ctx.shadowBlur = 0;
}

// Game logic
function step() {
	if (!isRunning || isPaused) return;

	// Apply buffered direction, but prevent reversing directly
	if ((nextDirection.x !== -direction.x || nextDirection.y !== -direction.y)) {
		direction = nextDirection;
	}

	const newHead = { x: snake[0].x + direction.x, y: snake[0].y + direction.y };

	// Collisions
	if (!inBounds(newHead) || snake.some(p => positionsEqual(p, newHead))) {
		gameOver();
		return;
	}

	snake.unshift(newHead);

	// Food
	if (positionsEqual(newHead, food)) {
		score += 10;
		growSegments += 1;
		setHighScoreIfNeeded();
		placeFood();
		updateScoreUI();
	}

	if (growSegments > 0) {
		growSegments -= 1; // keep extra segment
	} else {
		snake.pop();
	}

	render();
}

function gameOver() {
	isRunning = false;
	isPaused = false;
	setHighScoreIfNeeded();
	updateScoreUI();
	clearInterval(tickHandle);
	// Overlay message
	render();
	ctx.fillStyle = 'rgba(0,0,0,.45)';
	ctx.fillRect(0, 0, BOARD_PX, BOARD_PX);
	ctx.fillStyle = '#ffffff';
	ctx.font = 'bold 28px Inter, system-ui, sans-serif';
	ctx.textAlign = 'center';
	ctx.fillText('Game Over', BOARD_PX / 2, BOARD_PX / 2 - 12);
	ctx.font = '600 16px Inter, system-ui, sans-serif';
	ctx.fillText('Press Restart or Start to play again', BOARD_PX / 2, BOARD_PX / 2 + 16);
}

// Controls
function start() {
	if (isRunning) return;
	resetGame();
	render();
	isRunning = true;
	isPaused = false;
	clearInterval(tickHandle);
	tickHandle = setInterval(step, tickMs);
}

function pause() {
	if (!isRunning) return;
	isPaused = !isPaused;
	if (isPaused) {
		clearInterval(tickHandle);
		// Overlay pause
		render();
		ctx.fillStyle = 'rgba(0,0,0,.35)';
		ctx.fillRect(0, 0, BOARD_PX, BOARD_PX);
		ctx.fillStyle = '#ffffff';
		ctx.font = 'bold 26px Inter, system-ui, sans-serif';
		ctx.textAlign = 'center';
		ctx.fillText('Paused', BOARD_PX / 2, BOARD_PX / 2);
	} else {
		clearInterval(tickHandle);
		tickHandle = setInterval(step, tickMs);
	}
}

function restart() {
	clearInterval(tickHandle);
	resetGame();
	render();
	if (isRunning) {
		tickHandle = setInterval(step, tickMs);
	}
}

btnStart.addEventListener('click', start);
btnPause.addEventListener('click', pause);
btnRestart.addEventListener('click', () => { isRunning = true; restart(); tickHandle = setInterval(step, tickMs); });
speedSelect.addEventListener('change', (e) => {
	tickMs = Number(e.target.value);
	if (isRunning && !isPaused) {
		clearInterval(tickHandle);
		tickHandle = setInterval(step, tickMs);
	}
});

// Keyboard input
const KEY_TO_DIR = {
	ArrowUp: { x: 0, y: -1 },
	ArrowDown: { x: 0, y: 1 },
	ArrowLeft: { x: -1, y: 0 },
	ArrowRight: { x: 1, y: 0 },
	w: { x: 0, y: -1 },
	s: { x: 0, y: 1 },
	a: { x: -1, y: 0 },
	d: { x: 1, y: 0 },
	W: { x: 0, y: -1 },
	S: { x: 0, y: 1 },
	A: { x: -1, y: 0 },
	D: { x: 1, y: 0 }
};

window.addEventListener('keydown', (e) => {
	if (e.code === 'Space') { e.preventDefault(); pause(); return; }
	const dir = KEY_TO_DIR[e.key];
	if (dir) {
		// Prevent 180 reversal using current direction
		if (snake.length > 1 && dir.x === -direction.x && dir.y === -direction.y) return;
		nextDirection = dir;
	}
});

// Touch controls (swipe)
let touchStart = null;
canvas.addEventListener('touchstart', (e) => {
	if (e.touches.length !== 1) return;
	touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
});
canvas.addEventListener('touchmove', (e) => { e.preventDefault(); }, { passive: false });
canvas.addEventListener('touchend', (e) => {
	if (!touchStart) return;
	const touchEnd = e.changedTouches[0];
	const dx = touchEnd.clientX - touchStart.x;
	const dy = touchEnd.clientY - touchStart.y;
	const absX = Math.abs(dx);
	const absY = Math.abs(dy);
	if (Math.max(absX, absY) < 24) { touchStart = null; return; }
	let dir = nextDirection;
	if (absX > absY) dir = dx > 0 ? { x: 1, y: 0 } : { x: -1, y: 0 };
	else dir = dy > 0 ? { x: 0, y: 1 } : { x: 0, y: -1 };
	if (!(snake.length > 1 && dir.x === -direction.x && dir.y === -direction.y)) {
		nextDirection = dir;
	}
	touchStart = null;
});

// Ensure canvas is crisp on HiDPI
function scaleCanvasForDevicePixelRatio() {
	const dpr = window.devicePixelRatio || 1;
	canvas.width = BOARD_PX * dpr;
	canvas.height = BOARD_PX * dpr;
	canvas.style.width = BOARD_PX + 'px';
	canvas.style.height = BOARD_PX + 'px';
	ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function init() {
	scaleCanvasForDevicePixelRatio();
	updateScoreUI();
	resetGame();
	render();
}

window.addEventListener('resize', scaleCanvasForDevicePixelRatio);
init();
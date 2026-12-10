// ==========================================
// GITHUBQUEST ENGINE - PART 3A
// ==========================================

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

// Prevent browser window from scrolling when using navigation hotkeys
window.addEventListener("keydown", function(e) {
    if(["Space","ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].indexOf(e.code) > -1) {
        e.preventDefault();
    }
}, false);

// Core Grid & Dimension Definitions
const TILE_SIZE = 32;
const MAP_TILES_X = 60;
const MAP_TILES_Y = 60;
const WORLD_WIDTH = MAP_TILES_X * TILE_SIZE;
const WORLD_HEIGHT = MAP_TILES_Y * TILE_SIZE;

// Engine Tracking States
let gameState = 'title'; // State values: title, playing, dead
let keys = {};
let particles = [];
let items = [];
let enemies = [];
let worldMap = [];

// Local Player State Configuration
const player = {
    x: WORLD_WIDTH / 2,
    y: WORLD_HEIGHT / 2,
    width: 24,
    height: 28,
    speed: 4,
    level: 1,
    hp: 100,
    maxHp: 100,
    xp: 0,
    maxXp: 100,
    gold: 0,
    attackDmg: 12,
    attackCooldown: 0,
    lastDirection: 'down',
    isMoving: false
};

// Enemy Bestiary Templates
const enemyTypes = [
    { name: 'Octocat Larva', hp: 30, maxHp: 30, dmg: 4, color: '#8a7d73', xpValue: 20, goldValue: 5, size: 16 },
    { name: 'Merge Conflict', hp: 55, maxHp: 55, dmg: 8, color: '#4a8543', xpValue: 45, goldValue: 15, size: 22 },
    { name: 'Server Daemon', hp: 90, maxHp: 90, dmg: 14, color: '#e0ded7', xpValue: 80, goldValue: 30, size: 24 },
    { name: 'Production Bug Boss', hp: 300, maxHp: 300, dmg: 25, color: '#2b596e', xpValue: 300, goldValue: 150, size: 36 }
];

// Context Event Notification Feed System
function logMessage(text, type = 'system') {
    const logContainer = document.getElementById('chat-log');
    const msg = document.createElement('div');
    msg.className = `chat-msg chat-${type}`;
    msg.innerText = text;
    logContainer.appendChild(msg);
    
    // Clamp the layout history rendering lines count
    while (logContainer.children.length > 6) {
        logContainer.removeChild(logContainer.firstChild);
    }
}

// Procedural World Map Generation Matrix Builder
function generateMapGrid() {
    worldMap = [];
    for (let y = 0; y < MAP_TILES_Y; y++) {
        let row = [];
        for (let x = 0; x < MAP_TILES_X; x++) {
            let tileType = 0; // Default floor color zone

            // Enforce solid outer border perimeter walls
            if (x === 0 || y === 0 || x === MAP_TILES_X - 1 || y === MAP_TILES_Y - 1) {
                tileType = 1; 
            } else {
                let rand = Math.random();
                if (rand < 0.04) tileType = 2;      // Path / Dirt patches
                else if (rand < 0.06) tileType = 3; // Glowing structural matrix fragments
                else if (rand < 0.08) tileType = 4; // Obstacle Trees / Obelisks
            }
            row.push(tileType);
        }
        worldMap.push(row);
    }
}

// Spawns Hostile Entities Across the Grid Coordinate Map
function spawnEnemies() {
    enemies = [];
    
    // Distribute standard entities throughout map layout
    for (let i = 0; i < 45; i++) {
        let typeIndex = Math.floor(Math.random() * 3);
        let type = enemyTypes[typeIndex];

        let rx = Math.floor(Math.random() * (MAP_TILES_X - 4)) + 2;
        let ry = Math.floor(Math.random() * (MAP_TILES_Y - 4)) + 2;

        // Skip drops targeting the immediate player starting hub radius
        if (Math.abs(rx - MAP_TILES_X/2) < 5 && Math.abs(ry - MAP_TILES_Y/2) < 5) {
            continue;
        }

        enemies.push({
            x: rx * TILE_SIZE + 4,
            y: ry * TILE_SIZE + 4,
            ...JSON.parse(JSON.stringify(type)),
            targetX: rx * TILE_SIZE + 4,
            targetY: ry * TILE_SIZE + 4,
            wanderTimer: Math.random() * 100,
            hurtTimer: 0
        });
    }

    // Deploy the high-tier Production Bug Boss in the upper-right corner sector
    let bossType = enemyTypes[3];
    enemies.push({
        x: (MAP_TILES_X - 8) * TILE_SIZE,
        y: 8 * TILE_SIZE,
        ...JSON.parse(JSON.stringify(bossType)),
        targetX: (MAP_TILES_X - 8) * TILE_SIZE,
        targetY: 8 * TILE_SIZE,
        wanderTimer: 0,
        hurtTimer: 0
    });
}

// Generates Floating Pop-up Damage Numeric Particles
function createDamageParticle(x, y, text, color) {
    particles.push({
        x: x,
        y: y,
        text: text,
        color: color,
        alpha: 1.0,
        vy: -1.2,
        life: 45
    });
}

// Geometric Entity Axis Box Intersection Checker
function checkCollision(rect1, rect2) {
    return rect1.x < rect2.x + rect2.width &&
           rect1.x + rect1.width > rect2.x &&
           rect1.y < rect2.y + rect2.height &&
           rect1.y + rect1.height > rect2.y;
}

// Vector Passability Obstacle Tile Intersection Map Lookup
function isSolidTile(worldX, worldY) {
    let tileX = Math.floor(worldX / TILE_SIZE);
    let tileY = Math.floor(worldY / TILE_SIZE);

    if (tileX < 0 || tileX >= MAP_TILES_X || tileY < 0 || tileY >= MAP_TILES_Y) return true;

    let tileType = worldMap[tileY][tileX];
    return (tileType === 1 || tileType === 4); // Evaluates perimeter blockades or obstacle items
}
// ==========================================
// DROP 1: CORE ENGINE PHYSICS UPDATE LOOP
// ==========================================

function updateGame() {
    if (gameState !== 'playing') return;

    let dx = 0;
    let dy = 0;
    player.isMoving = false;

    // Track Navigation Keys
    if (keys['KeyW'] || keys['ArrowUp']) { dy = -1; player.lastDirection = 'up'; }
    if (keys['KeyS'] || keys['ArrowDown']) { dy = 1; player.lastDirection = 'down'; }
    if (keys['KeyA'] || keys['ArrowLeft']) { dx = -1; player.lastDirection = 'left'; }
    if (keys['KeyD'] || keys['ArrowRight']) { dx = 1; player.lastDirection = 'right'; }

    if (dx !== 0 || dy !== 0) {
        player.isMoving = true;
        let length = Math.sqrt(dx * dx + dy * dy);
        let moveX = (dx / length) * player.speed;
        let moveY = (dy / length) * player.speed;

        // Wall Collision Swept Detection X
        let nextPlayerX = { x: player.x + moveX, y: player.y, width: player.width, height: player.height };
        if (!isSolidTile(nextPlayerX.x, nextPlayerX.y) && 
            !isSolidTile(nextPlayerX.x + nextPlayerX.width, nextPlayerX.y) &&
            !isSolidTile(nextPlayerX.x, nextPlayerX.y + nextPlayerX.height) &&
            !isSolidTile(nextPlayerX.x + nextPlayerX.width, nextPlayerX.y + nextPlayerX.height)) {
            player.x += moveX;
        }
        
        // Wall Collision Swept Detection Y
        let nextPlayerY = { x: player.x, y: player.y + moveY, width: player.width, height: player.height };
        if (!isSolidTile(nextPlayerY.x, nextPlayerY.y) && 
            !isSolidTile(nextPlayerY.x + nextPlayerY.width, nextPlayerY.y) &&
            !isSolidTile(nextPlayerY.x, nextPlayerY.y + nextPlayerY.height) &&
            !isSolidTile(nextPlayerY.x + nextPlayerY.width, nextPlayerY.y + nextPlayerY.height)) {
            player.y += moveY;
        }
    }

    if (player.attackCooldown > 0) player.attackCooldown--;

    // Process Enemy AI & Attack Resolutions
    updateEnemiesAndCombat();

    // Process Dropped Item Pickups
    updateItemPickups();

    // Animate Visual Combat Particles
    for (let i = particles.length - 1; i >= 0; i--) {
        let p = particles[i];
        p.y += p.vy;
        p.life--;
        p.alpha = p.life / 45;
        if (p.life <= 0) particles.splice(i, 1);
    }
}
// ==========================================
// DROP 2: AI, COMBAT, AND LOOT LOGIC
// ==========================================

function updateEnemiesAndCombat() {
    for (let i = enemies.length - 1; i >= 0; i--) {
        let e = enemies[i];
        if (e.hurtTimer > 0) e.hurtTimer--;

        let distToPlayer = Math.hypot((player.x + player.width/2) - (e.x + e.size/2), (player.y + player.height/2) - (e.y + e.size/2));

        if (distToPlayer < 140) {
            // Aggressive Homing
            let ex = (player.x + player.width/2) - (e.x + e.size/2);
            let ey = (player.y + player.height/2) - (e.y + e.size/2);
            let len = Math.hypot(ex, ey);
            
            if (len > 5) {
                let mx = (ex / len) * 1.5;
                let my = (ey / len) * 1.5;
                if (!isSolidTile(e.x + mx, e.y + my) && !isSolidTile(e.x + e.size + mx, e.y + e.size + my)) {
                    e.x += mx;
                    e.y += my;
                }
            }
        } else {
            // Idle Wander
            e.wanderTimer--;
            if (e.wanderTimer <= 0) {
                e.wanderTimer = Math.random() * 120 + 60;
                e.targetX = e.x + (Math.random() * 60 - 30);
                e.targetY = e.y + (Math.random() * 60 - 30);
            }

            let wx = e.targetX - e.x;
            let wy = e.targetY - e.y;
            let wLen = Math.hypot(wx, wy);
            if (wLen > 2) {
                e.x += (wx / wLen) * 0.6;
                e.y += (wy / wLen) * 0.6;
            }
        }

        // Hitbox Collision Check
        let playerBounds = { x: player.x, y: player.y, width: player.width, height: player.height };
        let enemyBounds = { x: e.x, y: e.y, width: e.size, height: e.size };

        if (checkCollision(playerBounds, enemyBounds) && player.attackCooldown <= 0) {
            e.hp -= player.attackDmg;
            e.hurtTimer = 10;
            player.attackCooldown = 25; 
            createDamageParticle(e.x + e.size/2, e.y, player.attackDmg, '#ffdd6b');
            
            player.hp -= e.dmg;
            createDamageParticle(player.x + player.width/2, player.y, e.dmg, '#ff4d4d');
            logMessage(`You hit ${e.name} for ${player.attackDmg} dmg!`, 'combat');

            if (e.hp <= 0) {
                logMessage(`Defeated ${e.name}! Gained +${e.xpValue} EXP, +$${e.goldValue}.`, 'loot');
                items.push({ x: e.x + e.size/4, y: e.y + e.size/4, gold: e.goldValue });
                player.xp += e.xpValue;
                
                if (player.xp >= player.maxXp) {
                    player.level++;
                    player.xp -= player.maxXp;
                    player.maxXp = Math.floor(player.maxXp * 1.4);
                    player.maxHp += 15;
                    player.hp = player.maxHp;
                    player.attackDmg += 4;
                    logMessage(`MERGE SUCCESS! You reached Level ${player.level}!`, 'system');
                }
                enemies.splice(i, 1);
                updateUIElements();
                continue;
            }

            if (player.hp <= 0) {
                player.hp = 0;
                gameState = 'dead';
                document.getElementById('death-screen').classList.remove('hidden');
            }
            updateUIElements();
        }
    }
}

function updateItemPickups() {
    for (let i = items.length - 1; i >= 0; i--) {
        let it = items[i];
        let distToItem = Math.hypot((player.x + player.width/2) - it.x, (player.y + player.height/2) - it.y);
        if (distToItem < 24) {
            player.gold += it.gold;
            logMessage(`Committed $${it.gold} gold pieces.`, 'loot');
            items.splice(i, 1);
            updateUIElements();
        }
    }
}
// ==========================================
// DROP 3: RENDERING SCENE AND GLOBAL LOOP BINDINGS
// ==========================================

function updateUIElements() {
    document.getElementById('level-display').innerText = `LV ${player.level}`;
    document.getElementById('gold-display').innerText = `$ ${player.gold}`;
    document.getElementById('hp-text').innerText = `${player.hp} / ${player.maxHp}`;
    document.getElementById('hp-fill').style.width = `${(player.hp / player.maxHp) * 100}%`;
    document.getElementById('xp-text').innerText = `${player.xp} / ${player.maxXp}`;
    document.getElementById('xp-fill').style.width = `${(player.xp / player.maxXp) * 100}%`;
}

function renderScene() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    let cameraX = player.x + player.width / 2 - canvas.width / 2;
    let cameraY = player.y + player.height / 2 - canvas.height / 2;

    if (cameraX < 0) cameraX = 0;
    if (cameraY < 0) cameraY = 0;
    if (cameraX > WORLD_WIDTH - canvas.width) cameraX = WORLD_WIDTH - canvas.width;
    if (cameraY > WORLD_HEIGHT - canvas.height) cameraY = WORLD_HEIGHT - canvas.height;

    ctx.save();
    ctx.translate(-cameraX, -cameraY);

    let startTileX = Math.floor(cameraX / TILE_SIZE);
    let endTileX = Math.ceil((cameraX + canvas.width) / TILE_SIZE);
    let startTileY = Math.floor(cameraY / TILE_SIZE);
    let endTileY = Math.ceil((cameraY + canvas.height) / TILE_SIZE);

    for (let y = startTileY; y < endTileY; y++) {
        for (let x = startTileX; x < endTileX; x++) {
            if (x >= 0 && x < MAP_TILES_X && y >= 0 && y < MAP_TILES_Y) {
                let type = worldMap[y][x];
                let screenX = x * TILE_SIZE;
                let screenY = y * TILE_SIZE;

                if (type === 1) {
                    ctx.fillStyle = '#221936';
                    ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE);
                    ctx.strokeStyle = '#3d2e6d';
                    ctx.strokeRect(screenX, screenY, TILE_SIZE, TILE_SIZE);
                } else {
                    ctx.fillStyle = '#1c1830';
                    ctx.fillRect(screenX, screenY, TILE_SIZE, TILE_SIZE);
                    if (type === 2) {
                        ctx.fillStyle = '#25203b';
                        ctx.fillRect(screenX + 4, screenY + 4, TILE_SIZE - 8, TILE_SIZE - 8);
                    } else if (type === 3) {
                        ctx.fillStyle = '#dc76ff';
                        ctx.fillRect(screenX + 12, screenY + 12, 6, 6);
                    } else if (type === 4) {
                        ctx.fillStyle = '#3a2d59';
                        ctx.fillRect(screenX + 6, screenY + 6, TILE_SIZE - 12, TILE_SIZE - 12);
                    }
                }
            }
        }
    }

    items.forEach(it => {
        ctx.fillStyle = '#ffd700';
        ctx.beginPath();
        ctx.arc(it.x, it.y, 6, 0, Math.PI * 2);
        ctx.fill();
    });

    enemies.forEach(e => {
        ctx.fillStyle = e.hurtTimer > 0 ? '#ffffff' : e.color;
        ctx.fillRect(e.x, e.y, e.size, e.size);
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        ctx.fillRect(e.x - 2, e.y - 12, e.size + 4, 4);
        ctx.fillStyle = '#ff4d4d';
        ctx.fillRect(e.x - 2, e.y - 12, (e.hp / e.maxHp) * (e.size + 4), 4);
    });

    ctx.fillStyle = '#9b76ff';
    ctx.fillRect(player.x, player.y, player.width, player.height);

    ctx.fillStyle = '#ffb84d';
    let swingOffset = (player.attackCooldown > 12) ? 8 : 0;
    if (player.lastDirection === 'right') ctx.fillRect(player.x + player.width + swingOffset, player.y + player.height/2 - 3, 8, 6);
    else if (player.lastDirection === 'left') ctx.fillRect(player.x - 8 - swingOffset, player.y + player.height/2 - 3, 8, 6);
    else if (player.lastDirection === 'up') ctx.fillRect(player.x + player.width/2 - 3, player.y - 8 - swingOffset, 6, 8);
    else if (player.lastDirection === 'down') ctx.fillRect(player.x + player.width/2 - 3, player.y + player.height + swingOffset, 6, 8);

    particles.forEach(p => {
        ctx.fillStyle = `rgba(${p.color === '#ffdd6b' ? '255,221,107' : '255,77,77'}, ${p.alpha})`;
        ctx.font = 'bold 12px Courier New';
        ctx.fillText(p.text, p.x, p.y);
    });

    ctx.restore();
}

function gameLoop() {
    updateGame();
    renderScene();
    requestAnimationFrame(gameLoop);
}

window.addEventListener('keydown', e => { keys[e.code] = true; });
window.addEventListener('keyup', e => { keys[e.code] = false; });

document.getElementById('start-btn').addEventListener('click', () => {
    document.getElementById('start-screen').classList.add('hidden');
    gameState = 'playing';
    logMessage("Entered GithubQuest. Debug the world!", 'system');
});

document.getElementById('respawn-btn').addEventListener('click', () => {
    document.getElementById('death-screen').classList.add('hidden');
    player.x = WORLD_WIDTH / 2;
    player.y = WORLD_HEIGHT / 2;
    player.hp = player.maxHp;
    gameState = 'playing';
    spawnEnemies();
    updateUIElements();
    logMessage("Patch deployed. Re-entering baseline vector.", 'system');
});

generateMapGrid();
spawnEnemies();
updateUIElements();
requestAnimationFrame(gameLoop);

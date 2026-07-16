// Game configuration
const CONFIG = {
    CHUNK_SIZE: 16,
    WORLD_HEIGHT: 256,
    RENDER_DISTANCE: 10,
    BLOCK_SIZE: 1
};

// Block types
const BLOCK_TYPES = {
    AIR: 0,
    STONE: 1,
    DIRT: 2,
    GRASS: 3,
    SAND: 4,
    WOOD: 5,
    LEAVES: 6,
    WATER: 7,
    LAVA: 8
};

// Block properties
const BLOCK_PROPS = {
    [BLOCK_TYPES.STONE]: { color: 0x808080, material: 'standard' },
    [BLOCK_TYPES.DIRT]: { color: 0x8B7355, material: 'standard' },
    [BLOCK_TYPES.GRASS]: { color: 0x7CB342, material: 'standard' },
    [BLOCK_TYPES.SAND]: { color: 0xF4D03F, material: 'standard' },
    [BLOCK_TYPES.WOOD]: { color: 0x6D4C41, material: 'standard' },
    [BLOCK_TYPES.LEAVES]: { color: 0x558B2F, material: 'standard' },
    [BLOCK_TYPES.WATER]: { color: 0x2196F3, material: 'transparent', opacity: 0.6 },
    [BLOCK_TYPES.LAVA]: { color: 0xFF6F00, material: 'transparent', opacity: 0.8 }
};

// Game state
const gameState = {
    world: new Map(),
    chunks: new Map(),
    selectedBlock: BLOCK_TYPES.DIRT,
    paused: false,
    lastBlockBreak: 0,
    lastBlockPlace: 0,
    blockBreakDelay: 200,
    blockPlaceDelay: 200
};

// Three.js setup
let scene, camera, renderer;
let chunkMeshes = new Map();
let raycaster, mouse;

// Player setup
let player = {
    position: new THREE.Vector3(0, 80, 0),
    velocity: new THREE.Vector3(0, 0, 0),
    onGround: false,
    speed: 0.15,
    jumpForce: 0.5,
    gravity: 0.02,
    yaw: 0,
    pitch: 0
};

const keys = {};
let frameCount = 0;
let lastTime = Date.now();

function init() {
    // Scene setup
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87CEEB);
    scene.fog = new THREE.Fog(0x87CEEB, 500, 1000);

    // Camera setup
    camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.copy(player.position);

    // Renderer setup
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    document.body.appendChild(renderer.domElement);

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.6);
    directionalLight.position.set(100, 100, 100);
    directionalLight.castShadow = true;
    directionalLight.shadow.mapSize.width = 2048;
    directionalLight.shadow.mapSize.height = 2048;
    directionalLight.shadow.camera.far = 500;
    directionalLight.shadow.camera.left = -250;
    directionalLight.shadow.camera.right = 250;
    directionalLight.shadow.camera.top = 250;
    directionalLight.shadow.camera.bottom = -250;
    scene.add(directionalLight);

    // Raycaster for block selection
    raycaster = new THREE.Raycaster();
    mouse = new THREE.Vector2();

    // Generate initial world
    generateWorld();

    // Event listeners
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('click', onMouseClick);
    document.addEventListener('contextmenu', onRightClick);
    document.addEventListener('wheel', onScroll);
    window.addEventListener('resize', onWindowResize);

    // Lock pointer
    document.addEventListener('click', () => {
        document.body.requestPointerLock = document.body.requestPointerLock || document.body.mozRequestPointerLock;
        document.body.requestPointerLock();
    });

    // Start game loop
    animate();
}

function generateWorld() {
    // Generate initial chunks
    for (let x = -CONFIG.RENDER_DISTANCE; x <= CONFIG.RENDER_DISTANCE; x++) {
        for (let z = -CONFIG.RENDER_DISTANCE; z <= CONFIG.RENDER_DISTANCE; z++) {
            const key = `${x},${z}`;
            if (!gameState.chunks.has(key)) {
                generateChunk(x, z);
                createChunkMesh(x, z);
            }
        }
    }
}

function generateChunk(chunkX, chunkZ) {
    const chunk = new Uint8Array(CONFIG.CHUNK_SIZE * CONFIG.CHUNK_SIZE * CONFIG.WORLD_HEIGHT);
    
    for (let x = 0; x < CONFIG.CHUNK_SIZE; x++) {
        for (let z = 0; z < CONFIG.CHUNK_SIZE; z++) {
            const worldX = chunkX * CONFIG.CHUNK_SIZE + x;
            const worldZ = chunkZ * CONFIG.CHUNK_SIZE + z;
            
            // Better terrain generation - higher mountains
            const height = Math.floor(50 + Math.sin(worldX * 0.05) * 15 + Math.cos(worldZ * 0.05) * 15 + Math.sin(worldX * 0.02) * 20);
            
            for (let y = 0; y < CONFIG.WORLD_HEIGHT; y++) {
                const index = x + z * CONFIG.CHUNK_SIZE + y * CONFIG.CHUNK_SIZE * CONFIG.CHUNK_SIZE;
                
                if (y === 0) {
                    chunk[index] = BLOCK_TYPES.STONE;
                } else if (y < height - 5) {
                    chunk[index] = BLOCK_TYPES.STONE;
                } else if (y < height - 1) {
                    chunk[index] = BLOCK_TYPES.DIRT;
                } else if (y === height - 1 || y === height) {
                    chunk[index] = BLOCK_TYPES.GRASS;
                }
            }
        }
    }
    
    gameState.chunks.set(`${chunkX},${chunkZ}`, chunk);
}

function createChunkMesh(chunkX, chunkZ) {
    const key = `${chunkX},${chunkZ}`;
    const chunk = gameState.chunks.get(key);
    
    if (!chunk) return;
    
    const geometry = new THREE.BufferGeometry();
    const vertices = [];
    const colors = [];
    const indices = [];
    let indexOffset = 0;

    for (let x = 0; x < CONFIG.CHUNK_SIZE; x++) {
        for (let z = 0; z < CONFIG.CHUNK_SIZE; z++) {
            for (let y = 0; y < CONFIG.WORLD_HEIGHT; y++) {
                const index = x + z * CONFIG.CHUNK_SIZE + y * CONFIG.CHUNK_SIZE * CONFIG.CHUNK_SIZE;
                const blockType = chunk[index];
                
                if (blockType === BLOCK_TYPES.AIR) continue;
                
                const worldX = chunkX * CONFIG.CHUNK_SIZE + x;
                const worldZ = chunkZ * CONFIG.CHUNK_SIZE + z;
                
                const color = BLOCK_PROPS[blockType].color;
                const r = (color >> 16) & 255;
                const g = (color >> 8) & 255;
                const b = color & 255;
                
                // Add cube vertices and faces (simplified - only visible faces)
                addBlockCube(vertices, colors, indices, indexOffset, worldX, y, worldZ, r, g, b, blockType, chunk, x, z);
                indexOffset = vertices.length / 3;
            }
        }
    }

    if (vertices.length > 0) {
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertices), 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(colors), 3, true));
        geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));

        const material = new THREE.MeshPhongMaterial({
            vertexColors: true,
            side: THREE.FrontSide,
            flatShading: false
        });

        const mesh = new THREE.Mesh(geometry, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
        chunkMeshes.set(key, mesh);
    }
}

function addBlockCube(vertices, colors, indices, indexOffset, x, y, z, r, g, b, blockType, chunk, chunkLocalX, chunkLocalZ) {
    const size = CONFIG.BLOCK_SIZE / 2;
    
    // Check if neighbors exist (simple occlusion culling)
    const hasNeighbor = (dx, dy, dz) => {
        const nx = chunkLocalX + dx;
        const nz = chunkLocalZ + dz;
        if (nx < 0 || nx >= CONFIG.CHUNK_SIZE || nz < 0 || nz >= CONFIG.CHUNK_SIZE) return false;
        if (y + dy < 0 || y + dy >= CONFIG.WORLD_HEIGHT) return dy < 0;
        
        const neighborIndex = nx + nz * CONFIG.CHUNK_SIZE + (y + dy) * CONFIG.CHUNK_SIZE * CONFIG.CHUNK_SIZE;
        return chunk[neighborIndex] !== BLOCK_TYPES.AIR;
    };
    
    const baseVertices = [
        [-size, -size, -size],
        [size, -size, -size],
        [size, size, -size],
        [-size, size, -size],
        [-size, -size, size],
        [size, -size, size],
        [size, size, size],
        [-size, size, size],
    ];
    
    // Add vertices for this block
    for (let v of baseVertices) {
        vertices.push(x + v[0], y + v[1], z + v[2]);
        colors.push(r, g, b);
    }
    
    // Front face
    if (!hasNeighbor(0, 0, -1)) {
        indices.push(indexOffset + 0, indexOffset + 1, indexOffset + 2);
        indices.push(indexOffset + 0, indexOffset + 2, indexOffset + 3);
    }
    // Back face
    if (!hasNeighbor(0, 0, 1)) {
        indices.push(indexOffset + 6, indexOffset + 5, indexOffset + 4);
        indices.push(indexOffset + 7, indexOffset + 6, indexOffset + 4);
    }
    // Top face
    if (!hasNeighbor(0, 1, 0)) {
        indices.push(indexOffset + 3, indexOffset + 2, indexOffset + 6);
        indices.push(indexOffset + 3, indexOffset + 6, indexOffset + 7);
    }
    // Bottom face
    if (!hasNeighbor(0, -1, 0)) {
        indices.push(indexOffset + 4, indexOffset + 5, indexOffset + 1);
        indices.push(indexOffset + 4, indexOffset + 1, indexOffset + 0);
    }
    // Right face
    if (!hasNeighbor(1, 0, 0)) {
        indices.push(indexOffset + 1, indexOffset + 5, indexOffset + 6);
        indices.push(indexOffset + 1, indexOffset + 6, indexOffset + 2);
    }
    // Left face
    if (!hasNeighbor(-1, 0, 0)) {
        indices.push(indexOffset + 4, indexOffset + 0, indexOffset + 3);
        indices.push(indexOffset + 4, indexOffset + 3, indexOffset + 7);
    }
}

function getBlock(x, y, z) {
    const chunkX = Math.floor(x / CONFIG.CHUNK_SIZE);
    const chunkZ = Math.floor(z / CONFIG.CHUNK_SIZE);
    const localX = ((x % CONFIG.CHUNK_SIZE) + CONFIG.CHUNK_SIZE) % CONFIG.CHUNK_SIZE;
    const localZ = ((z % CONFIG.CHUNK_SIZE) + CONFIG.CHUNK_SIZE) % CONFIG.CHUNK_SIZE;
    
    const key = `${chunkX},${chunkZ}`;
    const chunk = gameState.chunks.get(key);
    
    if (!chunk) return BLOCK_TYPES.AIR;
    if (y < 0 || y >= CONFIG.WORLD_HEIGHT) return BLOCK_TYPES.AIR;
    
    const index = localX + localZ * CONFIG.CHUNK_SIZE + y * CONFIG.CHUNK_SIZE * CONFIG.CHUNK_SIZE;
    return chunk[index];
}

function setBlock(x, y, z, blockType) {
    const chunkX = Math.floor(x / CONFIG.CHUNK_SIZE);
    const chunkZ = Math.floor(z / CONFIG.CHUNK_SIZE);
    const localX = ((x % CONFIG.CHUNK_SIZE) + CONFIG.CHUNK_SIZE) % CONFIG.CHUNK_SIZE;
    const localZ = ((z % CONFIG.CHUNK_SIZE) + CONFIG.CHUNK_SIZE) % CONFIG.CHUNK_SIZE;
    
    const key = `${chunkX},${chunkZ}`;
    const chunk = gameState.chunks.get(key);
    
    if (!chunk) return;
    if (y < 0 || y >= CONFIG.WORLD_HEIGHT) return;
    
    const index = localX + localZ * CONFIG.CHUNK_SIZE + y * CONFIG.CHUNK_SIZE * CONFIG.CHUNK_SIZE;
    chunk[index] = blockType;
    
    // Update mesh
    if (chunkMeshes.has(key)) {
        scene.remove(chunkMeshes.get(key));
        chunkMeshes.delete(key);
    }
    createChunkMesh(chunkX, chunkZ);
}

function updatePlayer() {
    if (gameState.paused) return;

    // Movement
    const moveDir = new THREE.Vector3();
    if (keys['w'] || keys['W']) moveDir.z -= 1;
    if (keys['s'] || keys['S']) moveDir.z += 1;
    if (keys['a'] || keys['A']) moveDir.x -= 1;
    if (keys['d'] || keys['D']) moveDir.x += 1;
    
    if (moveDir.length() > 0) {
        moveDir.normalize();
        
        // Rotate movement based on camera direction
        const rotation = new THREE.Matrix4().makeRotationY(player.yaw);
        moveDir.applyMatrix4(rotation);
        
        player.velocity.x += moveDir.x * player.speed;
        player.velocity.z += moveDir.z * player.speed;
    }
    
    // Friction
    player.velocity.x *= 0.85;
    player.velocity.z *= 0.85;
    
    // Gravity
    player.velocity.y -= player.gravity;
    
    // Jump
    if ((keys[' '] || keys['Spacebar']) && player.onGround) {
        player.velocity.y = player.jumpForce;
        player.onGround = false;
    }
    
    // Update position
    player.position.add(player.velocity);
    
    // Collision detection (simple)
    const checkBlockCollision = (pos, offset) => {
        const checkPos = pos.clone().add(offset);
        const bx = Math.floor(checkPos.x);
        const by = Math.floor(checkPos.y);
        const bz = Math.floor(checkPos.z);
        
        return getBlock(bx, by, bz) !== BLOCK_TYPES.AIR;
    };
    
    // Check ground collision
    player.onGround = checkBlockCollision(player.position, new THREE.Vector3(0, -0.5, 0));
    
    // Keep player in bounds
    if (player.position.y < 0) {
        player.position.y = 64;
        player.velocity.y = 0;
    }
    if (player.position.y > CONFIG.WORLD_HEIGHT) {
        player.position.y = CONFIG.WORLD_HEIGHT - 1;
        player.velocity.y = 0;
    }
    
    // Update camera
    camera.position.copy(player.position);
    camera.position.y += 1.6; // Eye height
}

function onKeyDown(e) {
    keys[e.key] = true;
    
    if (e.key === 'p' || e.key === 'P') {
        gameState.paused = !gameState.paused;
    }
    
    // Number keys for block selection
    const num = parseInt(e.key);
    if (num >= 1 && num <= 8) {
        const blockTypes = [BLOCK_TYPES.DIRT, BLOCK_TYPES.STONE, BLOCK_TYPES.GRASS, BLOCK_TYPES.SAND, 
                           BLOCK_TYPES.WOOD, BLOCK_TYPES.LEAVES, BLOCK_TYPES.WATER, BLOCK_TYPES.LAVA];
        gameState.selectedBlock = blockTypes[num - 1];
        updateInventoryDisplay();
    }
}

function onKeyUp(e) {
    keys[e.key] = false;
}

function onMouseMove(e) {
    if (document.pointerLockElement === document.body) {
        player.yaw -= e.movementX * 0.01;
        player.pitch -= e.movementY * 0.01;
        
        // Clamp pitch
        player.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, player.pitch));
        
        // Update camera rotation
        camera.rotation.order = 'YXZ';
        camera.rotation.y = player.yaw;
        camera.rotation.x = player.pitch;
    }
}

function onMouseClick(e) {
    if (gameState.paused || Date.now() - gameState.lastBlockBreak < gameState.blockBreakDelay) return;
    
    // Raycast from camera
    camera.getWorldDirection(raycaster.ray.direction);
    raycaster.ray.origin.copy(camera.position);
    
    const intersects = raycaster.intersectObjects(scene.children);
    
    if (intersects.length > 0) {
        const point = intersects[0].point;
        const blockX = Math.floor(point.x);
        const blockY = Math.floor(point.y);
        const blockZ = Math.floor(point.z);
        
        setBlock(blockX, blockY, blockZ, BLOCK_TYPES.AIR);
        gameState.lastBlockBreak = Date.now();
    }
}

function onRightClick(e) {
    e.preventDefault();
    if (gameState.paused || Date.now() - gameState.lastBlockPlace < gameState.blockPlaceDelay) return;
    
    // Raycast from camera
    camera.getWorldDirection(raycaster.ray.direction);
    raycaster.ray.origin.copy(camera.position);
    
    const intersects = raycaster.intersectObjects(scene.children);
    
    if (intersects.length > 0) {
        const point = intersects[0].point;
        const normal = intersects[0].face.normal;
        
        const blockX = Math.floor(point.x + normal.x * 0.5);
        const blockY = Math.floor(point.y + normal.y * 0.5);
        const blockZ = Math.floor(point.z + normal.z * 0.5);
        
        setBlock(blockX, blockY, blockZ, gameState.selectedBlock);
        gameState.lastBlockPlace = Date.now();
    }
}

function onScroll(e) {
    e.preventDefault();
    // Can use for hotbar scrolling if needed
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

function updateInventoryDisplay() {
    const slots = document.querySelectorAll('.inventory-slot');
    slots.forEach(slot => {
        if (parseInt(slot.dataset.block) === gameState.selectedBlock) {
            slot.classList.add('active');
        } else {
            slot.classList.remove('active');
        }
    });
}

function updateUI() {
    frameCount++;
    const now = Date.now();
    if (now - lastTime >= 1000) {
        document.getElementById('fps').textContent = frameCount;
        frameCount = 0;
        lastTime = now;
    }
    
    const pos = player.position;
    document.getElementById('pos').textContent = 
        `${Math.floor(pos.x)}, ${Math.floor(pos.y)}, ${Math.floor(pos.z)}`;
}

function animate() {
    requestAnimationFrame(animate);
    
    updatePlayer();
    updateUI();
    
    renderer.render(scene, camera);
}

// Start the game
init();

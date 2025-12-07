import { Component, ChangeDetectionStrategy, signal, viewChild, ElementRef, afterNextRender, OnDestroy, ChangeDetectorRef, inject } from '@angular/core';

// This makes the Three.js library available in the component.
declare const THREE: any;

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
})
export class AppComponent implements OnDestroy {
  // Signals for managing game state reactively in the template.
  isGameOver = signal<boolean>(false);
  gameStarted = signal<boolean>(false);
  isPaused = signal<boolean>(false);
  survivalTime = signal<number>(0);

  // Difficulty settings
  difficulty = signal<'easy' | 'medium' | 'hard'>('medium');

  // Get a reference to the canvas element from the template.
  canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  private cdr = inject(ChangeDetectorRef);

  // Three.js scene objects
  private scene: any;
  private camera: any;
  private renderer: any;
  private spaceship: any;
  private sun: any;
  private asteroids: any[] = [];
  private projectiles: any[] = [];
  private stars: any;

  // Game mechanics variables
  private moveSpeed = 0.2;
  private forwardSpeed = 0.2;
  private projectileSpeed = 1.5;
  private keysPressed: { [key: string]: boolean } = {};
  private animationFrameId: number | null = null;
  private startTime: number = 0;
  private asteroidSpawnInterval: any;
  private asteroidSpawnIntervalTime = 1000;
  private lastShotTime = 0;
  private shootCooldown = 200; // milliseconds

  // Camera control variables
  private cameraRadius = 30;
  private cameraTheta = 0;
  private cameraPhi = Math.PI / 3; // Start looking slightly down
  private isDragging = false;
  private previousMousePosition = { x: 0, y: 0 };

  constructor() {
    // `afterNextRender` is a zoneless-friendly hook for browser-specific initializations.
    afterNextRender(() => {
      this.initThree();
      this.setupEventListeners();
      this.animate();
    });
  }

  ngOnDestroy(): void {
    // Cleanup resources when the component is destroyed.
    this.stopGame();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onWindowResize);
    window.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mousemove', this.onMouseMove);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('contextmenu', this.onContextMenu);
    if (this.renderer) {
      this.renderer.dispose();
    }
  }

  private initThree(): void {
    const canvasEl = this.canvas().nativeElement;

    // 1. Scene: The container for all 3D objects.
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x000000, 0.008);

    // 2. Camera: The viewpoint from which we see the scene.
    this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    this.camera.position.z = 30;

    // 3. Renderer: Renders the scene onto the canvas.
    this.renderer = new THREE.WebGLRenderer({ canvas: canvasEl, antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(window.devicePixelRatio);

    // 4. Lighting: Illuminate the scene.
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8); // Strong ambient light
    this.scene.add(ambientLight);

    const sunLight = new THREE.PointLight(0xffddaa, 2.5, 2000);
    sunLight.position.set(-200, 50, -500);
    this.scene.add(sunLight);

    // 5. Create Game Objects
    this.createSpaceship();
    this.createSun();
    this.createStars();
  }

  private createSpaceship(): void {
    this.spaceship = new THREE.Group();

    // Simple Cone Spaceship
    const geometry = new THREE.ConeGeometry(1, 4, 32);
    const material = new THREE.MeshStandardMaterial({ color: 0x00ff00, metalness: 0.5, roughness: 0.5 });
    const cone = new THREE.Mesh(geometry, material);

    // Rotate cone to point forward (negative Z)
    cone.rotation.x = -Math.PI / 2;

    this.spaceship.add(cone);

    // Add engine glow
    const engineGeometry = new THREE.ConeGeometry(0.5, 1, 32);
    const engineMaterial = new THREE.MeshBasicMaterial({ color: 0xffaa00 });
    const engine = new THREE.Mesh(engineGeometry, engineMaterial);
    engine.position.z = 2;
    engine.rotation.x = Math.PI / 2;
    this.spaceship.add(engine);

    // Add a point light attached to the spaceship
    const shipLight = new THREE.PointLight(0xffffff, 1, 20);
    shipLight.position.set(0, 2, 0);
    this.spaceship.add(shipLight);

    this.spaceship.position.z = 20;
    this.scene.add(this.spaceship);
  }

  private createSun(): void {
    // A large, glowing sphere for the sun.
    const geometry = new THREE.SphereGeometry(100, 32, 32);
    const material = new THREE.MeshBasicMaterial({ color: 0xffcc33, map: this.createSunTexture() });
    this.sun = new THREE.Mesh(geometry, material);
    this.sun.position.set(-250, 70, -600);
    this.scene.add(this.sun);
  }

  private createSunTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext('2d')!;
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255, 220, 150, 1)');
    gradient.addColorStop(0.4, 'rgba(255, 180, 80, 1)');
    gradient.addColorStop(1, 'rgba(255, 150, 0, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(canvas);
  }

  private createStars(): void {
    // A particle system for the starfield background.
    const starGeometry = new THREE.BufferGeometry();
    const starVertices = [];
    for (let i = 0; i < 10000; i++) {
      const x = (Math.random() - 0.5) * 2000;
      const y = (Math.random() - 0.5) * 2000;
      const z = (Math.random() - 0.5) * 2000;
      starVertices.push(x, y, z);
    }
    starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starVertices, 3));
    const starMaterial = new THREE.PointsMaterial({ color: 0xffffff, size: 0.7 });
    this.stars = new THREE.Points(starGeometry, starMaterial);
    this.scene.add(this.stars);
  }

  private createAsteroid(): void {
    // Irregular sphere for asteroids with variable size.
    // Radius between 1 and 4
    const radius = Math.random() * 3 + 1;
    const geometry = new THREE.SphereGeometry(radius, 12, 12);

    // Deform vertices to make it look irregular
    const positionAttribute = geometry.getAttribute('position');
    for (let i = 0; i < positionAttribute.count; i++) {
      const vertex = new THREE.Vector3().fromBufferAttribute(positionAttribute, i);
      vertex.normalize().multiplyScalar(radius + Math.random() * 0.5);
      positionAttribute.setXYZ(i, vertex.x, vertex.y, vertex.z);
    }
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({ color: 0x888888, metalness: 0.2, roughness: 0.8 });
    const asteroid = new THREE.Mesh(geometry, material);

    // Set HP based on size (radius)
    // Larger asteroids have more HP.
    asteroid.userData = {
      hp: Math.floor(radius),
      maxHp: Math.floor(radius)
    };

    // Position asteroids randomly in front of the camera.
    asteroid.position.set(
      (Math.random() - 0.5) * 80,
      (Math.random() - 0.5) * 80,
      this.camera.position.z - 200 - Math.random() * 200
    );
    asteroid.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);

    this.asteroids.push(asteroid);
    this.scene.add(asteroid);
  }

  private fireProjectile(): void {
    // Fire a projectile from the spaceship if cooldown has passed.
    const now = Date.now();
    if (now - this.lastShotTime < this.shootCooldown) {
      return; // Cooldown active
    }
    this.lastShotTime = now;

    const geometry = new THREE.SphereGeometry(0.2, 8, 8);
    const material = new THREE.MeshBasicMaterial({ color: 0xff4444 });
    const projectile = new THREE.Mesh(geometry, material);

    // Start from the spaceship's nose
    projectile.position.copy(this.spaceship.position);
    projectile.position.z -= 2;

    this.projectiles.push(projectile);
    this.scene.add(projectile);
  }

  private setupEventListeners(): void {
    // Bind `this` to event handlers.
    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onWindowResize = this.onWindowResize.bind(this);
    this.onMouseDown = this.onMouseDown.bind(this);
    this.onMouseMove = this.onMouseMove.bind(this);
    this.onMouseUp = this.onMouseUp.bind(this);
    this.onWheel = this.onWheel.bind(this);
    this.onContextMenu = this.onContextMenu.bind(this);

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onWindowResize);
    window.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mousemove', this.onMouseMove);
    window.addEventListener('mouseup', this.onMouseUp);
    window.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('contextmenu', this.onContextMenu);
  }

  private onMouseDown(event: MouseEvent): void {
    if (event.button === 2) { // Right mouse button
      this.isDragging = true;
      this.previousMousePosition = { x: event.clientX, y: event.clientY };
    }
  }

  private onMouseMove(event: MouseEvent): void {
    if (this.isDragging) {
      const deltaX = event.clientX - this.previousMousePosition.x;
      const deltaY = event.clientY - this.previousMousePosition.y;

      this.cameraTheta -= deltaX * 0.01;
      this.cameraPhi -= deltaY * 0.01;

      // Clamp phi to avoid flipping
      this.cameraPhi = Math.max(0.1, Math.min(Math.PI - 0.1, this.cameraPhi));

      this.previousMousePosition = { x: event.clientX, y: event.clientY };
    }
  }

  private onMouseUp(event: MouseEvent): void {
    if (event.button === 2) {
      this.isDragging = false;
    }
  }

  private onWheel(event: WheelEvent): void {
    if (this.gameStarted() && !this.isPaused()) {
      event.preventDefault();
      this.cameraRadius += event.deltaY * 0.05;
      this.cameraRadius = Math.max(10, Math.min(100, this.cameraRadius));
    }
  }

  private onContextMenu(event: MouseEvent): void {
    event.preventDefault();
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && this.gameStarted() && !this.isGameOver()) {
      this.isPaused.update(v => !v);
    }

    this.keysPressed[event.key.toLowerCase()] = true;
    if (event.key === ' ' && !this.isGameOver() && this.gameStarted() && !this.isPaused()) {
      this.fireProjectile();
    }
  }

  private onKeyUp(event: KeyboardEvent): void {
    this.keysPressed[event.key.toLowerCase()] = false;
  }

  private onWindowResize(): void {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  setDifficulty(level: 'easy' | 'medium' | 'hard'): void {
    this.difficulty.set(level);
  }

  startGame(): void {
    this.gameStarted.set(true);
    this.isGameOver.set(false);
    this.isPaused.set(false);
    this.survivalTime.set(0);
    this.startTime = Date.now();

    // Apply difficulty settings
    switch (this.difficulty()) {
      case 'easy':
        this.forwardSpeed = 0.1;
        this.moveSpeed = 0.15;
        this.asteroidSpawnIntervalTime = 1500;
        break;
      case 'medium':
        this.forwardSpeed = 0.2;
        this.moveSpeed = 0.2;
        this.asteroidSpawnIntervalTime = 1000;
        break;
      case 'hard':
        this.forwardSpeed = 0.4;
        this.moveSpeed = 0.3;
        this.asteroidSpawnIntervalTime = 600;
        break;
    }

    // Reset spaceship position
    if (this.spaceship) {
      this.spaceship.position.set(0, 0, 20);
    }

    // Clear old game objects
    this.asteroids.forEach(a => this.scene.remove(a));
    this.asteroids = [];
    this.projectiles.forEach(p => this.scene.remove(p));
    this.projectiles = [];

    // Spawn initial asteroids
    for (let i = 0; i < 10; i++) {
      this.createAsteroid();
    }

    // Start spawning new asteroids periodically
    if (this.asteroidSpawnInterval) clearInterval(this.asteroidSpawnInterval);
    this.asteroidSpawnInterval = setInterval(() => this.createAsteroid(), this.asteroidSpawnIntervalTime);
  }

  resumeGame(): void {
    this.isPaused.set(false);
  }

  returnToMenu(): void {
    this.stopGame();
    this.gameStarted.set(false);
    this.isPaused.set(false);

    // Cleanup scene
    this.asteroids.forEach(a => this.scene.remove(a));
    this.asteroids = [];
    this.projectiles.forEach(p => this.scene.remove(p));
    this.projectiles = [];

    // Reset spaceship
    if (this.spaceship) {
      this.spaceship.position.set(0, 0, 20);
    }
  }

  restartGame(): void {
    this.stopGame();
    this.startGame();
  }

  private stopGame(): void {
    clearInterval(this.asteroidSpawnInterval);
  }

  private animate(): void {
    // Schedule the next frame.
    this.animationFrameId = requestAnimationFrame(() => this.animate());

    if (this.gameStarted() && !this.isGameOver() && !this.isPaused()) {
      // Update game state.
      this.updateSpaceshipPosition();
      this.updateAsteroids();
      this.updateProjectiles();
      this.checkCollisions();

      // Update survival time
      this.survivalTime.set((Date.now() - this.startTime) / 1000);
      this.cdr.detectChanges(); // Manually trigger change detection for the timer
    }

    // Render the scene.
    this.renderer.render(this.scene, this.camera);
  }

  private updateSpaceshipPosition(): void {
    // Spaceship controls.
    if (this.keysPressed['w']) this.spaceship.position.y += this.moveSpeed;
    if (this.keysPressed['s']) this.spaceship.position.y -= this.moveSpeed;
    if (this.keysPressed['a']) this.spaceship.position.x -= this.moveSpeed;
    if (this.keysPressed['d']) this.spaceship.position.x += this.moveSpeed;

    // Boundaries
    const boundaryX = 40;
    const boundaryY = 25;
    this.spaceship.position.x = Math.max(-boundaryX, Math.min(boundaryX, this.spaceship.position.x));
    this.spaceship.position.y = Math.max(-boundaryY, Math.min(boundaryY, this.spaceship.position.y));

    // Automatic forward movement for all objects.
    this.spaceship.position.z -= this.forwardSpeed;
    this.sun.position.z -= this.forwardSpeed;

    // Update camera position based on spherical coordinates relative to spaceship
    this.camera.position.x = this.spaceship.position.x + this.cameraRadius * Math.sin(this.cameraPhi) * Math.sin(this.cameraTheta);
    this.camera.position.y = this.spaceship.position.y + this.cameraRadius * Math.cos(this.cameraPhi);
    this.camera.position.z = this.spaceship.position.z + this.cameraRadius * Math.sin(this.cameraPhi) * Math.cos(this.cameraTheta);

    this.camera.lookAt(this.spaceship.position);
  }

  private updateAsteroids(): void {
    // Move asteroids and remove ones that are behind the camera.
    for (let i = this.asteroids.length - 1; i >= 0; i--) {
      const asteroid = this.asteroids[i];

      if (asteroid.position.z > this.camera.position.z + 50) {
        this.scene.remove(asteroid);
        this.asteroids.splice(i, 1);
      }
    }
  }

  private updateProjectiles(): void {
    // Move projectiles forward and remove them if they go off-screen.
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const projectile = this.projectiles[i];
      projectile.position.z -= this.projectileSpeed;

      if (projectile.position.z < this.camera.position.z - 250) {
        this.scene.remove(projectile);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private checkCollisions(): void {
    // 1. Check for spaceship collision with asteroids.
    const shipBox = new THREE.Box3().setFromObject(this.spaceship);
    for (const asteroid of this.asteroids) {
      const asteroidBox = new THREE.Box3().setFromObject(asteroid);
      if (shipBox.intersectsBox(asteroidBox)) {
        this.isGameOver.set(true);
        this.stopGame();
        this.cdr.detectChanges();
        return; // Game over, no need to check other collisions.
      }
    }

    // 2. Check for projectile collisions with asteroids.
    // Iterate backwards to safely remove elements during the loop.
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const projectile = this.projectiles[i];
      const projectileBox = new THREE.Box3().setFromObject(projectile);

      for (let j = this.asteroids.length - 1; j >= 0; j--) {
        const asteroid = this.asteroids[j];
        const asteroidBox = new THREE.Box3().setFromObject(asteroid);

        if (projectileBox.intersectsBox(asteroidBox)) {
          // Hit! Reduce HP.
          asteroid.userData.hp--;

          // Remove projectile.
          this.scene.remove(projectile);
          this.projectiles.splice(i, 1);

          if (asteroid.userData.hp <= 0) {
            // Destroy asteroid if HP is depleted.
            this.scene.remove(asteroid);
            this.asteroids.splice(j, 1);
          }

          // Since projectile is gone, break inner loop to check next projectile.
          break;
        }
      }
    }
  }
}
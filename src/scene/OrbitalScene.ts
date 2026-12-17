import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  CATEGORY_COLORS,
  EARTH_SCENE_RADIUS,
  geodeticToScene,
  getOrbitSamples,
  getSunDirection,
  propagateObject,
} from '../lib/orbital';
import type { PropagatedState, ScenePoint, TrackedObject } from '../types';

interface OrbitalSceneOptions {
  container: HTMLElement;
  getTime: () => number;
  onSelect: (id: string | null) => void;
}

function vectorFromPoint(point: ScenePoint): THREE.Vector3 {
  return new THREE.Vector3(point.x, point.y, point.z);
}

export class OrbitalScene {
  private readonly container: HTMLElement;
  private readonly getTime: () => number;
  private readonly onSelect: (id: string | null) => void;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly occlusionRaycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly earthMesh: THREE.Mesh;
  private readonly earthUniforms: {
    dayMap: { value: THREE.Texture };
    nightMap: { value: THREE.Texture };
    sunDirection: { value: THREE.Vector3 };
  };
  private readonly grid: THREE.LineSegments;
  private readonly selectedMarker: THREE.Sprite;
  private readonly selectedPosition = new THREE.Vector3();
  private readonly label: HTMLDivElement;
  private readonly labelName: HTMLSpanElement;
  private readonly labelDetail: HTMLSpanElement;
  private readonly tooltip: HTMLDivElement;
  private readonly resizeObserver: ResizeObserver;
  private readonly textures: THREE.Texture[] = [];
  private points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private orbitLine: THREE.Line | null = null;
  private groundLine: THREE.Line | null = null;
  private objects: TrackedObject[] = [];
  private objectsById = new Map<string, TrackedObject>();
  private visibleIds = new Set<string>();
  private selectedId: string | null = null;
  private selectedState: PropagatedState | null = null;
  private followId: string | null = null;
  private showOrbits = true;
  private animationFrame = 0;
  private lastPropagation = Number.NaN;
  private lastPathUpdate = Number.NaN;
  private lastSunUpdate = Number.NaN;
  private lastHoverCheck = 0;
  private pointerDown = { x: 0, y: 0 };
  private disposed = false;

  constructor({ container, getTime, onSelect }: OrbitalSceneOptions) {
    this.container = container;
    this.getTime = getTime;
    this.onSelect = onSelect;
    this.scene.background = new THREE.Color('#05070b');

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor('#05070b');
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.domElement.setAttribute('aria-label', 'Interactive real-time 3D map of satellites and debris orbiting Earth');
    this.container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);
    this.camera.position.set(0, 5.5, 16.5);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.055;
    this.controls.enablePan = false;
    this.controls.minDistance = 6.4;
    this.controls.maxDistance = 60;
    this.controls.rotateSpeed = 0.45;
    this.controls.zoomSpeed = 0.75;
    this.controls.autoRotateSpeed = 0.32;

    this.createStarfield();
    const earth = this.createEarth();
    this.earthMesh = earth.mesh;
    this.earthUniforms = earth.uniforms;
    this.scene.add(this.earthMesh);
    this.scene.add(this.createAtmosphere());
    this.grid = this.createGrid();
    this.scene.add(this.grid);
    this.selectedMarker = this.createSelectedMarker();
    this.scene.add(this.selectedMarker);

    this.label = document.createElement('div');
    this.label.className = 'scene-object-label';
    this.labelName = document.createElement('span');
    this.labelDetail = document.createElement('small');
    this.label.append(this.labelName, this.labelDetail);
    this.container.appendChild(this.label);

    this.tooltip = document.createElement('div');
    this.tooltip.className = 'scene-tooltip';
    this.container.appendChild(this.tooltip);

    this.raycaster.params.Points.threshold = 0.16;
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.resize();
    this.updateSun(new Date(this.getTime()));
    this.animate();
  }

  private createStarfield(): void {
    let seed = 7419;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const positions = new Float32Array(2200 * 3);
    for (let index = 0; index < 2200; index += 1) {
      const y = random() * 2 - 1;
      const angle = random() * Math.PI * 2;
      const radius = 75 + random() * 105;
      const planar = Math.sqrt(1 - y * y);
      positions[index * 3] = radius * planar * Math.cos(angle);
      positions[index * 3 + 1] = radius * y;
      positions[index * 3 + 2] = radius * planar * Math.sin(angle);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: '#9db4c4',
      size: 0.14,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      sizeAttenuation: true,
    });
    this.scene.add(new THREE.Points(geometry, material));
  }

  private createEarth(): {
    mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
    uniforms: OrbitalScene['earthUniforms'];
  } {
    const loader = new THREE.TextureLoader();
    const dayMap = loader.load('/textures/earth-day.jpg');
    const nightMap = loader.load('/textures/earth-night.jpg');
    dayMap.colorSpace = THREE.SRGBColorSpace;
    nightMap.colorSpace = THREE.SRGBColorSpace;
    dayMap.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    nightMap.anisotropy = dayMap.anisotropy;
    this.textures.push(dayMap, nightMap);

    const uniforms = {
      dayMap: { value: dayMap },
      nightMap: { value: nightMap },
      sunDirection: { value: new THREE.Vector3(1, 0, 0) },
    };
    const material = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPosition;
        void main() {
          vUv = uv;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        uniform sampler2D dayMap;
        uniform sampler2D nightMap;
        uniform vec3 sunDirection;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        varying vec3 vWorldPosition;
        void main() {
          vec3 normal = normalize(vWorldNormal);
          float sunAmount = dot(normal, normalize(sunDirection));
          float dayMix = smoothstep(-0.14, 0.24, sunAmount);
          vec3 day = texture2D(dayMap, vUv).rgb;
          vec3 night = texture2D(nightMap, vUv).rgb;
          vec3 dayLit = day * (0.16 + 0.94 * max(sunAmount, 0.0));
          vec3 nightLit = night * 1.45 + day * 0.018;
          vec3 color = mix(nightLit, dayLit, dayMix);
          vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
          float rim = pow(1.0 - max(dot(viewDirection, normal), 0.0), 3.2);
          color += vec3(0.08, 0.25, 0.42) * rim * (0.3 + 0.7 * dayMix);
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(EARTH_SCENE_RADIUS, 96, 96), material);
    return { mesh, uniforms };
  }

  private createAtmosphere(): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
    const material = new THREE.ShaderMaterial({
      vertexShader: `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPosition;
        void main() {
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldNormal;
        varying vec3 vWorldPosition;
        void main() {
          vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
          float rim = pow(1.0 - abs(dot(normalize(vWorldNormal), viewDirection)), 2.7);
          float alpha = rim * 0.48;
          gl_FragColor = vec4(vec3(0.12, 0.43, 0.82), alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    return new THREE.Mesh(new THREE.SphereGeometry(EARTH_SCENE_RADIUS * 1.045, 80, 80), material);
  }

  private createGrid(): THREE.LineSegments {
    const positions: number[] = [];
    const addPoint = (latitude: number, longitude: number) => {
      const point = vectorFromPoint(geodeticToScene(latitude, longitude, 0)).multiplyScalar(1.0025);
      positions.push(point.x, point.y, point.z);
    };
    for (let latitude = -60; latitude <= 60; latitude += 30) {
      for (let longitude = -180; longitude < 180; longitude += 3) {
        addPoint(latitude, longitude);
        addPoint(latitude, longitude + 3);
      }
    }
    for (let longitude = -180; longitude < 180; longitude += 30) {
      for (let latitude = -90; latitude < 90; latitude += 3) {
        addPoint(latitude, longitude);
        addPoint(latitude + 3, longitude);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const material = new THREE.LineBasicMaterial({
      color: '#6b9b9f',
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    });
    return new THREE.LineSegments(geometry, material);
  }

  private createSelectedMarker(): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    if (context) {
      context.strokeStyle = '#ffd800';
      context.lineWidth = 3;
      context.beginPath();
      context.arc(64, 64, 42, 0, Math.PI * 2);
      context.stroke();
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(64, 4); context.lineTo(64, 30);
      context.moveTo(64, 98); context.lineTo(64, 124);
      context.moveTo(4, 64); context.lineTo(30, 64);
      context.moveTo(98, 64); context.lineTo(124, 64);
      context.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.push(texture);
    const material = new THREE.SpriteMaterial({
      map: texture,
      color: '#ffffff',
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(0.85, 0.85, 0.85);
    sprite.visible = false;
    return sprite;
  }

  setObjects(objects: TrackedObject[]): void {
    if (this.points) {
      this.scene.remove(this.points);
      this.points.geometry.dispose();
      this.points.material.dispose();
    }

    this.objects = objects;
    this.objectsById = new Map(objects.map((object) => [object.id, object]));
    this.visibleIds = new Set(objects.map((object) => object.id));
    const positions = new Float32Array(objects.length * 3);
    const colors = new Float32Array(objects.length * 3);
    const sizes = new Float32Array(objects.length);
    const visibility = new Float32Array(objects.length).fill(1);

    objects.forEach((object, index) => {
      const color = new THREE.Color(CATEGORY_COLORS[object.category]);
      colors[index * 3] = color.r;
      colors[index * 3 + 1] = color.g;
      colors[index * 3 + 2] = color.b;
      sizes[index] = object.category === 'station' ? 6.2 : object.category === 'satellite' ? 4.1 : 3.2;
      positions[index * 3 + 1] = 10_000;
    });

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aVisible', new THREE.BufferAttribute(visibility, 1));
    const material = new THREE.ShaderMaterial({
      uniforms: { uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) } },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aVisible;
        uniform float uPixelRatio;
        varying vec3 vColor;
        void main() {
          vColor = aColor;
          vec4 movePosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * uPixelRatio * (36.0 / max(1.0, -movePosition.z)), 1.4 * uPixelRatio, 14.0 * uPixelRatio);
          gl_Position = projectionMatrix * movePosition;
          if (aVisible < 0.5) {
            gl_PointSize = 0.0;
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          }
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        void main() {
          float distanceToCenter = length(gl_PointCoord - vec2(0.5));
          if (distanceToCenter > 0.5) discard;
          float glow = smoothstep(0.5, 0.08, distanceToCenter);
          float core = smoothstep(0.2, 0.0, distanceToCenter);
          gl_FragColor = vec4(vColor * (0.8 + core * 0.75), glow);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this.updatePositions(new Date(this.getTime()));
    if (this.selectedId && !this.objectsById.has(this.selectedId)) this.setSelected(null);
    else this.rebuildSelectedPath();
  }

  setVisibleIds(ids: Set<string>): void {
    this.visibleIds = new Set(ids);
    const attribute = this.points?.geometry.getAttribute('aVisible') as THREE.BufferAttribute | undefined;
    if (!attribute) return;
    this.objects.forEach((object, index) => {
      attribute.array[index] = this.visibleIds.has(object.id) ? 1 : 0;
    });
    attribute.needsUpdate = true;
  }

  setSelected(id: string | null): void {
    this.selectedId = id;
    this.followId = null;
    this.selectedState = null;
    this.selectedMarker.visible = false;
    this.rebuildSelectedPath();
    this.updatePositions(new Date(this.getTime()));
  }

  setFollow(id: string | null): void {
    this.followId = id;
    if (!id || !this.selectedState) {
      this.controls.target.set(0, 0, 0);
      return;
    }
    const offset = this.camera.position.clone().sub(this.controls.target);
    if (offset.lengthSq() < 1) offset.set(0, 2, 8);
    offset.normalize().multiplyScalar(Math.max(4.5, this.selectedPosition.length() * 0.58));
    this.controls.target.copy(this.selectedPosition);
    this.camera.position.copy(this.selectedPosition).add(offset);
  }

  setShowOrbits(show: boolean): void {
    this.showOrbits = show;
    if (this.orbitLine) this.orbitLine.visible = show;
    if (this.groundLine) this.groundLine.visible = show;
  }

  setShowGrid(show: boolean): void {
    this.grid.visible = show;
  }

  setAutoRotate(enabled: boolean): void {
    this.controls.autoRotate = enabled;
  }

  resetView(): void {
    this.followId = null;
    this.controls.target.set(0, 0, 0);
    this.camera.position.set(0, 5.5, 16.5);
    this.controls.update();
  }

  zoomBy(factor: number): void {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const length = THREE.MathUtils.clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    offset.setLength(length);
    this.camera.position.copy(this.controls.target).add(offset);
  }

  private rebuildSelectedPath(): void {
    this.clearSelectedPath();
    this.lastPathUpdate = this.getTime();
    const object = this.selectedId ? this.objectsById.get(this.selectedId) : null;
    if (!object) return;
    const samples = getOrbitSamples(object, new Date(this.getTime()), 160);
    if (samples.length < 2) return;

    const orbitPoints = samples.map((sample) => vectorFromPoint(sample.position));
    const orbitGeometry = new THREE.BufferGeometry().setFromPoints(orbitPoints);
    const orbitMaterial = new THREE.LineBasicMaterial({
      color: CATEGORY_COLORS[object.category],
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    this.orbitLine = new THREE.Line(orbitGeometry, orbitMaterial);
    this.orbitLine.visible = this.showOrbits;
    this.scene.add(this.orbitLine);

    const groundPoints = samples.map((sample) => (
      vectorFromPoint(geodeticToScene(sample.latitude, sample.longitude, 0)).multiplyScalar(1.006)
    ));
    const groundGeometry = new THREE.BufferGeometry().setFromPoints(groundPoints);
    const groundMaterial = new THREE.LineBasicMaterial({
      color: '#ffd800',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.groundLine = new THREE.Line(groundGeometry, groundMaterial);
    this.groundLine.visible = this.showOrbits;
    this.scene.add(this.groundLine);
  }

  private clearSelectedPath(): void {
    for (const line of [this.orbitLine, this.groundLine]) {
      if (!line) continue;
      this.scene.remove(line);
      line.geometry.dispose();
      const material = line.material as THREE.Material | THREE.Material[];
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else material.dispose();
    }
    this.orbitLine = null;
    this.groundLine = null;
  }

  private updatePositions(date: Date): void {
    if (!this.points) return;
    const attribute = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const array = attribute.array as Float32Array;
    this.selectedState = null;

    this.objects.forEach((object, index) => {
      const state = propagateObject(object, date);
      if (!state) {
        array[index * 3] = 0;
        array[index * 3 + 1] = 10_000;
        array[index * 3 + 2] = 0;
        return;
      }
      array[index * 3] = state.position.x;
      array[index * 3 + 1] = state.position.y;
      array[index * 3 + 2] = state.position.z;
      if (object.id === this.selectedId) {
        this.selectedState = state;
        this.selectedPosition.copy(vectorFromPoint(state.position));
      }
    });

    attribute.needsUpdate = true;
    this.selectedMarker.visible = Boolean(this.selectedState);
    this.lastPropagation = date.getTime();
  }

  private updateSun(date: Date): void {
    this.earthUniforms.sunDirection.value.copy(vectorFromPoint(getSunDirection(date)));
    this.lastSunUpdate = date.getTime();
  }

  private updateLabel(): void {
    const object = this.selectedId ? this.objectsById.get(this.selectedId) : null;
    if (!object || !this.selectedState || !this.selectedMarker.visible || this.isOccluded(this.selectedPosition)) {
      this.label.style.display = 'none';
      return;
    }
    const projected = this.selectedPosition.clone().project(this.camera);
    if (projected.z < -1 || projected.z > 1 || Math.abs(projected.x) > 1.1 || Math.abs(projected.y) > 1.1) {
      this.label.style.display = 'none';
      return;
    }
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.label.style.display = 'flex';
    this.label.style.left = `${(projected.x * 0.5 + 0.5) * width}px`;
    this.label.style.top = `${(-projected.y * 0.5 + 0.5) * height}px`;
    this.labelName.textContent = object.name;
    this.labelDetail.textContent = `${Math.round(this.selectedState.altitude).toLocaleString()} KM  •  ${object.noradId}`;
  }

  private isOccluded(position: THREE.Vector3): boolean {
    const direction = position.clone().sub(this.camera.position);
    const distance = direction.length();
    this.occlusionRaycaster.set(this.camera.position, direction.normalize());
    const intersection = this.occlusionRaycaster.intersectObject(this.earthMesh, false)[0];
    return Boolean(intersection && intersection.distance < distance - 0.1);
  }

  private pick(event: PointerEvent): string | null {
    if (!this.points) return null;
    const rectangle = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((event.clientX - rectangle.left) / rectangle.width) * 2 - 1,
      -((event.clientY - rectangle.top) / rectangle.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const intersections = this.raycaster.intersectObject(this.points, false);
    for (const intersection of intersections) {
      const index = intersection.index;
      if (index === undefined) continue;
      const object = this.objects[index];
      if (!object || !this.visibleIds.has(object.id)) continue;
      const point = new THREE.Vector3().fromBufferAttribute(
        this.points.geometry.getAttribute('position') as THREE.BufferAttribute,
        index,
      );
      if (!this.isOccluded(point)) return object.id;
    }
    return null;
  }

  private handlePointerDown = (event: PointerEvent): void => {
    this.pointerDown = { x: event.clientX, y: event.clientY };
  };

  private handlePointerUp = (event: PointerEvent): void => {
    if (Math.hypot(event.clientX - this.pointerDown.x, event.clientY - this.pointerDown.y) > 5) return;
    this.onSelect(this.pick(event));
  };

  private handlePointerMove = (event: PointerEvent): void => {
    const now = performance.now();
    if (now - this.lastHoverCheck < 70) return;
    this.lastHoverCheck = now;
    const id = this.pick(event);
    const object = id ? this.objectsById.get(id) : null;
    const rectangle = this.container.getBoundingClientRect();
    this.renderer.domElement.style.cursor = object ? 'pointer' : 'grab';
    if (!object) {
      this.tooltip.style.display = 'none';
      return;
    }
    this.tooltip.textContent = `${object.name}  /  ${object.noradId}`;
    this.tooltip.style.display = 'block';
    this.tooltip.style.left = `${event.clientX - rectangle.left + 14}px`;
    this.tooltip.style.top = `${event.clientY - rectangle.top + 14}px`;
  };

  private handlePointerLeave = (): void => {
    this.tooltip.style.display = 'none';
  };

  private resize(): void {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private animate = (): void => {
    if (this.disposed) return;
    this.animationFrame = requestAnimationFrame(this.animate);
    const time = this.getTime();
    const date = new Date(time);
    if (!Number.isFinite(this.lastPropagation) || Math.abs(time - this.lastPropagation) > 120) {
      this.updatePositions(date);
    }
    if (!Number.isFinite(this.lastSunUpdate) || Math.abs(time - this.lastSunUpdate) > 60_000) {
      this.updateSun(date);
    }
    if (this.selectedId && this.showOrbits && Math.abs(time - this.lastPathUpdate) > 15_000) {
      this.rebuildSelectedPath();
    }
    if (this.followId && this.followId === this.selectedId && this.selectedState) {
      const delta = this.selectedPosition.clone().sub(this.controls.target);
      this.controls.target.add(delta);
      this.camera.position.add(delta);
    }
    const markerMaterial = this.selectedMarker.material as THREE.SpriteMaterial;
    markerMaterial.rotation += 0.0025;
    this.controls.update();
    this.updateLabel();
    this.renderer.render(this.scene, this.camera);
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animationFrame);
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave);
    this.scene.traverse((object) => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line) {
        object.geometry.dispose();
        const material = object.material as THREE.Material | THREE.Material[];
        if (Array.isArray(material)) material.forEach((item) => item.dispose());
        else material.dispose();
      }
    });
    this.textures.forEach((texture) => texture.dispose());
    this.selectedMarker.material.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.label.remove();
    this.tooltip.remove();
  }
}

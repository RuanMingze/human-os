import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { physicsWorld } from './physics-world';
import { PlayerController } from './player-controller';
import type { WalkIntent } from './player-controller';
import { PLAYER, PICKABLE_PROPS } from '@/config/constants';
import { loadRegisteredModel, loadRegisteredTextureSet, type LoadedModel } from '@/assets/registry';
import {
  createGrassTuftField,
  createGrassTuftTexture,
  createMacroVariationTexture,
  disposeGrassTuftField,
  recolorGroundTexture
} from './ground-detail';
import type { Vitals } from '@/core/types';

/** 道具碰撞体立方体边长（米） */
const PROP_BODY_SIZE = 0.5;
/** 平行光阴影贴图边长；1024 在近景道具上已足够，且对老显卡更友好 */
const SHADOW_MAP_SIZE = 1024;
/** 自适应画质档位阈值：先降阴影分辨率，再关实时阴影，避免一次性牺牲全部效果 */
const QUALITY_STEP_FPS = 24;
const QUALITY_DISABLE_FPS = 16;
/** 帧率采样窗口（秒） */
const QUALITY_SAMPLE_SECONDS = 3;

/**
 * 画质偏好：`?quality=high` 固定满画质（截图与高性能机器使用），
 * `?quality=low` 直接以省电档启动，缺省按实测帧率自适应。
 */
type QualityPreference = 'auto' | 'high' | 'low';

function readQualityPreference(): QualityPreference {
  const raw = new URLSearchParams(window.location.search).get('quality');
  if (raw === 'high' || raw === 'low') return raw;
  return 'auto';
}

interface PropEntry {
  kind: string;
  assetId: string | null;
  body: ReturnType<typeof physicsWorld.spawnStaticProp>;
  mesh: THREE.Object3D;
  collected: boolean;
  /** 已触发拾取回调、等待上层落库；用于阻止同一道具在异步写入期间被重复拾取 */
  pendingPickupSince: number | null;
  mixer: LoadedModel['mixer'];
  /** 是否使用登记册缓存的共享几何；共享几何不可在释放时销毁 */
  usesSharedGeometry: boolean;
}

export interface ViewSceneHooks {
  /** 玩家走到可拾取道具旁时回调，由上层决定是否入库 */
  onPickup: (kind: string) => void;
}

/**
 * 第一人称视野场景：作为桌面壁纸层渲染“眼睛看到的画面”。
 * 相机即人眼位置，跟随玩家胶囊刚体；场景位姿与 Rapier 物理世界逐帧同步。
 * 视野基调随身体体征变化：情绪影响色调与雾气，精力影响稳定度，健康影响暖冷偏移。
 */
export class ViewScene {
  private readonly container: HTMLElement;
  private readonly hooks: ViewSceneHooks;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private readonly props = new Map<string, PropEntry>();
  private controller = new PlayerController();
  private ambient: THREE.AmbientLight | null = null;
  private sun: THREE.DirectionalLight | null = null;
  private environmentTarget: THREE.WebGLRenderTarget | null = null;
  private currentVitals: Vitals = { energy: 80, mood: 60, hunger: 30, social: 40, health: 90 };
  private elapsed = 0;
  private resizeObserver: ResizeObserver | null = null;
  private disposed = false;
  private loadingOverlay: HTMLElement | null = null;
  private vignette: HTMLElement | null = null;
  /** 图形上下文被系统回收时盖在画面上的恢复提示层 */
  private suspendedOverlay: HTMLElement | null = null;
  private ground: THREE.Mesh | null = null;
  private frameCounter = 0;
  private frameTimer = 0;
  private lastFrameStamp = 0;
  private qualityTier = 0;
  private readonly qualityPreference: QualityPreference = readQualityPreference();
  private skyDome: THREE.Mesh | null = null;
  private skyUniforms: {
    topColor: { value: THREE.Color };
    bottomColor: { value: THREE.Color };
    sunColor: { value: THREE.Color };
    uCloudCover: { value: number };
  } | null = null;
  private grassTufts: THREE.InstancedMesh | null = null;
  private scenery: THREE.Group | null = null;
  private grassTime = { value: 0 };
  private macroTexture: THREE.CanvasTexture | null = null;
  private pickupCheckAccumulator = 0;
  private lastPickupSample: { x: number; z: number } | null = null;

  constructor(container: HTMLElement, hooks: ViewSceneHooks) {
    this.container = container;
    this.hooks = hooks;
  }

  async init(): Promise<void> {
    this.mountLoadingOverlay();
    await physicsWorld.init();
    physicsWorld.createPlayer();

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (this.qualityPreference === 'low') {
      // 省电档：直接放弃实时阴影与高像素比，避免低端设备先跑一段高画质再抖下来
      renderer.setPixelRatio(1);
      renderer.shadowMap.enabled = false;
      this.qualityTier = 2;
    }
    this.container.appendChild(renderer.domElement);
    // iOS Safari 在切后台、内存吃紧或 WebGL 上下文数量超限时会回收上下文；
    // 不让默认行为吞掉事件，three 才能在 restored 后重建着色器与贴图，
    // 我们自己只负责在丢失期间给出一层可读的提示，而不是留一块黑屏。
    renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);
    this.renderer = renderer;

    // 暗角：镜头边缘压暗，把注意力收进画面中心，也遮住天穹与地面的接缝
    const vignette = document.createElement('div');
    vignette.className = 'view-vignette';
    this.container.appendChild(vignette);
    this.vignette = vignette;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#1b2733');
    scene.fog = new THREE.Fog('#1b2733', 8, 34);
    this.scene = scene;

    const camera = new THREE.PerspectiveCamera(
      70,
      this.container.clientWidth / this.container.clientHeight,
      0.1,
      // 远平面必须包住半径 360 米的天穹，否则整颗穹顶被裁掉、天空退化成纯色背景
      520
    );
    camera.position.set(PLAYER.SPAWN.x, PLAYER.SPAWN.y + PLAYER.EYE_HEIGHT, PLAYER.SPAWN.z);
    this.camera = camera;

    // 环境反射：室内漫反射探针，给 PBR 贴图提供柔和的环境光与高光，避免纯直射光的塑料感
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomScene = new RoomEnvironment();
    const environmentTarget = pmrem.fromScene(roomScene, 0.04);
    scene.environment = environmentTarget.texture;
    scene.environmentIntensity = 0.3;
    roomScene.dispose();
    pmrem.dispose();
    this.environmentTarget = environmentTarget;

    this.buildSkyDome();

    this.ambient = new THREE.AmbientLight('#9fb4c8', 0.1);
    scene.add(this.ambient);

    this.sun = new THREE.DirectionalLight('#ffe9c8', 3.0);
    // 左侧低位斜射：投影横向铺满画面而不是缩在物体背后（人眼高度几乎看不到背光的影子）
    this.sun.position.set(-9.4, 5.4, 2.2);
    this.sun.castShadow = this.qualityPreference !== 'low';
    this.sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE);
    // 阴影相机收紧到道具活动范围：36 米视锥下 1024 贴图只有 3.5 厘米/像素，接触阴影会糊掉
    this.sun.shadow.camera.left = -11;
    this.sun.shadow.camera.right = 11;
    this.sun.shadow.camera.top = 11;
    this.sun.shadow.camera.bottom = -11;
    this.sun.shadow.camera.near = 0.5;
    this.sun.shadow.camera.far = 60;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 1.4;
    // 修改正交阴影相机边界后必须刷新投影矩阵，否则仍按默认 2×2 米视锥渲染，整套场景都没有投影
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.target.position.set(0, 0, -2.2);
    scene.add(this.sun);
    scene.add(this.sun.target);

    // 半球光提供天空/地面双向着色的补光，避免逆光面完全沉入黑色
    const hemi = new THREE.HemisphereLight('#8fb0cc', '#3a4630', 0.24);
    scene.add(hemi);

    await this.buildGround();
    await this.spawnProps();
    this.applyVitals(this.currentVitals);
    this.controller.attach();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
    this.releaseLoadingOverlay();
  }

  /**
   * 外部输入通道：触控摇杆把意图写进控制器，与键盘走同一条路径，
   * 移动端不需要另建一套移动逻辑，物理与拾取判定保持单一实现。
   */
  setWalkIntent(intent: WalkIntent | null): void {
    this.controller.setVirtualAxes(intent);
  }

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    if (this.suspendedOverlay) return;
    const overlay = document.createElement('div');
    overlay.className = 'view-suspended';
    overlay.setAttribute('role', 'alert');

    const title = document.createElement('p');
    title.className = 'view-suspended-title';
    title.textContent = '视野中断';
    const text = document.createElement('p');
    text.className = 'view-suspended-text';
    text.textContent = '图形上下文被系统回收，正在等待恢复。恢复失败时重载页面，记忆与库存都在本地数据库中，不会丢失。';

    const reload = document.createElement('button');
    reload.className = 'button button--ghost';
    reload.type = 'button';
    reload.textContent = '重新载入视野';
    reload.addEventListener('click', () => window.location.reload());

    overlay.append(title, text, reload);
    this.container.appendChild(overlay);
    this.suspendedOverlay = overlay;
  };

  private handleContextRestored = (): void => {
    this.suspendedOverlay?.remove();
    this.suspendedOverlay = null;
    // 恢复后帧计时基准仍是丢失前的时间戳，不清零会让第一帧算出一个巨大的 delta
    this.lastFrameStamp = 0;
    this.frameCounter = 0;
    this.frameTimer = 0;
    this.resize();
  };

  /** 视野遮罩：模型与贴图就绪前盖住画面，避免暴露程序化占位的过渡状态 */
  private mountLoadingOverlay(): void {
    const overlay = document.createElement('div');
    overlay.className = 'view-loading';
    const label = document.createElement('span');
    label.className = 'view-loading-label';
    label.textContent = '视野对焦中';
    const track = document.createElement('span');
    track.className = 'view-loading-track';
    overlay.append(label, track);
    this.container.appendChild(overlay);
    this.loadingOverlay = overlay;
  }

  private releaseLoadingOverlay(): void {
    const overlay = this.loadingOverlay;
    if (!overlay) return;
    this.loadingOverlay = null;
    overlay.classList.add('view-loading--done');
    window.setTimeout(() => overlay.remove(), 520);
  }

  /**
   * 天穹：半径远大于地面与雾距的背面球体，按视线高度插值天空色。
   * 纯色 background 会让地平线出现硬边，渐变穹顶把天空与雾自然接起来。
   */
  private buildSkyDome(): void {
    if (!this.scene) return;
    const geometry = new THREE.SphereGeometry(360, 48, 24);
    const uniforms = {
      topColor: { value: new THREE.Color('#6f9fd0') },
      bottomColor: { value: new THREE.Color('#cfdbe0') },
      sunColor: { value: new THREE.Color('#fff4dc') },
      uCloudCover: { value: 0.85 }
    };
    const material = new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        uniform vec3 sunColor;
        uniform float uCloudCover;
        varying vec3 vWorldPosition;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float valueNoise(vec2 p) {
          vec2 cell = floor(p);
          vec2 local = fract(p);
          vec2 smoothLocal = local * local * (3.0 - 2.0 * local);
          float a = hash21(cell);
          float b = hash21(cell + vec2(1.0, 0.0));
          float c = hash21(cell + vec2(0.0, 1.0));
          float d = hash21(cell + vec2(1.0, 1.0));
          return mix(mix(a, b, smoothLocal.x), mix(c, d, smoothLocal.x), smoothLocal.y);
        }

        // 云层用分形噪声叠五层：低频定形状、高频补边缘，比贴一张云图更省带宽
        float fbm(vec2 p) {
          float sum = 0.0;
          float amplitude = 0.5;
          for (int index = 0; index < 5; index += 1) {
            sum += valueNoise(p) * amplitude;
            p *= 2.03;
            amplitude *= 0.5;
          }
          return sum;
        }

        void main() {
          vec3 direction = normalize(vWorldPosition);
          // 地平线及以下直接等于雾色，与地面远端无缝衔接；向上平滑过渡到天顶色
          float height = clamp(direction.y, -1.0, 1.0);
          // 第一人称俯角约 13°，画面上缘也只到 20° 仰角，渐变必须在地平线附近就收紧，
          // 否则整片天空都停在地平线色上，看起来像一块灰白幕布
          float upper = pow(smoothstep(-0.01, 0.24, height), 0.9);
          vec3 color = mix(bottomColor, topColor, upper);

          // 云：把视线投影到一个高空平面上采样，越接近地平线越压缩，符合透视
          vec2 plane = direction.xz / max(height, 0.045) * 0.09;
          float cloud = fbm(plane);
          float cloudMask = smoothstep(0.52, 0.86, cloud) * smoothstep(0.0, 0.16, height);
          float cloudShade = smoothstep(0.4, 0.95, fbm(plane + vec2(0.35, 0.18)));
          vec3 cloudColor = mix(bottomColor * 0.92, sunColor * 1.02, 0.55 + cloudShade * 0.45);
          color = mix(color, cloudColor, cloudMask * uCloudCover * 0.78);

          // 太阳方向的高光晕，给画面一个明确光源位置
          vec3 sunDirection = normalize(vec3(-0.72, 0.42, 0.36));
          float sunAmount = pow(max(dot(direction, sunDirection), 0.0), 60.0);
          color += sunColor * sunAmount * 0.4;

          gl_FragColor = vec4(color, 1.0);
          // 自定义着色器不会自动走色调映射与输出色彩空间转换，
          // 缺了这两段天空会按线性值直写 sRGB 缓冲，整片天空发白发灰
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    });
    const dome = new THREE.Mesh(geometry, material);
    dome.name = 'sky-dome';
    this.scene.add(dome);
    this.skyDome = dome;
    this.skyUniforms = uniforms;
  }

  private async buildGround(): Promise<void> {
    if (!this.scene) return;
    // 地面远大于雾距，地平线由雾自然淡出，不暴露平面边缘
    const groundGeometry = new THREE.PlaneGeometry(400, 400, 1, 1);
    const groundMaterial = new THREE.MeshStandardMaterial({
      color: '#93a878',
      roughness: 0.96,
      metalness: 0
    });
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.ground = ground;

    await this.applyGroundTextures(groundMaterial);
    this.applyMacroVariation(groundMaterial);
    this.buildGrassTufts();
  }

  /**
   * 地面宏观色斑：把低频噪声贴图按世界坐标注入漫反射，打散 110 次平铺的方格规律。
   * 注入点选在 `map_fragment` 之后，保留 PBR 管线其余部分（法线、粗糙度、阴影）不变。
   */
  private applyMacroVariation(material: THREE.MeshStandardMaterial): void {
    const texture = createMacroVariationTexture();
    this.macroTexture = texture;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uMacroMap = { value: texture };
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vMacroWorld;`
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vMacroWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform sampler2D uMacroMap;
          varying vec3 vMacroWorld;`
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec3 broadTint = texture2D(uMacroMap, vMacroWorld.xz * 0.016).rgb;
          vec3 detailTint = texture2D(uMacroMap, vMacroWorld.xz * 0.085 + vec2(0.37, 0.61)).rgb;
          vec3 macroTint = broadTint * detailTint * 4.0;
          diffuseColor.rgb *= mix(vec3(1.0), clamp(macroTint, 0.55, 1.5), 0.75);`
        );
    };
    material.needsUpdate = true;
  }

  /** 草丛场：一次绘制的实例化十字面片，配合微风顶点动画填补近景空虚 */
  private buildGrassTufts(): void {
    if (!this.scene) return;
    const texture = createGrassTuftTexture();
    const field = createGrassTuftField(texture, { timeUniform: this.grassTime });
    this.scene.add(field);
    this.grassTufts = field;
  }

  /**
   * 地面贴图异步替换：加载失败时保留纯色材质，不阻断视野初始化。
   * UV 按世界尺度重复（每 2.5 米一个 tile），避免近处拉伸、远处糊成一片。
   */
  private async applyGroundTextures(material: THREE.MeshStandardMaterial): Promise<void> {
    try {
      const anisotropy = Math.min(this.renderer?.capabilities.getMaxAnisotropy() ?? 8, 16);
      const tiles = 240;
      const textures = await loadRegisteredTextureSet(
        'texture-grass-ground',
        'assets/textures/grass_ground',
        anisotropy
      );
      for (const texture of Object.values(textures)) {
        texture.repeat.set(tiles, tiles);
        texture.needsUpdate = true;
      }
      if (this.disposed) return;
      material.map = recolorGroundTexture(textures.map);
      material.normalMap = textures.normalMap;
      material.normalScale.set(0.85, 0.85);
      material.roughnessMap = textures.aoRoughMetalMap;
      material.aoMap = textures.aoRoughMetalMap;
      material.aoMapIntensity = 0.7;
      material.roughness = 1;
      material.color.set('#c9c9c9');
      material.needsUpdate = true;
    } catch (error) {
      console.warn('[view-scene] 地面贴图加载失败，保留纯色地面', error);
    }
  }

  private async spawnProps(): Promise<void> {
    const pending: Promise<void>[] = [];
    for (const config of PICKABLE_PROPS) {
      const body = physicsWorld.spawnStaticProp(config.kind, config.position, PROP_BODY_SIZE);
      const placeholder = this.createPlaceholderMesh(PROP_BODY_SIZE, config.color);
      placeholder.castShadow = true;
      placeholder.receiveShadow = true;
      this.scene?.add(placeholder);

      const entry: PropEntry = {
        kind: config.kind,
        assetId: config.assetId,
        body,
        mesh: placeholder,
        collected: false,
        pendingPickupSince: null,
        mixer: null,
        usesSharedGeometry: false
      };
      this.props.set(config.kind, entry);

      if (config.assetId) {
        pending.push(this.attachRegisteredModel(entry, config.assetId, config.visualSize));
      }
    }
    // 模型解码与贴图上传是首屏观感的关键路径，全部就绪后才解除视野遮罩
    await Promise.all([...pending, this.scatterScenery()]);
  }

  /**
   * 远景陈设：把同一批合规模型复制成不可拾取的背景物件，拉开纵深。
   * 五个可拾取道具集中在中景，没有远景参照时整片草地会失去尺度感。
   */
  private async scatterScenery(): Promise<void> {
    if (!this.scene) return;
    const group = new THREE.Group();
    group.name = 'scenery';
    const layouts: Array<{ assetId: string; x: number; z: number; size: number; yaw: number }> = [
      { assetId: 'model-smooth-stone', x: -4.4, z: -6.2, size: 1.3, yaw: 0.6 },
      { assetId: 'model-smooth-stone', x: 5.6, z: -8.8, size: 0.95, yaw: 2.1 },
      { assetId: 'model-smooth-stone', x: 3.6, z: 4.8, size: 1.6, yaw: 1.2 },
      { assetId: 'model-smooth-stone', x: -7.8, z: 2.6, size: 0.72, yaw: 3.3 },
      { assetId: 'model-cardboard-box', x: -6.4, z: -12.4, size: 1.5, yaw: 0.35 },
      { assetId: 'model-cardboard-box', x: 9.4, z: -5.2, size: 1.15, yaw: 1.9 },
      { assetId: 'model-wine-bottles', x: -3.1, z: -9.4, size: 1.0, yaw: 0.8 },
      { assetId: 'model-binder-notebook', x: 4.2, z: -7.4, size: 0.9, yaw: 2.4 }
    ];
    await Promise.all(
      layouts.map(async (layout) => {
        try {
          const loaded = await loadRegisteredModel(layout.assetId);
          if (this.disposed) return;
          const model = this.normalizeModel(loaded.scene, layout.size);
          model.rotation.y = layout.yaw;
          model.position.x += layout.x;
          model.position.z += layout.z;
          model.traverse((child) => {
            if (child instanceof THREE.Mesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });
          group.add(model);
        } catch (error) {
          console.warn(`[view-scene] 远景陈设加载失败：${layout.assetId}`, error);
        }
      })
    );
    this.scene.add(group);
    this.scenery = group;
  }

  private createPlaceholderMesh(size: number, color: string): THREE.Mesh {
    const geometry = new THREE.BoxGeometry(size, size, size);
    const material = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1 });
    return new THREE.Mesh(geometry, material);
  }

  /** 异步加载登记册内的合规模型，加载成功后替换占位几何体；失败保留占位 */
  private async attachRegisteredModel(entry: PropEntry, assetId: string, visualSize: number): Promise<void> {
    try {
      const loaded = await loadRegisteredModel(assetId);
      if (this.disposed || entry.collected) return;

      const normalized = this.normalizeModel(loaded.scene, visualSize);
      if (loaded.mixer) {
        loaded.mixer.clipAction(loaded.scene.animations[0]).play();
      }

      // 外层 holder 承担刚体位姿同步；内层模型底面下移半个碰撞盒，使模型与刚体底面平齐
      const holder = new THREE.Group();
      normalized.position.y -= PROP_BODY_SIZE / 2;
      // 略微偏转，让摊开的封面朝向视野，避免只看到薄边；花束额外立起，避免整株贴地
      normalized.rotation.y = Math.PI * 0.22;
      if (entry.kind === 'pressed-flower') {
        // 花朵立起来而不是整株贴地放平，否则从人眼高度只能看到一层薄片
        normalized.rotation.x = -0.12;
      }
      holder.add(normalized);
      holder.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });

      this.scene?.remove(entry.mesh);
      this.disposeObject(entry.mesh, true);
      entry.mesh = holder;
      entry.usesSharedGeometry = true;
      entry.mixer = loaded.mixer;
      this.scene?.add(holder);
    } catch (error) {
      // 模型缺失或解码失败时保留程序化占位，不阻断场景运行；保留诊断信息便于定位资源问题
      console.warn(`[view-scene] 模型加载失败，使用程序化占位：${assetId}`, error);
    }
  }

  /**
   * 把模型包围盒按最长边缩放到目标边长，并落到地面 y=0。
   * 扁平物件（书本、纸箱）按高度归一化会得到夸张的横向尺寸，因此取最大维度做基准。
   */
  private normalizeModel(model: THREE.Object3D, targetSize: number): THREE.Object3D {
    model.scale.setScalar(1);
    model.position.set(0, 0, 0);

    const initialBox = new THREE.Box3().setFromObject(model);
    const size = initialBox.getSize(new THREE.Vector3());
    const longest = Math.max(size.x, size.y, size.z);
    const scale = longest > 0.0001 ? targetSize / longest : 1;
    model.scale.setScalar(scale);

    const scaledBox = new THREE.Box3().setFromObject(model);
    const center = scaledBox.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= scaledBox.min.y;
    return model;
  }

  /** 体征变化时更新视野基调；不直接改物理状态 */
  applyVitals(vitals: Vitals): void {
    this.currentVitals = vitals;
    if (!this.scene || !this.ambient || !this.sun) return;

    const moodRatio = vitals.mood / 100;
    const healthRatio = vitals.health / 100;

    // 天顶偏冷、地平线偏暖：情绪压低整体明度，健康在低值时把色彩拉向病态的灰绿
    const zenith = new THREE.Color().setHSL(0.58, 0.5, 0.4 + moodRatio * 0.12);
    const horizon = new THREE.Color().setHSL(0.52, 0.22, 0.72 + moodRatio * 0.08);
    const sickTint = new THREE.Color().setHSL(0.24, 0.16, 0.44);
    horizon.lerp(sickTint, (1 - healthRatio) * 0.55);
    zenith.lerp(sickTint, (1 - healthRatio) * 0.35);

    // 雾色同时决定地平线色：地面远端被雾吃掉后正好接上天穹底色，接缝不可见
    const fogColor = horizon.clone().lerp(new THREE.Color('#8fa383'), 0.4).multiplyScalar(0.96);

    if (this.skyUniforms) {
      this.skyUniforms.topColor.value.copy(zenith);
      this.skyUniforms.bottomColor.value.copy(fogColor);
      this.skyUniforms.sunColor.value.setHSL(0.09, 0.6, 0.7 + healthRatio * 0.1);
      // 情绪越低云层越厚：视野基调随身体状态一起暗下来
      this.skyUniforms.uCloudCover.value = 0.55 + (1 - moodRatio) * 0.45;
    }

    this.scene.background = fogColor;
    this.scene.fog = new THREE.Fog(fogColor.getHex(), 14 + (1 - moodRatio) * 10, 78 - (1 - moodRatio) * 18);

    this.ambient.intensity = 0.1 + moodRatio * 0.08;
    this.sun.intensity = 1.9 + healthRatio * 0.6;
    this.sun.color.setHSL(healthRatio > 0.35 ? 0.1 : 0.0, 0.35, 0.9);
  }

  /** 每帧渲染：推进物理、同步网格、相机跟随、按精力加入抖动 */
  render(deltaSeconds: number): void {
    if (this.disposed || !this.scene || !this.camera || !this.renderer) return;
    this.elapsed += deltaSeconds;
    this.grassTime.value = this.elapsed;

    const controllerState = this.controller.update(deltaSeconds);
    physicsWorld.step(deltaSeconds);

    this.syncPropMeshes();
    this.checkPickup(deltaSeconds, controllerState.position);

    const energyRatio = this.currentVitals.energy / 100;
    const shakeAmp = (1 - energyRatio) * 0.025;
    const shakeX = Math.sin(this.elapsed * 7.3) * shakeAmp;
    const shakeY = Math.cos(this.elapsed * 5.1) * shakeAmp;

    const eyePosition = new THREE.Vector3(
      controllerState.position.x,
      controllerState.position.y + PLAYER.EYE_HEIGHT,
      controllerState.position.z
    );
    this.camera.position.copy(eyePosition);
    this.camera.position.x += shakeX;
    this.camera.position.y += shakeY;

    const forward = new THREE.Vector3(
      Math.sin(controllerState.yaw),
      0,
      Math.cos(controllerState.yaw)
    );
    const lookTarget = eyePosition
      .clone()
      .add(forward.clone().multiplyScalar(6))
      .add(new THREE.Vector3(0, -1.4, 0));
    this.camera.lookAt(lookTarget);

    this.renderer.render(this.scene, this.camera);
    this.trackFrameBudget();
  }

  /**
   * 帧预算监控：阴影与环境光在集成显卡上开销明显，按实测帧率分两档降级。
   * 第一档只把阴影贴图降到 512 并回落到 1 倍像素比，保住投影与画面层次；
   * 第二档才关闭实时阴影。档位单调下降，不来回抖动。
   */
  private trackFrameBudget(): void {
    if (this.qualityPreference !== 'auto') return;
    if (this.qualityTier >= 2) return;
    const now = performance.now();
    if (this.lastFrameStamp === 0) {
      this.lastFrameStamp = now;
      return;
    }
    this.frameTimer += (now - this.lastFrameStamp) / 1000;
    this.lastFrameStamp = now;
    this.frameCounter += 1;
    if (this.frameTimer < QUALITY_SAMPLE_SECONDS) return;

    const fps = this.frameCounter / this.frameTimer;
    this.frameCounter = 0;
    this.frameTimer = 0;
    if (!this.renderer || !this.sun) return;

    if (this.qualityTier === 0 && fps < QUALITY_STEP_FPS) {
      this.qualityTier = 1;
      this.sun.shadow.mapSize.set(512, 512);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
      this.renderer.setPixelRatio(1);
      console.info('[view-scene] 帧率偏低，阴影分辨率降到 512 并回落像素比');
      return;
    }

    if (this.qualityTier === 1 && fps < QUALITY_DISABLE_FPS) {
      this.qualityTier = 2;
      this.renderer.shadowMap.enabled = false;
      this.sun.castShadow = false;
      console.info('[view-scene] 帧率过低，已关闭实时阴影以保持流畅');
    }
  }

  private syncPropMeshes(): void {
    for (const entry of this.props.values()) {
      if (entry.collected) continue;
      const translation = entry.body.rigidBody.translation();
      const rotation = entry.body.rigidBody.rotation();
      entry.mesh.position.set(translation.x, translation.y, translation.z);
      entry.mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
    }
  }

  /**
   * 拾取检测：按「上一采样点到当前点的线段」到道具的水平距离判定，而不是只看当前点。
   * 低帧率或短时卡顿时玩家单帧位移可能超过触发半径，纯点检测会直接跨过道具漏拾取。
   */
  private checkPickup(deltaSeconds: number, position: { x: number; z: number }): void {
    this.pickupCheckAccumulator += deltaSeconds;
    if (this.pickupCheckAccumulator < 0.12) return;
    this.pickupCheckAccumulator = 0;

    const from = this.lastPickupSample ?? position;
    this.lastPickupSample = { x: position.x, z: position.z };

    const segmentX = position.x - from.x;
    const segmentZ = position.z - from.z;
    const segmentLengthSquared = segmentX * segmentX + segmentZ * segmentZ;

    const now = performance.now();
    for (const entry of this.props.values()) {
      if (entry.collected) continue;
      if (entry.pendingPickupSince !== null) {
        // 上层落库是异步的；超过 3 秒仍未确认则视为回调失败，重新允许拾取
        if (now - entry.pendingPickupSince < 3000) continue;
        entry.pendingPickupSince = null;
      }
      const t = entry.body.rigidBody.translation();
      let closestX = from.x;
      let closestZ = from.z;
      if (segmentLengthSquared > 1e-6) {
        const projection = ((t.x - from.x) * segmentX + (t.z - from.z) * segmentZ) / segmentLengthSquared;
        const clamped = Math.min(1, Math.max(0, projection));
        closestX = from.x + segmentX * clamped;
        closestZ = from.z + segmentZ * clamped;
      }
      const horizontalDistance = Math.hypot(t.x - closestX, t.z - closestZ);
      if (horizontalDistance < 1.1) {
        entry.pendingPickupSince = now;
        this.hooks.onPickup(entry.kind);
      }
    }
  }

  /** 拾取完成后从场景与物理世界移除道具 */
  markCollected(kind: string): void {
    const entry = this.props.get(kind);
    if (!entry || entry.collected) return;
    entry.collected = true;
    entry.pendingPickupSince = null;
    this.scene?.remove(entry.mesh);
    this.disposeObject(entry.mesh, entry.usesSharedGeometry);
    // 固定刚体下沉到地面以下，脱离玩家活动范围，避免残留碰撞
    entry.body.rigidBody.setTranslation({ x: 0, y: -50, z: 0 }, true);
    entry.body.rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
  }

  /**
   * 释放物体占用的显存。
   * disposeGeometry 为 false 时几何体由登记册缓存持有，只销毁本实例克隆出的材质。
   */
  private disposeObject(object: THREE.Object3D, disposeGeometry: boolean): void {
    object.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        if (disposeGeometry) child.geometry.dispose();
        const material = child.material;
        if (Array.isArray(material)) {
          material.forEach((entry) => entry.dispose());
        } else {
          material.dispose();
        }
      }
    });
  }

  private resize(): void {
    if (!this.camera || !this.renderer) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  dispose(): void {
    this.disposed = true;
    this.renderer?.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer?.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.suspendedOverlay?.remove();
    this.suspendedOverlay = null;
    this.loadingOverlay?.remove();
    this.loadingOverlay = null;
    this.vignette?.remove();
    this.vignette = null;
    this.controller.detach();
    this.resizeObserver?.disconnect();
    for (const entry of this.props.values()) {
      this.disposeObject(entry.mesh, entry.usesSharedGeometry);
    }
    this.props.clear();
    if (this.ground) {
      this.ground.geometry.dispose();
      const material = this.ground.material;
      if (Array.isArray(material)) {
        material.forEach((item) => item.dispose());
      } else {
        material.dispose();
      }
      this.ground = null;
    }
    if (this.skyDome) {
      this.skyDome.geometry.dispose();
      const material = this.skyDome.material;
      if (Array.isArray(material)) {
        material.forEach((item) => item.dispose());
      } else {
        material.dispose();
      }
      this.skyDome = null;
      this.skyUniforms = null;
    }
    if (this.scenery) {
      this.disposeObject(this.scenery, false);
      this.scenery = null;
    }
    disposeGrassTuftField(this.grassTufts);
    this.grassTufts = null;
    this.macroTexture?.dispose();
    this.macroTexture = null;
    this.environmentTarget?.dispose();
    this.environmentTarget = null;
    this.renderer?.dispose();
    if (this.renderer?.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }
}

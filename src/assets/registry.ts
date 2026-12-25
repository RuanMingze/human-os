import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { AnimationMixer, Mesh, type Group } from 'three';
import * as THREE from 'three';

/**
 * 合规资源登记册。
 * 只有登记在册、协议明确的资源才允许被加载；未登记的任意 URL 一律拒绝。
 * 模型文件下载到 public/assets/models 本地引用，运行时不依赖境外 CDN。
 */

/**
 * 资源根：由 Vite 的 base 决定。
 * base 为 './' 时（GitHub Pages 子路径部署）解析成相对路径，避免写死站点根导致 404。
 */
const ASSET_BASE = import.meta.env.BASE_URL;

/** 把登记册里的相对资源路径拼接成当前部署形态下可请求的 URL */
export function resolveAssetUrl(path: string): string {
  const base = ASSET_BASE.endsWith('/') ? ASSET_BASE : `${ASSET_BASE}/`;
  return `${base}${path.replace(/^\/+/, '')}`;
}

export type AssetSource = 'kenney' | 'quaternius' | 'polyhaven' | 'opengameart' | 'other';
export type AssetLicense = 'CC0-1.0' | 'CC-BY-4.0' | 'CC-BY-SA-4.0';
export type AssetKind = 'gltf' | 'texture' | 'audio';

export interface AssetEntry {
  id: string;
  title: string;
  author: string;
  source: AssetSource;
  license: AssetLicense;
  /** 作者/协议页面或原始素材地址 */
  sourceUrl: string;
  /** 本地静态资源相对路径（public 目录下）；无本地文件为 null */
  localPath: string | null;
  attribution: string;
  kind: AssetKind;
  /** 校验摘要（按文件记录），便于审计文件未被篡改 */
  checksums: Record<string, string>;
  /** 是否携带可播放骨骼动画轨道 */
  hasAnimation: boolean;
}

/**
 * 合规可下载来源登记。
 * 协议以各仓库页面标注为准；引用 CC-BY 内容时必须在致谢中保留作者与协议声明。
 */
export const ASSET_REGISTRY: readonly AssetEntry[] = [
  {
    id: 'model-binder-notebook',
    title: '随身笔记本（binder_notebook）',
    author: 'Poly Haven contributors',
    source: 'polyhaven',
    license: 'CC0-1.0',
    sourceUrl: 'https://polyhaven.com/a/binder_notebook',
    localPath: 'assets/models/binder_notebook/binder_notebook_1k.gltf',
    attribution: 'binder_notebook by Poly Haven contributors, CC0 1.0 Universal Public Domain Dedication',
    kind: 'gltf',
    checksums: {
      'binder_notebook.bin': 'bade6e7ed1349d598b27018c61cf674d',
      'textures/binder_notebook_diff_1k.jpg': '0c6bbb11b58934e7ed6b6a0729e20e8b',
      'textures/binder_notebook_nor_gl_1k.jpg': '51af6519e740f1e53d33b8eb09def5dd',
      'textures/binder_notebook_arm_1k.jpg': '825aa742d0d2083656d8ebe636cde087'
    },
    hasAnimation: false
  },
  {
    id: 'model-cardboard-box',
    title: '旧纸箱（cardboard_box_01）',
    author: 'Poly Haven contributors',
    source: 'polyhaven',
    license: 'CC0-1.0',
    sourceUrl: 'https://polyhaven.com/a/cardboard_box_01',
    localPath: 'assets/models/cardboard_box_01/cardboard_box_01_1k.gltf',
    attribution: 'cardboard_box_01 by Poly Haven contributors, CC0 1.0 Universal Public Domain Dedication',
    kind: 'gltf',
    checksums: {
      'cardboard_box_01.bin': '64bea3a77434981017b8a06da4ccb0df',
      'textures/cardboard_box_01_diff_1k.jpg': 'a306e586325d1759ba3225d2b6ad5121',
      'textures/cardboard_box_01_nor_gl_1k.jpg': '24768abd73f71cfdd7f5be92b18634a7',
      'textures/cardboard_box_01_arm_1k.jpg': '39ea452f95d71ec1362e47dff453c706'
    },
    hasAnimation: false
  },
  {
    id: 'model-smooth-stone',
    title: '圆滑石子（moon_rock_01）',
    author: 'Poly Haven contributors',
    source: 'polyhaven',
    license: 'CC0-1.0',
    sourceUrl: 'https://polyhaven.com/a/moon_rock_01',
    localPath: 'assets/models/smooth_stone/smooth_stone_1k.gltf',
    attribution: 'moon_rock_01 by Poly Haven contributors, CC0 1.0 Universal Public Domain Dedication',
    kind: 'gltf',
    checksums: {
      'moon_rock_01.bin': '5dc30dc1be5e8dd5fff64dd824cad828',
      'textures/moon_rock_01_diff_1k.jpg': '4cd48b9b451eef5f35c7be91deca6ead',
      'textures/moon_rock_01_nor_gl_1k.jpg': '5d222c1e40b180e8f376d72aec26703a',
      'textures/moon_rock_01_arm_1k.jpg': 'f04ce87fb751ced28add48ad9eb50d0f'
    },
    hasAnimation: false
  },
  {
    id: 'model-flower-gazania',
    title: '小花（flower_gazania）',
    author: 'Poly Haven contributors',
    source: 'polyhaven',
    license: 'CC0-1.0',
    sourceUrl: 'https://polyhaven.com/a/flower_gazania',
    localPath: 'assets/models/flower_gazania/flower_gazania_1k.gltf',
    attribution: 'flower_gazania by Poly Haven contributors, CC0 1.0 Universal Public Domain Dedication',
    kind: 'gltf',
    checksums: {
      'flower_gazania.bin': '2ce0f3360d107e2567f8ff47d8fe0d1d',
      'textures/flower_gazania_diff_1k.jpg': '617b04076469b00d231225d565f520f4',
      'textures/flower_gazania_nor_gl_1k.jpg': '072dc75b84857662454cdcac932e4732',
      'textures/flower_gazania_arm_1k.jpg': '7ccebc1c751aa6a012867583e5380f0c'
    },
    hasAnimation: false
  },
  {
    id: 'model-wine-bottles',
    title: '旧酒瓶（wine_bottles_01）',
    author: 'Poly Haven contributors',
    source: 'polyhaven',
    license: 'CC0-1.0',
    sourceUrl: 'https://polyhaven.com/a/wine_bottles_01',
    localPath: 'assets/models/wine_bottles_01/wine_bottles_01_1k.gltf',
    attribution: 'wine_bottles_01 by Poly Haven contributors, CC0 1.0 Universal Public Domain Dedication',
    kind: 'gltf',
    checksums: {
      'wine_bottles_01.bin': '3b85db3b871a0392cfcb49ae501e3293',
      'textures/wine_bottles_01_diff_1k.jpg': 'e84ada778c6479c2abdd8087fb8eee19',
      'textures/wine_bottles_01_nor_gl_1k.jpg': 'dc89329d642d0d11c4d4dd5340608342',
      'textures/wine_bottles_01_arm_1k.jpg': '8e5cb44e88727fe72ca05e171d93ceb1',
      'textures/wine_bottles_01_paper_nor_gl_1k.jpg': '4e2db4d9272da914123d244f3f81eb32'
    },
    hasAnimation: false
  },
  {
    id: 'texture-grass-ground',
    title: '草地地面（grass_ground）',
    author: 'Poly Haven contributors',
    source: 'polyhaven',
    license: 'CC0-1.0',
    sourceUrl: 'https://polyhaven.com/a/grass_ground',
    localPath: 'assets/textures/grass_ground/grass_ground_diff_1k.jpg',
    attribution: 'grass_ground by Poly Haven contributors, CC0 1.0 Universal Public Domain Dedication',
    kind: 'texture',
    checksums: {
      'grass_ground_diff_1k.jpg': '299047258586c762735b7284d3c662c3',
      'grass_ground_nor_gl_1k.jpg': 'd518c5b2af6f2c0297bc807b351f511f',
      'grass_ground_arm_1k.jpg': 'e0499d084eaddc110671ebfee26bd941'
    },
    hasAnimation: false
  },
  {
    id: 'source-kenney',
    title: 'Kenney 道具/角色/场景包（合规备选来源，本版未打包）',
    author: 'Kenney',
    source: 'kenney',
    license: 'CC0-1.0',
    sourceUrl: 'https://kenney.nl/assets',
    localPath: null,
    attribution: 'Kenney (kenney.nl), CC0 1.0 Universal Public Domain Dedication',
    kind: 'gltf',
    checksums: {},
    hasAnimation: false
  },
  {
    id: 'source-quaternius',
    title: 'Quaternius 模块化低多边形模型（合规备选来源，本版未打包）',
    author: 'Quaternius',
    source: 'quaternius',
    license: 'CC0-1.0',
    sourceUrl: 'https://quaternius.com/',
    localPath: null,
    attribution: 'Quaternius, CC0 1.0 Universal Public Domain Dedication',
    kind: 'gltf',
    checksums: {},
    hasAnimation: true
  }
] as const;

/** 单个资源的加载尝试次数：静态托管 CDN（含 GitHub Pages）会间歇返回 503，一次失败就退化成占位物太脆 */
const ASSET_RETRY_LIMIT = 3;
/** 重试退避基数（毫秒），按尝试次数线性放大 */
const ASSET_RETRY_DELAY_MS = 320;

/**
 * 加载重试包装：网络抖动时给同一资源多次机会，仍失败才向上抛，
 * 由调用方决定是保留占位物还是整体失败。
 */
async function withAssetRetry<T>(label: string, task: () => Promise<T>): Promise<T> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= ASSET_RETRY_LIMIT; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (attempt < ASSET_RETRY_LIMIT) {
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, ASSET_RETRY_DELAY_MS * attempt);
        });
      }
    }
  }
  const reason = lastError instanceof Error ? lastError.message : String(lastError);
  throw new Error(`资源加载失败（已重试 ${ASSET_RETRY_LIMIT} 次）：${label} → ${reason}`);
}

const gltfLoader = new GLTFLoader();
/** 原始 GLTF 资源缓存：几何与贴图共享，每次请求克隆出独立实例，避免多处变换互相污染 */
const gltfCache = new Map<string, GLTF>();

export function findAsset(id: string): AssetEntry | null {
  const found = ASSET_REGISTRY.find((entry) => entry.id === id);
  return found ?? null;
}

export interface LoadedModel {
  scene: Group;
  /** 骨骼动画混合器；无动画轨道为 null */
  mixer: AnimationMixer | null;
  hasAnimation: boolean;
}

/**
 * 克隆模型实例：几何与贴图沿用缓存中的共享资源，材质单独克隆，
 * 使调用方可以安全修改材质外观与对象变换，并在释放时销毁自己的材质副本。
 */
function instantiate(source: Group): Group {
  const instance = source.clone(true);
  instance.traverse((child) => {
    if (child instanceof Mesh) {
      child.material = Array.isArray(child.material)
        ? child.material.map((material) => material.clone())
        : child.material.clone();
    }
  });
  return instance;
}

/**
 * 加载登记在册的 GLTF 模型；首次加载后原始资源进入缓存，后续请求返回独立克隆实例。
 * 模型必须有本地静态路径；未下载的备选来源不允许运行时外联加载。
 */
export async function loadRegisteredModel(id: string): Promise<LoadedModel> {
  const entry = findAsset(id);
  if (!entry) {
    throw new Error(`资源未在合规登记册中：${id}`);
  }
  if (entry.kind !== 'gltf') {
    throw new Error(`资源 ${id} 不是 GLTF 模型`);
  }
  if (!entry.localPath) {
    throw new Error(`资源 ${id} 尚未下载到本地，禁止外联加载`);
  }

  let source = gltfCache.get(id);
  if (!source) {
    const url = resolveAssetUrl(entry.localPath);
    source = await withAssetRetry(entry.localPath, () => gltfLoader.loadAsync(url));
    gltfCache.set(id, source);
  }

  const instance = instantiate(source.scene);
  const mixer =
    entry.hasAnimation && source.animations.length > 0
      ? new AnimationMixer(instance)
      : null;
  return { scene: instance, mixer, hasAnimation: entry.hasAnimation };
}

const textureLoader = new THREE.TextureLoader();
const textureCache = new Map<string, THREE.Texture>();

/**
 * 加载登记在册的可平铺贴图集合（颜色 / 法线 / ARM）。
 * 颜色贴图按 sRGB 解码，法线与 ARM 保持线性，重复包裹由调用方设置。
 */
export async function loadRegisteredTextureSet(
  id: string,
  basePath: string,
  anisotropy: number
): Promise<{
  map: THREE.Texture;
  normalMap: THREE.Texture;
  aoRoughMetalMap: THREE.Texture;
}> {
  const entry = findAsset(id);
  if (!entry) {
    throw new Error(`资源未在合规登记册中：${id}`);
  }
  if (entry.kind !== 'texture') {
    throw new Error(`资源 ${id} 不是贴图集合`);
  }

  const load = async (key: string, colorSpace: THREE.ColorSpace): Promise<THREE.Texture> => {
    const cacheKey = `${id}:${key}`;
    const cached = textureCache.get(cacheKey);
    if (cached) return cached;
    const url = resolveAssetUrl(`${basePath}/${key}`);
    const texture = await withAssetRetry(`${basePath}/${key}`, () => textureLoader.loadAsync(url));
    texture.colorSpace = colorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = anisotropy;
    textureCache.set(cacheKey, texture);
    return texture;
  };

  const [map, normalMap, aoRoughMetalMap] = await Promise.all([
    load('grass_ground_diff_1k.jpg', THREE.SRGBColorSpace),
    load('grass_ground_nor_gl_1k.jpg', THREE.NoColorSpace),
    load('grass_ground_arm_1k.jpg', THREE.NoColorSpace)
  ]);
  return { map, normalMap, aoRoughMetalMap };
}

/** 列出全部登记资源及协议，供致谢页与审计使用 */
export function listRegisteredAssets(): readonly AssetEntry[] {
  return ASSET_REGISTRY;
}

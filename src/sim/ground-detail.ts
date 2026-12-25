import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** 地面宏观色斑贴图边长；只用于打破平铺重复，不需要细节 */
const MACRO_TEXTURE_SIZE = 512;
/** 草叶贴图边长 */
const TUFT_TEXTURE_SIZE = 256;
/** 草丛实例数量；2000 个六面片实例在老显卡上也只是一次绘制调用 */
const TUFT_COUNT = 14000;
/** 草丛散布半径（米） */
const TUFT_RADIUS = 30;
/** 避开出生点正下方的空白半径，避免草叶糊在镜头里 */
const TUFT_INNER_RADIUS = 0.9;
/** 草丛高度范围（米） */
const TUFT_HEIGHT_MIN = 0.13;
const TUFT_HEIGHT_MAX = 0.32;

/**
 * 确定性伪随机数发生器：同一颗种子每次生成相同的草丛与色斑布局。
 * 截图验收需要可复现的构图，因此不能使用 Math.random。
 */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 生成可平铺的宏观色斑贴图（明度噪声）。
 * 单张草地在 400 米平面上重复上百次，近处天然会出现明显的方格感；
 * 叠一层低频噪声做乘算，把重复的规律打散，成本只有一张 512² 贴图。
 */
export function createMacroVariationTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = MACRO_TEXTURE_SIZE;
  canvas.height = MACRO_TEXTURE_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法创建地面色斑画布上下文');

  context.fillStyle = '#808080';
  context.fillRect(0, 0, MACRO_TEXTURE_SIZE, MACRO_TEXTURE_SIZE);

  const random = createRandom(0x5eed1a);
  const blobs = 260;
  for (let index = 0; index < blobs; index += 1) {
    const x = random() * MACRO_TEXTURE_SIZE;
    const y = random() * MACRO_TEXTURE_SIZE;
    const radius = 36 + random() * 150;
    const bright = random() > 0.55;
    const alpha = 0.035 + random() * 0.075;
    const tint = bright ? `rgba(255, 252, 236, ${alpha})` : `rgba(28, 36, 22, ${alpha})`;
    // 四向环绕绘制，保证贴图在接缝处连续
    for (const offsetX of [-MACRO_TEXTURE_SIZE, 0, MACRO_TEXTURE_SIZE]) {
      for (const offsetY of [-MACRO_TEXTURE_SIZE, 0, MACRO_TEXTURE_SIZE]) {
        const gradient = context.createRadialGradient(
          x + offsetX,
          y + offsetY,
          0,
          x + offsetX,
          y + offsetY,
          radius
        );
        gradient.addColorStop(0, tint);
        gradient.addColorStop(1, 'rgba(128, 128, 128, 0)');
        context.fillStyle = gradient;
        context.beginPath();
        context.arc(x + offsetX, y + offsetY, radius, 0, Math.PI * 2);
        context.fill();
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

/**
 * 生成草叶簇的 alpha 贴图：一丛向上收窄的叶片，叶尖渐隐。
 * 程序化绘制而不是外部下载，既省一张网络资源，也避免版权不确定的素材。
 */
export function createGrassTuftTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TUFT_TEXTURE_SIZE;
  canvas.height = TUFT_TEXTURE_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('无法创建草叶画布上下文');

  context.clearRect(0, 0, TUFT_TEXTURE_SIZE, TUFT_TEXTURE_SIZE);

  const random = createRandom(0x9a12f3);
  const blades = 26;
  for (let index = 0; index < blades; index += 1) {
    const baseX = TUFT_TEXTURE_SIZE * (0.18 + random() * 0.64);
    const baseY = TUFT_TEXTURE_SIZE * (0.96 + random() * 0.03);
    const height = TUFT_TEXTURE_SIZE * (0.42 + random() * 0.52);
    const bend = (random() - 0.5) * TUFT_TEXTURE_SIZE * 0.42;
    const width = 1.5 + random() * 2.6;
    const hue = 64 + random() * 24;
    const lightness = 23 + random() * 15;
    const saturation = 26 + random() * 22;

    const gradient = context.createLinearGradient(0, baseY, 0, baseY - height);
    gradient.addColorStop(0, `hsl(${hue}, ${saturation}%, ${lightness * 0.62}%)`);
    gradient.addColorStop(0.55, `hsl(${hue}, ${saturation}%, ${lightness}%)`);
    gradient.addColorStop(1, `hsla(${hue + 8}, ${saturation}%, ${lightness + 12}%, 0.15)`);

    context.strokeStyle = gradient;
    context.lineWidth = width;
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(baseX, baseY);
    context.quadraticCurveTo(
      baseX + bend * 0.45,
      baseY - height * 0.6,
      baseX + bend,
      baseY - height
    );
    context.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * 十字交叉面片几何：三个互相成 60° 的竖直面片合并成一个几何体，
 * 单个实例只占 6 个三角形，从任意角度看都有体积感。
 */
function createTuftGeometry(): THREE.BufferGeometry {
  const planes: THREE.BufferGeometry[] = [];
  for (let index = 0; index < 3; index += 1) {
    const plane = new THREE.PlaneGeometry(1, 1, 1, 1);
    plane.translate(0, 0.5, 0);
    plane.rotateY((Math.PI / 3) * index);
    // 合并几何要求属性集合一致：统一去掉不需要的属性，只保留 position/normal/uv
    plane.deleteAttribute('tangent');
    planes.push(plane);
  }
  const merged = mergeGeometries(planes, false);
  for (const plane of planes) plane.dispose();
  if (!merged) throw new Error('草叶面片几何合并失败');
  return merged;
}

/**
 * 地面贴图调色：原始素材是偏枯黄的干草地扫描，直接平铺会整片发褐。
 * 按通道做一次定向偏色（压红、抬绿、压蓝）再降低一点对比，把它调成可用作草甸的地表。
 * 处理在 1024² 画布上做一次，只在上屏前执行一遍，不进渲染循环。
 */
export function recolorGroundTexture(source: THREE.Texture): THREE.Texture {
  const image = source.image as HTMLImageElement | ImageBitmap | undefined;
  if (!image) return source;
  const width = 'width' in image ? image.width : MACRO_TEXTURE_SIZE;
  const height = 'height' in image ? image.height : MACRO_TEXTURE_SIZE;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return source;
  context.drawImage(image as CanvasImageSource, 0, 0, width, height);

  const pixels = context.getImageData(0, 0, width, height);
  const data = pixels.data;
  for (let index = 0; index < data.length; index += 4) {
    const red = data[index] ?? 0;
    const green = data[index + 1] ?? 0;
    const blue = data[index + 2] ?? 0;
    // 提亮中暗部后做通道偏移，避免整片压成墨绿
    const lifted = 0.86;
    const nextRed = (red * lifted + 22) * 0.86;
    const nextGreen = (green * lifted + 22) * 1.14;
    const nextBlue = (blue * lifted + 22) * 0.6;
    const average = (nextRed + nextGreen + nextBlue) / 3;
    data[index] = Math.min(255, nextRed * 0.82 + average * 0.18);
    data[index + 1] = Math.min(255, nextGreen * 0.82 + average * 0.18);
    data[index + 2] = Math.min(255, nextBlue * 0.82 + average * 0.18);
  }
  context.putImageData(pixels, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = source.anisotropy;
  texture.repeat.copy(source.repeat);
  texture.needsUpdate = true;
  return texture;
}

export interface GrassTuftOptions {
  /** 摆动的驱动时钟，由渲染循环每帧写入 */
  timeUniform: { value: number };
}

/**
 * 草丛场：InstancedMesh 一次绘制铺满视野，带微风顶点动画与逐株色差。
 * 只接收阴影、不投射阴影——草丛自身投影在软阴影下几乎不可见，却要付出整片重绘的代价。
 */
export function createGrassTuftField(
  texture: THREE.CanvasTexture,
  options: GrassTuftOptions
): THREE.InstancedMesh {
  const geometry = createTuftGeometry();
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    transparent: false,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.94,
    metalness: 0
  });

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = options.timeUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float tuftPhase = instanceMatrix[3].x * 2.7 + instanceMatrix[3].z * 1.9;
        float tuftBend = pow(max(uv.y, 0.0), 2.0);
        transformed.x += sin(uTime * 1.15 + tuftPhase) * tuftBend * 0.055;
        transformed.z += cos(uTime * 0.87 + tuftPhase * 1.3) * tuftBend * 0.035;`
      );
  };

  const field = new THREE.InstancedMesh(geometry, material, TUFT_COUNT);
  field.name = 'grass-tufts';
  field.receiveShadow = true;
  field.castShadow = false;
  field.frustumCulled = false;

  const random = createRandom(0x2b7f4d);
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const tilt = new THREE.Euler();
  const scale = new THREE.Vector3();
  const color = new THREE.Color();

  for (let index = 0; index < TUFT_COUNT; index += 1) {
    const angle = random() * Math.PI * 2;
    // 指数偏置：越靠近镜头越密，远处由雾接管，视觉密度上不会出现"秃地"
    const radius = TUFT_INNER_RADIUS + (TUFT_RADIUS - TUFT_INNER_RADIUS) * Math.pow(random(), 0.55);
    const height = TUFT_HEIGHT_MIN + random() * (TUFT_HEIGHT_MAX - TUFT_HEIGHT_MIN);
    position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);
    // 逐株轻微歪斜：一片全部笔直竖立的草看起来像插上去的塑料片
    tilt.set((random() - 0.5) * 0.24, random() * Math.PI * 2, (random() - 0.5) * 0.24, 'YXZ');
    quaternion.setFromEuler(tilt);
    scale.set(height * (1.15 + random() * 0.7), height, height * (1.15 + random() * 0.7));
    matrix.compose(position, quaternion, scale);
    field.setMatrixAt(index, matrix);

    const tint = 0.86 + random() * 0.26;
    color.setRGB(tint * (0.94 + random() * 0.1), tint, tint * (0.82 + random() * 0.12));
    field.setColorAt(index, color);
  }
  field.instanceMatrix.needsUpdate = true;
  if (field.instanceColor) field.instanceColor.needsUpdate = true;

  return field;
}

/** 释放草丛场的几何、材质与贴图 */
export function disposeGrassTuftField(field: THREE.InstancedMesh | null): void {
  if (!field) return;
  field.geometry.dispose();
  const materials = Array.isArray(field.material) ? field.material : [field.material];
  for (const item of materials) {
    const mapped = item as THREE.MeshStandardMaterial;
    mapped.map?.dispose();
    item.dispose();
  }
  field.dispose();
}

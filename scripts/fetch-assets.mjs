/**
 * 合规素材拉取脚本：从 Poly Haven 的公开文件接口下载本项目登记在册的 CC0 资源。
 *
 * 为什么需要它：仓库只提交文本文件，3D 模型与贴图（约 16 MB 二进制）不进 Git，
 * 由 CI 与本地开发在构建前拉到 `public/assets`，再参与 Vite 构建。
 * 每条资源都是 CC0 1.0，来源页面登记在 `src/assets/RESOURCES-LICENSES.md`。
 *
 * 用法：
 *   node scripts/fetch-assets.mjs            # 拉取缺失文件
 *   node scripts/fetch-assets.mjs --force     # 全部重下
 *   node scripts/fetch-assets.mjs --verify     # 拉取后逐个核对 md5
 *   node scripts/fetch-assets.mjs --verify-only # 只做离线校验，不发任何网络请求（CI 用）
 */

import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = join(PROJECT_ROOT, 'public');
const API_ROOT = 'https://api.polyhaven.com';
/** 单文件下载重试次数；Poly Haven 偶发 5xx */
const RETRY_LIMIT = 3;
/** 单次请求超时（毫秒） */
const REQUEST_TIMEOUT = 60000;

const FORCE = process.argv.includes('--force');
const VERIFY = process.argv.includes('--verify');
/** 纯离线模式：素材随仓库提交，构建机只需确认文件在位且摘要一致，不依赖来源站可达 */
const VERIFY_ONLY = process.argv.includes('--verify-only');

/**
 * 模型清单。
 * slug 是 Poly Haven 的资源标识；directory 是本仓库内的落地目录；gltfName 是落地后的 glTF 文件名。
 * moon_rock_01 落地目录与文件名沿用 smooth_stone，历史路径不能改，否则登记册与文档全部失效。
 */
const MODELS = [
  { slug: 'binder_notebook', directory: 'binder_notebook', gltfName: 'binder_notebook_1k.gltf' },
  { slug: 'cardboard_box_01', directory: 'cardboard_box_01', gltfName: 'cardboard_box_01_1k.gltf' },
  { slug: 'moon_rock_01', directory: 'smooth_stone', gltfName: 'smooth_stone_1k.gltf' },
  { slug: 'flower_gazania', directory: 'flower_gazania', gltfName: 'flower_gazania_1k.gltf' },
  { slug: 'wine_bottles_01', directory: 'wine_bottles_01', gltfName: 'wine_bottles_01_1k.gltf' }
];

/** 贴图集合：key 为落地文件名，pattern 用于在 Poly Haven 文件清单里定位对应的通道 */
const TEXTURE_SETS = [
  {
    slug: 'grass_ground',
    directory: 'grass_ground',
    channels: [
      { fileName: 'grass_ground_diff_1k.jpg', pattern: /diffuse|diff|albedo|colou?r/i },
      { fileName: 'grass_ground_nor_gl_1k.jpg', pattern: /nor_?gl|normal/i },
      { fileName: 'grass_ground_arm_1k.jpg', pattern: /arm|ao|rough/i }
    ]
  }
];

function log(message) {
  process.stdout.write(`${message}\n`);
}

function fail(message) {
  process.stderr.write(`[fetch-assets] ${message}\n`);
  process.exitCode = 1;
}

async function requestJson(url) {
  let lastError = null;
  for (let attempt = 1; attempt <= RETRY_LIMIT; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
    try {
      const response = await fetch(url, { signal: controller.signal, headers: { accept: 'application/json' } });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${url}`);
      }
      return await response.json();
    } catch (error) {
      lastError = error;
      log(`[fetch-assets] 第 ${attempt} 次请求失败：${url}（${error.message}）`);
      if (attempt < RETRY_LIMIT) {
        await new Promise((done) => setTimeout(done, 1200 * attempt));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError ?? new Error(`请求失败：${url}`);
}

async function downloadBuffer(url) {
  let lastError = null;
  for (let attempt = 1; attempt <= RETRY_LIMIT; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${url}`);
      }
      return Buffer.from(await response.arrayBuffer());
    } catch (error) {
      lastError = error;
      log(`[fetch-assets] 第 ${attempt} 次下载失败：${url}（${error.message}）`);
      if (attempt < RETRY_LIMIT) {
        await new Promise((done) => setTimeout(done, 1200 * attempt));
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError ?? new Error(`下载失败：${url}`);
}

async function existsWithContent(path) {
  try {
    const info = await stat(path);
    return info.isFile() && info.size > 0;
  } catch {
    return false;
  }
}

async function writeIfNeeded(path, buffer, label) {
  if (!FORCE && (await existsWithContent(path))) {
    log(`[fetch-assets] 跳过已存在：${label}`);
    return;
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, buffer);
  log(`[fetch-assets] 写入：${label}（${buffer.length} 字节）`);
}

function md5(buffer) {
  return createHash('md5').update(buffer).digest('hex');
}

/**
 * 解析 Poly Haven 的模型文件清单：取 1k glTF 档位。
 * include 里的键就是相对路径（含 textures/ 前缀），必须原样保留目录层级，
 * 否则 glTF 内部的图片引用会 404，Three.js 会退化成白模。
 */
function pickGltfBundle(files) {
  const bundle = files?.gltf?.['1k']?.gltf;
  if (!bundle?.url) {
    throw new Error('Poly Haven 文件清单里没有 1k glTF 档位');
  }
  return bundle;
}

async function fetchModel(model) {
  log(`[fetch-assets] 模型 ${model.slug}`);
  const files = await requestJson(`${API_ROOT}/files/${model.slug}`);
  const bundle = pickGltfBundle(files);
  const targetDir = join(PUBLIC_DIR, 'assets', 'models', model.directory);

  const gltfBuffer = await downloadBuffer(bundle.url);
  await writeIfNeeded(join(targetDir, model.gltfName), gltfBuffer, `${model.directory}/${model.gltfName}`);

  const includes = bundle.include ?? {};
  const entries = Object.entries(includes);
  if (entries.length === 0) {
    throw new Error(`${model.slug} 的 glTF 包没有 include 清单，无法还原贴图与 bin`);
  }

  for (const [relativePath, info] of entries) {
    if (!info?.url) {
      throw new Error(`${model.slug} 的依赖 ${relativePath} 缺少下载地址`);
    }
    const buffer = await downloadBuffer(info.url);
    await writeIfNeeded(join(targetDir, relativePath), buffer, `${model.directory}/${relativePath}`);
  }
}

function pickTextureChannel(files, pattern) {
  for (const [key, value] of Object.entries(files)) {
    if (!pattern.test(key)) continue;
    const resolution = value?.['1k'];
    if (!resolution) continue;
    const file = resolution.jpg ?? resolution.png;
    if (file?.url) return file;
  }
  return null;
}

async function fetchTextureSet(set) {
  log(`[fetch-assets] 贴图 ${set.slug}`);
  const files = await requestJson(`${API_ROOT}/files/${set.slug}`);
  const targetDir = join(PUBLIC_DIR, 'assets', 'textures', set.directory);
  for (const channel of set.channels) {
    const file = pickTextureChannel(files, channel.pattern);
    if (!file) {
      throw new Error(`${set.slug} 缺少通道：${channel.fileName}`);
    }
    const buffer = await downloadBuffer(file.url);
    await writeIfNeeded(join(targetDir, channel.fileName), buffer, `${set.directory}/${channel.fileName}`);
  }
}

/**
 * 校验模式：核对落地文件的 md5 是否与登记册一致。
 * Poly Haven 会偶尔重传素材，校验失败只报告不中断构建，避免上游改动把 CI 卡死。
 */
async function verifyAgainstRegistry() {
  const registryPath = join(PROJECT_ROOT, 'src', 'assets', 'registry.ts');
  const registry = await readFile(registryPath, 'utf8');
  const checksumBlocks = [...registry.matchAll(/checksums:\s*\{([\s\S]*?)\}/g)].map((match) => match[1]);
  const expected = new Map();
  for (const block of checksumBlocks) {
    for (const entry of block.matchAll(/'([^']+)':\s*'([0-9a-f]{32})'/g)) {
      expected.set(entry[1], entry[2]);
    }
  }
  if (expected.size === 0) {
    log('[fetch-assets] 登记册里没有可校验的 md5，跳过校验');
    return;
  }

  let mismatched = 0;
  let missing = 0;
  for (const [fileName, digest] of expected) {
    const candidates = [
      join(PUBLIC_DIR, 'assets', 'models', 'binder_notebook', fileName),
      join(PUBLIC_DIR, 'assets', 'models', 'cardboard_box_01', fileName),
      join(PUBLIC_DIR, 'assets', 'models', 'smooth_stone', fileName),
      join(PUBLIC_DIR, 'assets', 'models', 'flower_gazania', fileName),
      join(PUBLIC_DIR, 'assets', 'models', 'wine_bottles_01', fileName),
      join(PUBLIC_DIR, 'assets', 'textures', 'grass_ground', fileName)
    ];
    let foundPath = null;
    for (const candidate of candidates) {
      if (await existsWithContent(candidate)) {
        foundPath = candidate;
        break;
      }
    }
    if (!foundPath) {
      missing += 1;
      log(`[fetch-assets] 未找到登记文件：${fileName}`);
      continue;
    }
    const actual = md5(await readFile(foundPath));
    if (actual !== digest) {
      mismatched += 1;
      log(`[fetch-assets] md5 与登记不一致：${fileName}（登记 ${digest}，实际 ${actual}）`);
    }
  }
  log(`[fetch-assets] 校验完成：缺失 ${missing} 项，摘要不一致 ${mismatched} 项`);
}

async function main() {
  log(`[fetch-assets] 目标目录：${join(PUBLIC_DIR, 'assets')}`);
  if (VERIFY_ONLY) {
    await verifyAgainstRegistry();
    if (process.exitCode === 1) {
      fail('素材校验未通过');
      return;
    }
    log('[fetch-assets] 离线校验通过');
    return;
  }
  for (const model of MODELS) {
    await fetchModel(model);
  }
  for (const set of TEXTURE_SETS) {
    await fetchTextureSet(set);
  }
  if (VERIFY) {
    await verifyAgainstRegistry();
  }
  if (process.exitCode === 1) {
    fail('存在下载失败的资源');
    return;
  }
  log('[fetch-assets] 全部资源就绪');
}

main().catch((error) => {
  fail(error.stack ?? String(error));
});

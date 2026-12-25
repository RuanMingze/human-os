# 资源合规与授权清单

## 一、本版本实际打包的资源

- 场景内五件可拾取道具全部为本地 GLTF 真实扫描模型，均来自 Poly Haven，CC0 1.0：
  - `binder_notebook`（随身笔记本）→ `/assets/models/binder_notebook/`
  - `cardboard_box_01`（旧纸箱）→ `/assets/models/cardboard_box_01/`
  - `moon_rock_01`（圆滑石子）→ `/assets/models/smooth_stone/`
  - `flower_gazania`（小花）→ `/assets/models/flower_gazania/`
  - `wine_bottles_01`（旧酒瓶）→ `/assets/models/wine_bottles_01/`
- 地面使用 Poly Haven 的 `grass_ground` 可平铺材质（CC0 1.0），颜色 / 法线 / ARM 三张贴图位于 `/assets/textures/grass_ground/`。
- 玩家角色为第一人称视角，场景中不存在玩家可视网格，无需外部角色模型与骨骼动画。
- 物理世界由 Rapier（Apache-2.0）本地编译的 WASM 提供，不运行时拉取境外 CDN。
- 上述资源的本地路径与逐文件 md5 摘要登记在 `src/assets/registry.ts` 的 `checksums` 字段，构建后可对照 `dist/assets/` 复算。

## 二、允许下载的 3D 资源来源

| 来源 | 协议 | 署名要求 | 备注 |
| --- | --- | --- | --- |
| Kenney (kenney.nl/assets) | CC0 1.0 | 无强制署名，建议保留致谢 | 低多边形道具、角色、场景包 |
| Quaternius (quaternius.com) | CC0 1.0 | 无强制署名，建议保留致谢 | 模块化低多边形模型 |
| Poly Haven (polyhaven.com) | CC0 1.0 | 无强制署名，建议保留致谢 | 模型、HDRI 环境、贴图 |
| OpenGameArt.org | 逐条核对：CC0 / CC-BY-4.0 / CC-BY-SA-4.0 | CC-BY 必须保留作者与协议；CC-BY-SA 衍生作品同协议 | 每个模型单独查看许可页，禁止只看标签 |
| Sketchfab 创作者发布页 | 逐条核对模型授权 | 以模型页面标注的许可证为准 | 仅选择明确标注可商用/可修改的条目 |

## 三、禁止使用的资源

- 来源未标注协议、授权不明的模型与贴图。
- 从商业游戏、影视、动画中提取或反编译的资产（含角色、场景、音效、配乐）。
- 任天堂、迪士尼、世嘉等公司持有版权的角色与素材，包括第三方"复刻/改版"资源包。
- 篡改原始版权声明、把他人授权信息洗除后再分发的资源。

## 四、引用规则

1. 新增模型必须先在 `src/assets/registry.ts` 的 `ASSET_REGISTRY` 登记：作者、来源、协议、署名文本、本地路径与文件校验摘要。
2. CC-BY / CC-BY-SA 资源必须在应用致谢页与产物包 `NOTICE` 中保留作者与协议声明。
3. 模型文件优先下载到 `public/assets/models/` 本地引用；运行时只允许访问登记册内的地址，未下载的备选来源禁止外联加载。
4. 音频仅限 CC0 或自行创作/已获授权的曲目；禁止收录商业流行歌曲及其 AI 翻唱版本。

## 五、模型文件结构约定

1. Poly Haven 的 1k glTF 包为「贴图目录 + bin + gltf」三段结构，`gltf` 内的图片引用是 `textures/xxx.jpg` 相对路径。下载时必须保留 `textures/` 子目录层级，否则 Three.js 会在控制台报图片 404 并退化成白模。
2. 贴图统一使用 1k 档位：单件道具 1.5–3.8 MB，可控制在首屏可接受的加载时间内；8k 档位单张贴图可达 50 MB，禁止引入。
3. `wine_bottles_01` 的多语言酒标贴图一并打包（共 14 张 1k 贴图），因为模型材质直接引用它们，缺一张就会出现紫红缺纹理块。

## 六、依赖许可

- three.js：MIT License
- Rapier (`@dimforge/rapier3d-compat`)：Apache-2.0 License
- TypeScript：Apache-2.0 License
- Vite：MIT License

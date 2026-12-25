# 人类OS（HumanOS）

线上试玩：<https://ruanmingze.github.io/human-os/>　·　仓库：<https://github.com/RuanMingze/human-os>

以操作系统隐喻呈现的生活模拟器。启动即出生，睡眠即休整，关机即终局。

## 核心设定

| 系统概念 | 游戏内映射 |
| --- | --- |
| 启动日志 | 一生只播放一次的出生自检流程；恢复运行不重复出生日志 |
| 壁纸层 | 眼睛看到的第一人称 3D 视野：真实扫描道具、草地地面、投影与渐变天穹，随身体体征变化基调 |
| 桌面唯一应用 | 超级终端（bodyctl），读取与管理身体状态 |
| 记忆管理器 | 查看、检索、新建、修改、删除记忆，调整记忆优先级与情绪权重 |
| 持有物品 | 场景内靠近物件自动拾取，同类一生只持有一件，可丢弃 |
| 主线剧情 | 开篇感知 → 自我照料 → 回望取向三章，分支条件结合记忆与体征 |
| 随机事件 | 清醒状态下按间隔、概率与权重抽取一次性 / 可重复世界事件 |
| 睡眠 | 推进固定时长、恢复精力、整理低优先级记忆 |
| 关机 | 终局：生命档案归档，状态不可恢复为清醒 |

## 技术栈

- 构建：Vite 6 + TypeScript 5（严格模式）
- 渲染：Three.js 0.170（本地依赖，无运行时 CDN）
- 物理：Rapier 3D WASM（`@dimforge/rapier3d-compat`，本地打包，Apache-2.0）
- 持久化：IndexedDB（生命档案 / 记忆 / 持有物品 / 终局存档四个仓库）
- 包管理器：pnpm

## 快速开始

```bash
pnpm install
pnpm dev              # 开发服务器
pnpm assets:verify    # 核对 public/assets 里的 CC0 素材是否齐全且摘要一致
pnpm build            # 类型检查 + 生产构建，产物在 dist/
pnpm preview          # 预览生产构建
```

`public/assets` 里的模型与贴图是本仓库的一部分，克隆后即可直接构建，构建过程不需要访问任何外部素材站。
若单独删空过该目录，用 `pnpm assets:fetch` 按登记册从 Poly Haven（CC0）重新拉取。

### 线上试玩与部署

线上站点由 GitHub Actions 构建后发布到 GitHub Pages，推送 `main` 即触发：

```bash
git push origin main      # 触发 .github/workflows/deploy-pages.yml
```

工作流顺序：安装依赖 → 校验并补齐 CC0 素材 → `tsc --noEmit` → `vite build` → 上传产物 → 发布 Pages。
`vite.config.ts` 的 `base` 为相对路径，同一个 `dist/` 既能放在域名根目录，也能放在 `/<仓库名>/` 子路径下运行，
不需要为两种部署形态各打一次包。

## 目录结构

```
src/
├── config/        # 常量：体征区间、优先级分级、时间换算、玩家与边界、检索权重、事件节奏、道具配置
├── core/          # 领域类型、事件总线、IndexedDB 持久化、生命周期服务、工具
├── sim/           # 体征模型、Rapier 物理世界、步行控制器、Three.js 视野场景
├── story/         # 剧情引擎、三章主线脚本、随机事件池、事件调度器
├── apps/          # 超级终端、记忆领域服务、记忆管理器、库存领域服务、库存抽屉、备份服务、剧情面板
├── ui/            # 桌面协调层、自绘模态对话框、抽屉、Toast、DOM 工具、样式
└── assets/        # 合规资源登记册与授权清单
```

## 终端指令

| 指令 | 作用 |
| --- | --- |
| `help` | 列出全部指令 |
| `status` | 读取当前体征读数 |
| `chapter` | 查看当前剧情节点 |
| `memories` | 打开记忆管理器 |
| `inventory` | 打开持有物品库存抽屉 |
| `record <内容>` | 记录一条手动记忆 |
| `backup` | 导出当前一生档案为 JSON 文件 |
| `import` | 从 JSON 备份文件导入档案 |
| `sleep` | 进入睡眠（需确认） |
| `shutdown` | 关机终局（需确认） |
| `clear` | 清空终端输出 |

## 步行与拾取

- 移动：桌面端 `W / A / S / D` 或方向键；触摸端按住画面任意位置拖动即可，摇杆会以落点为圆心浮起。
- 触控摇杆按幅度给速：推一半就走一半速度，幅度低于死区视为站立，手指静止不会让角色漂移。
- 场景内靠近未拾取物件（水平距离小于 1.1 米）自动入库；同类物品重复拾取不重复入库。
- 场景内五件道具全部是本地 GLTF 真实扫描模型（笔记本、纸箱、石子、小花、旧酒瓶），来自 Poly Haven，CC0 1.0。
- 首屏会先经过一段「视野对焦中」的遮罩，等模型与贴图全部解码完成才揭开，避免看到加载中的占位物。
- 集显设备帧率不足时会自动降档：先降阴影分辨率与像素比，再必要时关闭实时阴影。

## 移动端

界面按指针类型与视口宽度两套条件适配，不需要单独的移动版页面：

| 场景 | 桌面 | 触摸设备 |
| --- | --- | --- |
| 移动 | 键盘 WASD | 浮动摇杆（Pointer Events，带死区与幅度限速） |
| 顶栏体征 | 单行五条 | 竖屏拆两行：时钟与状态一行、五条体征压成一行等宽 |
| 应用入口 | 左侧竖排图标坞 | 右下角单个入口，避开拇指操作区 |
| 终端 | 居中窗口 760px | 全屏，标题栏带收起按钮，软键盘不自动弹起 |
| 记忆管理器 | 右侧窗口与终端停靠 | 顶栏之下铺满，终端自动让位 |
| 剧情面板 | 右下 380px | 贴底抬高一个图标高度，可折叠，拇指区留给摇杆 |

静态托管（GitHub Pages 背后的 CDN）会间歇返回 503，实测 4 次请求里能命中 2 次。为此做了两级兜底：模型与贴图加载带三次重试与线性退避（`withAssetRetry`），入口脚本与样式表加载失败时由 `index.html` 内的内联脚本自动重建请求，三次仍失败才显示带「重新接入」按钮的可读提示，而不是停在白屏。

触摸端还处理了三件 Safari 特有的事：`100dvh` 贴合地址栏、`viewport-fit=cover` 与安全区留白、以及 WebGL 上下文被系统回收时的提示层（`webglcontextlost` / `webglcontextrestored`，恢复失败给出重载入口，档案都在 IndexedDB 里不会丢）。

## 窗口布局

桌面只有两处可展开的界面层：超级终端与记忆管理器。两者同时打开时，终端自动靠左收缩（`terminal--docked`），应用图标让到左下（`desktop--docked`），记忆管理器以右上锚点展开，互不遮挡；关闭记忆管理器后终端回到屏幕中央。库存以右侧抽屉呈现，`Esc` 或遮罩点击关闭。

## 界面截图

线上 GitHub Pages 部署（`https://ruanmingze.github.io/human-os/`）的实际首屏，子路径部署与素材加载均已验证：

![线上首屏](07-live-pages.png)

手机竖屏与 iPad 横屏（触摸设备自动切换布局，剧情面板可折叠）：

![手机竖屏](08-mobile-iphone.png)

![iPad 横屏](09-mobile-ipad.png)

移动端全屏终端与线上实拍（终端压在剧情面板之上，窄屏用实色底避免顶栏透出残影）：

![移动端终端](10-mobile-terminal.png)

![线上移动端](11-mobile-live-iphone.png)


| 文件 | 画面 |
| --- | --- |
| `01-desktop.png` | 出生后的第一人称视野：草地地面、真实道具与投影、渐变天穹、体征顶栏、唯一应用图标、第一章剧情面板 |
| `02-terminal.png` | 超级终端 `status` 输出的五条体征读数 |
| `03-memory-manager.png` | 记忆管理器：检索、记忆卡片、优先级调整与删除；终端已靠左停靠 |
| `04-inventory.png` | 持有物品抽屉与拾取 Toast |
| `05-shutdown-confirm.png` | 自绘关机确认框 |
| `06-death.png` | 终局覆盖层与墓志铭 |

## 渲染管线

- 光照：平行光（PCFSoft 阴影）+ 半球光补背光 + `RoomEnvironment` 环境反射（PMREM）。
- 场景：360m 天穹着色器（顶部/地平线双色插值）、400m 草地平面（`grass_ground` 可平铺材质，法线与 ARM 贴图）。
- 道具：GLTF 实例克隆（材质独立、几何共享），按最长边归一化到各自配置的 `visualSize`，底面与碰撞盒平齐。
- 画质：3 秒窗口实测帧率，低于 24 fps 降阴影到 512² 与 1 倍像素比，低于 16 fps 关闭实时阴影。

## 资源合规

3D 模型、贴图、音频的来源与协议见 `src/assets/RESOURCES-LICENSES.md`。引入外部资源前必须先在登记册中写明作者、来源、协议与署名文本，模型下载到本地引用，运行时不依赖境外 CDN。

## 工程约束

- 不使用浏览器原生 `alert` / `confirm` / `prompt`，所有阻断式交互走自绘模态对话框；非阻断反馈走 Toast。
- 不引用被禁 CDN；第三方库全部本地安装并随产物打包。
- 持久化写入串行化，时钟推进只更新内存态，按间隔 flush 落库，避免写事务积压。

## 验证脚本

`scripts/verify/` 内置 Playwright 回归与截图脚本，直接驱动生产产物：

```bash
pnpm build
pnpm preview --port 4173        # 另开一个终端
python3 scripts/verify/regress.py   # 端到端回归，失败时退出码非 0
python3 scripts/verify/shots.py     # 生成工程根目录 01–06 截图
```

脚本会等 `.topbar` 出现、再等 `.view-loading` 遮罩消失，确保断言与截图都发生在真实资产就绪之后。

移动端布局与触控检查（iPhone 390×844 实测，触摸推杆 22 秒后成功走到道具并入库）：

```bash
python3 scripts/verify/mobile.py   # 需要预览服务已在 4173 端口运行
```

验证子路径部署（模拟 GitHub Pages 的 `/<仓库名>/` 形态）：

```bash
pnpm build
mkdir -p /tmp/pages-sim && cp -r dist /tmp/pages-sim/human-os
python3 -m http.server 4180 --bind 127.0.0.1 --directory /tmp/pages-sim
# 浏览器打开 http://127.0.0.1:4180/human-os/
```

# 项目记忆（HumanOS / 人类OS）

本文件用于跨会话保留上下文，避免重复决策。对外文档不出现内部拟人化称呼。

## 项目目标

生活模拟器，操作系统风格。启动日志一生只有一次；壁纸层=第一人称视野；桌面唯一应用=超级终端管理身体；特色=记忆管理器（删除/修改/调优先级/检索/联想）；关机=死亡，睡眠=睡觉。要求完整、非简化、合法 3D 资源、剧情、物理引擎、步行与拾取、多章主线、随机事件、库存与备份。

## 已定技术选型（用户确认）

- 平台：Web 浏览器端
- 渲染：Three.js 0.170（本地依赖，禁 CDN）
- 物理：@dimforge/rapier3d-compat 0.14（WASM 本地打包，Apache-2.0）
- 构建：Vite 6 + TypeScript 5 严格模式；包管理器 pnpm
- 持久化：IndexedDB 四仓库（profile / memories / inventory / death-archive），库版本 2

## 硬性约束（来自项目规则，必须遵守）

- 禁止 CDN：jsdelivr、qweather、yunzhiapi 不可用；openweathermap 可用。三方库全部 pnpm 本地安装打包。
- 禁止浏览器原生 alert / confirm / prompt，全部走 src/ui/dialog.ts 自绘模态；非阻断反馈走 toast.ts。
- 代码不得出现「// 简化」「// 这里可以 xxx」类占位注释；功能必须完整。
- Node 项目用 pnpm。
- 技术文档按固定模板写：「为了解决【约束X】，采用【方案Y】；当前完成【能力A】，适合【规模】；边界【限制B】，后续【能力C】按【路线Z】扩展」。
- 对外产物/文档不出现内部拟人化称呼。

## 已完成模块

- 持久化层：IndexedDB 封装、写事务串行链、档案/记忆/物品/终局归档、重置当前生命（清库存）。
- 生命周期：born/active/sleeping/dead 状态机；tick 只更新内存态，每 2 秒 flush 落库；健康归零自动终局；主动关机归档。
- 体征：精力/情绪/饥饿/社交/健康，清醒衰减、睡眠恢复、低体征连带惩罚。
- 3D 视野：人眼高度相机、体征驱动色调/雾气/抖动；已下载两个 Poly Haven CC0 道具（笔记本、纸箱）本地 GLTF 加载，其余程序化占位。
- 步行物理：玩家位置运动学胶囊刚体，WASD/方向键，真实帧间隔积分，边界钳制；可拾取道具为固定刚体不被推飞。
- 超级终端：help/status/chapter/memories/inventory/record/backup/import/sleep/shutdown/clear，命令历史上下键。
- 记忆管理器：卡片列表、查看、编辑（标题/正文/优先级/标签）、五级优先级升降、删除确认、关键词检索过滤、同标签联想、睡眠整理淡化。
- 库存：同类一生一件、缓存与事件广播、抽屉面板查看与丢弃。
- 备份：JSON 导出（档案/记忆/库存/归档，格式版本 1）、校验标识与版本、导入重置后写回、失败提示。
- 剧情引擎：节点/分支/条件/效果/物品奖励；条件支持记忆标签、记忆数量、体征上下限；终点节点可声明接续入口与条件做章节流转。
- 主线三章：opening-awake → opening-body|opening-room → opening-desktop → care-intro → care-* → care-reflection → meaning-intro → meaning-* → meaning-reflection。
- 随机事件池：8 个事件（含 2 个 once 物品奖励），调度器按间隔 14s、概率 0.35、最小间隔 180s、权重抽取，once 去重。
- UI：自绘对话框、侧边抽屉（Esc 挂 window）、Toast 四类、剧情面板（代际防重入）。
- 合规资源：登记册含本地路径与 md5 摘要；Kenney/Quaternius 为未打包备选来源，禁止外联。

## 踩过的坑（已修复，勿回退）

1. **IndexedDB 写事务积压**：主循环每帧 tick 都写库，readwrite 事务在本环境耗时长，写链堵死后续用户操作。修复：tick 只改内存标脏，flush 间隔 2 秒落库；写操作走串行链。
2. **对话框被上一次 Enter 激活**：终端输入框按 Enter 提交指令，对话框弹出后首按钮自动聚焦，残留 Enter 激活聚焦按钮导致确认框被自动点掉。修复：openDialog 延迟到宏任务再聚焦首按钮；关闭统一走 onClose 回调解析 Promise。
3. **story-panel 重入竞态**：事件触发异步 render 时清空 DOM，旧节点引用与过期异步回调错乱。修复：renderToken 代际校验，过期异步结果丢弃，actionList 每次新建。
4. **抽屉 Esc 监听挂在 backdrop**：焦点在终端输入框时按键不经过遮罩，Esc 关不掉抽屉。修复：keydown 监听改挂 window，关闭时移除。
5. **记忆检索误召回**：打分含恒定基础分，零关键词命中的记忆也被 score>0 保留。修复：拆出 hit 判定（关键词/标签命中或联想命中），过滤只保留 hit 条目，基础分仅用于排序。
6. **玩家步行速度被动态刚体接触约束衰减**：dynamic 玩家胶囊受地面接触与摩擦约束，主动速度被吃到约 0.55 m/s（目标 3.2）。修复：玩家改位置运动学刚体，控制器记录水平速度，step 内按真实帧间隔 setNextKinematicTranslation 积分；位移不再受物理步长 clamp 限制。
7. **道具被玩家撞飞导致错过拾取**：dynamic 道具被运动学玩家撞飞下沉，拾取判定读刚体位置时距离已超限。修复：道具改 fixed 刚体，位姿保持出生位置，靠近即拾取。
8. **Rapier 非兼容包 WASM 绑定失败**：`@dimforge/rapier3d` 独立 wasm + glue 在当前 Vite 插件链下，导出函数未绑定，浏览器抛 `rawintegrationparameters_new` 未定义，场景未挂载。结论：回退官方 compat 包保证运行时正确；独立 WASM 外置作为已识别边界，后续须先跑通实例化与导出绑定再切换。

9. **GLTF 直接复用 `gltf.scene` 导致互相污染**：多处引用同一资产时，位姿写入与 `dispose` 会计入其它引用点，表现为模型跑到别处或几何体被销毁后变黑。修复：登记册缓存原始 GLTF，`instantiate` 返回 `clone()` + 克隆材质；场景侧 holder Group 承担刚体位姿，共享几何在释放时保留（`disposeGeometry=false`），克隆材质必须销毁。
10. **按高度归一化让扁平器物被放大**：活页本、纸箱这类长宽远大于高度的模型，按高度缩放到 0.62m 会得到数米宽的体积。修复：按包围盒最长边归一化，并把模型底面下移半个碰撞盒，与刚体底面平齐。
11. **两个居中窗口互相遮挡**：终端与记忆管理器都用 `left/top 50% + translate` 居中，同时打开时叠成一团、下层文字从上层边缘透出。修复：记忆窗口改右上固定锚点，终端加 `terminal--docked` 靠左收缩，图标 dock 靠左下；注意 `.terminal--docked` 必须写成 `.terminal.terminal--docked` 才压得住 `.terminal` 的居中规则。
12. **地形平面露出边缘**：48m 地面在雾距之外会露出直边，形成一道假地平线。修复：地面扩到 400m，雾距 `near 9 / far 50`，让地平线由雾自然淡出；天空明度按 `setHSL` 写的是线性值，输出到 sRGB 会被抬亮，压到 0.09 量级才得到暗调夜景。

13. **首屏露出占位方块**：模型异步加载，3 秒内看到的全是程序化彩色方块；截图脚本固定等 3 秒也会拍到方块。修复：`spawnProps` 用 `Promise.all` 等全部资产就绪，`init` 末尾解除 `.view-loading` 遮罩；验证脚本必须先等 `.topbar` 再等遮罩消失，直接 `wait_for_selector('.view-loading', state='detached')` 对"元素还不存在"会立刻通过，等于没等。
14. **模型不带影子**：`holder.traverse` 写在 `holder.add(normalized)` 之前，遍历的是空 Group，模型网格永远拿不到 `castShadow`。修复：先 add 再 traverse；同时 `sun.castShadow`、地面 `receiveShadow` 必须一起开，否则只有光没有影。
15. **遮罩吃掉点击**：`.view-loading` 若只做淡出不移除，`pointer-events` 会拦住所有点击，Playwright 报 `ElementHandle.click: Timeout` 且日志停在 "performing click action"。修复：淡出 520ms 后 `remove()`，并给 `.view-loading--done` 加 `pointer-events: none`。
16. **Poly Haven 贴图目录**：1k glTF 包内图片引用是 `textures/xxx.jpg`，下载脚本若按文件名平铺会把贴图丢在根目录，Three.js 报 404 并退化成白模。修复：下载时保留 `textures/` 层级，或用脚本把根目录 jpg 归位到 `textures/`。
17. **软渲染环境误判低帧**：headless Chromium 走 SwiftShader，帧率极低，一档阈值直接触发"关闭阴影"，截图里看不到任何投影。修复：降级改两档（先降分辨率与像素比、再关阴影），阈值 24/16 fps，窗口 3 秒；验证截图时优先让画面停在一档而非二档。

18. **整套阴影完全不出现**：改了 `sun.shadow.camera.left/right/top/bottom` 之后没有调用 `updateProjectionMatrix()`，阴影相机仍按默认 2×2 米视锥渲染，全场只有一块极小区域有影子。修复：设完边界立即刷新投影矩阵；另外人眼高度几乎看不到背光影子，太阳要放到侧向低位，投影才会横向铺开。
19. **自定义天穹发白**：`ShaderMaterial` 不会自动追加 `<tonemapping_fragment>` 与 `<colorspace_fragment>`，颜色按线性值直写 sRGB 缓冲，整片天空发白发灰、地平线出现亮带。修复：片元着色器末尾手动 include 这两段。
20. **地面像糊了一层泥**：原始 `grass_ground` 是偏枯黄的干草地扫描，直接平铺又叠加 110 次重复，远看是一块褐色涂抹。修复：上屏前在 1024² 画布上做一次通道偏色 + 提亮，把地表调成草甸；再用两层不同尺度的宏观色斑贴图乘算，打散平铺规律；最后铺一层实例化十字草叶（微风顶点动画、逐株色差与歪斜）。
21. **同一道具被重复入库**：`onPickup` 回调里 await IndexedDB 写入，期间后续帧仍在触发拾取，库存里出现 8 个「一朵小花」。修复分两层：场景侧 `pendingPickupSince` 同步占位（3 秒看门狗兜底），调用侧再用 `Set<kind>` 做硬去重；拾取判定也从点检测改成「上一采样点到当前点」的线段扫掠，低帧率下不会跨过道具。
22. **帧率固定档位**：`?quality=high|low` 可钉住画质，截图脚本用 high 拿满画质画面；软件渲染下每帧 3–4 秒，任何依赖实时位移的断言都必须按真实时间分段推进并以「库存已落库」等持久状态判断，不能等几秒就消失的 Toast。

## 待办 / 边界

- 尚未：第一人称手臂/手持物、可推动物理道具、云同步、语义向量检索、多 NPC 社交、对话树编辑器/变量系统。
- 第一人称视角不渲染玩家自身网格；若后续要做"低头看见身体"，需要接入带动画的角色模型，动画通道已在 registry 的 `LoadedModel` / `AnimationMixer` 预留。
- 生产构建：`pnpm build`；调试句柄仅 DEV 暴露在 window.__humanOS（storyEngine/lifecycle/memoryStore/physicsWorld/dialog）。
- 测试方式：Playwright 打开 dev 服务器，清 IndexedDB（deleteDatabase('human-os-db')）后复测全流程；抽屉开着时遮罩拦截终端点击，需 Esc 关闭后再操作。

## 关键文件索引

- 入口：src/main.ts
- 生命周期：src/core/lifecycle.ts；持久化：src/core/storage.ts
- 视野/物理/控制器：src/sim/view-scene.ts、src/sim/physics-world.ts、src/sim/player-controller.ts
- 终端：src/apps/terminal.ts；记忆：src/apps/memory-store.ts、memory-manager.ts
- 库存/备份：src/apps/inventory-store.ts、inventory-panel.ts、backup.ts
- 剧情：src/story/engine.ts、event-scheduler.ts、random-events.ts、scripts/
- 对话框/抽屉/Toast：src/ui/dialog.ts、drawer.ts、toast.ts；桌面：src/ui/desktop.ts
- 架构文档：docs/ARCHITECTURE.md；资源合规：src/assets/RESOURCES-LICENSES.md

## 本轮新增（部署形态）

- 资源路径不能写死 `/assets/...`：`vite.config.ts` 的 `base: './'` 只改 HTML 里的引用，TS 里手写的绝对路径不会被改写。
  统一走 `src/assets/registry.ts` 的 `resolveAssetUrl()`，它基于 `import.meta.env.BASE_URL` 拼接；新增资源时必须用它，不要再拼裸路径。
- 地面贴图基准路径 `'assets/textures/grass_ground'` 已去掉前导斜杠，`loadRegisteredTextureSet` 内部同样走 `resolveAssetUrl`。
- 子路径验证方法：把 `dist` 复制成 `/tmp/pages-sim/human-os`，`python3 -m http.server 4180 --directory /tmp/pages-sim`，
  打开 `http://127.0.0.1:4180/human-os/`，断言 HTTP >= 400 的请求数为 0、`.view-loading` 已释放。根路径跑通不代表子路径跑通。
- 二进制（png/jpg/gltf/bin/mp4）无法经 GitHub 文本接口提交，素材要么随仓库用 Git 通道推送，要么由 CI 现拉；
  `scripts/fetch-assets.mjs` 的 `include` 键必须原样保留（含 `textures/` 前缀），否则 glTF 内部引用 404 退化成白模。
- `pnpm exec` 在无网/离线校验场景会触发安装检查而失败，脚本一律直调 `./node_modules/.bin/*`。

## 发布通道的坑（GitHub）

- 客户端导出的文件走服务端 download-audit，非企业账号直接 skipped，用户端永远拿不到包；交付整包必须走 Git 通道或在线站点。
- GitHub 拒绝 OAuth App 推送 `.github/workflows/*.yml`：必须带 `workflow` scope，否则报 `refusing to allow an OAuth App to create or update workflow`。
  授权命令：`gh auth login --hostname github.com --web -s workflow`；`gh auth logout -h github.com` 先清旧 token，否则沿用旧 scope。
- `pnpm/action-setup@v4` 不能同时传 `version` 与 package.json 的 `packageManager`，会报 `ERR_PNPM_BAD_PM_VERSION`；只保留 packageManager 字段。
- `actions/configure-pages@v5` 的 `enablement: true` 在仓库从未启用过 Pages 时会报 `Resource not accessible by integration`，
  GITHUB_TOKEN 建不了 Pages site。用账号权限先建：`gh api --method POST repos/<owner>/<repo>/pages -f build_type=workflow`，之后 workflow 正常。
- Pages 站点地址固定为 `https://<owner>.github.io/<repo>/`，与 `vite.config.ts` 的 `base: './'` 配合，无需按环境重打包。
- 首次 `gh auth login` 的浏览器打开一定失败（容器无 dbus），但不影响 device flow，终端里照样完成轮询，日志里 `Failed opening a web browser` 可忽略。

## 移动端支持

- 触控只走 `PlayerController.setVirtualAxes()`，不另建移动逻辑；键盘有输入时键盘优先，避免外接键盘与摇杆互相打架。
- 摇杆用 Pointer Events，`pointerdown` 必须 `{ passive: false }` 并 `preventDefault()`，否则 iOS 会先滚动再取消手势。
- 鼠标 (`pointerType === 'mouse'`) 一律不接管，桌面端点击画面不产生位移，保持原有手感。
- `canvas { touch-action: none }` + `body { overscroll-behavior: none }` 是拖动不带动页面的前提；
  `input/textarea` 在触控设备上的字号必须 ≥16px，否则 Safari 聚焦时会自动放大整页。
- 竖屏顶栏必须两行：`flex-wrap: wrap` + `.topbar-vitals { flex: 1 0 100%; flex-wrap: nowrap }`，
  `vital-track` 的 `min-width` 必须放开到 0，靠收缩而不是折行，否则会顶开下面的剧情面板。
- 终端在触控设备上不自动聚焦（软键盘会盖住整个画面），由 `focusIfPointerFine()` 按指针类型决定。
- 全屏窗口必须有明确退出按钮：`TerminalApp.hide()` 只加 `data-hidden`，实例与输出历史都保留。
- 软渲染环境下，验证脚本里所有"等固定毫秒再看结果"的写法都不成立：关机对话框、终局覆盖层分别要轮询 20s / 90s
  （终局要等 IndexedDB 归档写事务，实测本机 15 秒才置 `data-visible=true`）。这不是产品缺陷，是测试环境帧率问题。

## 静态托管的坑（GitHub Pages / Fastly）

- CDN 会间歇 503：实测同一 URL 四次请求里两次 503、一次连接直接失败，不是路径或权限问题，别去改配置。
- 资源加载必须有重试（`withAssetRetry`，三次、320ms 线性退避），否则一次 503 就让模型退化成占位方块。
- 入口脚本/样式表也要兜底：`index.html` 内联脚本监听 `error`（capture 阶段，target 是 script 或 link），
  按 `?retry=N` 重建请求，三次失败才显示带重载按钮的提示，避免白屏。
- 层级坑：`.terminal` 根元素只有 `.terminal` 类、不带 `.window`，窗口与剧情面板同属 `.window-layer` 层叠上下文，
  层级必须按「本层内数值」判断。窗口给 2、剧情面板给 1，移动端全屏时剧情面板才会真正被盖住；
  窄屏全屏窗口必须用实色底（`--color-panel-solid`），半透明会让顶栏与体征条在终端背后透出残影。


# Lanlu · Rhine Lab UI（莱茵生命风格自定义 WebUI）

面向 [Lanlu（兰鹿）](https://github.com/copurxia/lanlu) 的第三方自定义前端皮肤。  
以《明日方舟》**「莱茵生命（Rhine Lab）」** 科研终端美学为核心，结合 Liquid Glass 光学材质与物理弹簧动效，对 Lanlu 全部主要页面与交互进行了深度视觉重构。支持通过 Docker 只读卷直接挂载替换官方前端，**无需修改 Lanlu 后端代码**。

---

## 页面效果展示（Showcase）

> **展示区说明**：以下 GIF 动图展示位暂留空，作者后续有空时将陆续补充各页面的实际录屏效果（登录解锁、画廊转场、阅读器交互、设置档案库与液态玻璃实时调节等）。  
> 如需提前体验完整效果，可直接下载 [Releases](../../releases) 成品包部署，或在本地运行 `pnpm dev:mock` 离线启动模拟后端预览。

| 模块 | 展示预览（GIF 占位） | 亮点说明 |
| :--- | :---: | :--- |
| **登录终端 & 解锁过场** | `<!-- TODO: 替换为登录页 3D 雕塑 + 认证解锁 GIF -->`<br>*待上传 GIF* | 3D 莫比乌斯环组装、指纹/头像故障扫描、黑橙警戒拒绝与全屏解锁帷幕 |
| **首页画廊 & 视图切换** | `<!-- TODO: 替换为首页多视图切换与封面飞行 GIF -->`<br>*待上传 GIF* | 多视图无缝切换、等高线山脊转场、封面光学 FLIP 共享元素飞行 |
| **漫画 / 媒体阅读器** | `<!-- TODO: 替换为阅读器与弹簧刻度滑块 GIF -->`<br>*待上传 GIF* | 单页 / 条漫 / 视频 / 音频阅读，阻尼弹簧标尺进度条与沉浸自动隐藏工具栏 |
| **设置档案库（Vault）** | `<!-- TODO: 替换为设置库启动与液态玻璃调节 GIF -->`<br>*待上传 GIF* | 独立启动扫描过场、数据卡带模块、3D 线框地球仪与液态玻璃实时光学工作室 |

---

## 核心 UI 功能

在完整兼容 Lanlu 原生 `/api/*` 功能的基础上，本皮肤提供以下界面能力：

1. **科研终端登录与多因子认证（`/login`）**
   - 支持账号密码登录、Passkey（WebAuthn）、TOTP 动态口令与恢复码认证。
   - 支持日间科研纸白（Lab）与夜间黑曜（Night）双套登录视觉主题切换，实时显示 CapsLock / NumLock 状态、登录尝试/拒绝统计与终端时钟。
   - 自动缓存并展示用户头像（无头像账号自动回退至莱茵几何默认头像）。
2. **多视图归档画廊与检索（`/`、`/library`、`/source`、`/tankoubon`）**
   - 内置多种浏览视图：瀑布流（Masonry）、网格卡片（Grid）、列表（List）、频道预览（Channel）、动态流（Tweet）。
   - 支持标签高级检索、智能筛选（Smart Filters）、合集（Tankoubon）管理、随机推荐栏、多选批量编辑（Batch Edit）、右键/快捷操作菜单与元数据在线编辑。
3. **归档详情页与全功能阅读器（`/archive`、`/reader`）**
   - 详情页提供分组标签折叠、阅读进度卡片、合集归属与章节/页面预览列表。
   - 阅读器支持单页翻页、条漫虚拟滚动（Webtoon）、视频与音频播放、自动翻页（AutoPlay）、滚轮/键盘快捷键导航、缩略图侧边栏、媒体信息浮层与逐页编辑。
4. **莱茵档案库式系统控制台（`/settings/*`）**
   - 覆盖账户安全、分类管理、定时任务（Cron）、插件管理与安装、智能筛选器、标签管理、任务池、用户管理、统计图表（阅读趋势与词云）、系统设置及服务器信息。
   - 集成 **干员身份铭牌（Operator ID Badge）** 与 **实时旋转 3D 线框等高线地球仪（Operator Globe）**。
5. **Liquid Glass 液态玻璃外观工作室（系统设置内）**
   - 分 **材质（Material）**、**光学（Optics）**、**几何（Geometry）** 三大维度实时调参，并提供**实时交互玻璃预览台（Live Glass Preview）**：
     - 面板/浮层模糊度（Blur）与底色实度（Tint）多档预设与无级微调；
     - **RGB 棱镜色散滤镜（Chromatic Dispersion）** 与 **菲涅耳高光强度（Fresnel Specular）** 调节；
     - 边角几何形态切换：**莱茵缺角（Chamfer） / 极简直角 / 苹果规范（Apple HIG） / 极致圆润**；
     - 内置 GPU 性能档位与 DPR 上限控制、自定义分类行分页条数，兼顾颜值与帧率。
6. **全局音效与本地化体验**
   - 内置 10 套莱茵终端交互音效（`boot_unlock`、`ring_pulse`、`ui_click`、`ui_confirm`、`ui_toggle`、`panel_open`、`panel_close`、`ui_alert`、`error_braam`、`exit`），支持顶栏一键静音/开关。
   - 全站中/英双语切换，严格使用本地部署字体（`Novecento Wide`、`Frutiger`、`Bender`、`SimplifiedChineseHW`），不依赖 Google Fonts，断网或纯内网 NAS 也能正常加载。

---

## 动效与视效工程细节

本皮肤在交互动效上做了大量底层定制，并全程遵循 `prefers-reduced-motion` 无障碍降级规范：

- **Three.js GLSL 程序化 3D 莫比乌斯雕塑（`RhineSculptureStage`）**
  - 登录页中央由自定义顶点/片元着色器驱动的立体叶片环构成，支持**入场逐片生长组装（`uAssemble` + `easeOutBack`）**、**沿环传播的脉冲光波（`uPulse`）**、**鉴权错误时的局部扰动失序（`uDisorder`）**、**验证通过时的对齐收束（`uAlign`）** 以及 **解锁离场时的径向剥离消散（`uDissolve`）**；在不支持 WebGL 的环境中自动平滑回退。
- **登录终端全流程编排（`rhine-login`）**
  - 包含分阶段入场时序（Logo 展开 → 认证刻度环旋转 → 3D 雕塑组装 → HUD 面板解码显现）、3D 锚点投影连线标注（`RhineCallouts`）、头像故障切片扫描（`RhineGlitchAvatar`）、输入错误时的黑橙警戒牌（`RhineWarningPlate` + `error_braam` 音效）以及登出返回时的多环刻度仪表盘回转动画。
- **光学精确封面飞行（`cover-flight.ts`）**
  - 在首页画廊（瀑布流 / 频道 / 动态流）与归档详情页之间跳转时，通过计算自然纵横比（natural aspect）与裁剪内边距的精确 FLIP 几何，实现**共享封面元素 0 像素误差飞行与圆角同步插值**，并在异步布局偏移时实时追踪目标矩形，避免常规 `object-fit: cover` 缩放跳变。
- **View Transitions 拓扑山脊过场与圆形主题擦除（`view-transition.ts` / `RhineRouteTransition`）**
  - 基于浏览器原生 View Transitions API 构建 101 点程序化等高线山脊帷幕（`ridgeGate`）与斜切快门扫光，服务于画廊切页、路由前进/后退转场；
  - 日/夜主题切换采用从点击坐标扩散的**圆形裁剪擦除动效（`rhine-theme-circle-wipe`）**。
- **档案库独立启动过场（`RhineVaultBootOverlay`）**
  - 进入/离开设置档案库时，顶栏收起并触发全屏莱茵扫描认证过场，支持点击/交互提前快速淡出，不阻断高频操作。
- **阻尼物理弹簧体系（`rhine-spring.ts`）**
  - **背景大气视差层（`RhineAmbientStage`）**：等高线地图、半调点阵与 120 刻度方位角瞄准星随鼠标指针呈阻尼弹簧微视差运动（纯 GPU `transform3d` 与 CSS 变量驱动，零 React 重渲染）；
  - **阅读器 & 外观设置弹簧标尺滑块（`RhineSpringRulerSlider` / `RhineElevationRulerSlider`）**：正弦渐变刻度尺配菱形游标，拖动时游标倾斜角度与瞬时速度实时耦合（`--rhine-ruler-lean`）；
  - **字符解码与数字滚动（`DecodeText` / `RhineDecodeTitle` / `RhineRollingNumber`）**：标题与计数变动呈现科研仪器解码跳字和滚轮翻数效果。
- **纯 SVG 无畸变 RGB 色散滤镜（`RhineLiquidGlassFilterHost`）**
  - 采用纯 `<feOffset>` + `<feColorMatrix>` + `<feBlend mode="screen">` 实现三通道棱镜色散，规避传统 `feDisplacementMap` 在大尺寸浮层与圆角边缘产生的拉伸切角瑕疵，并通过 1×1 预热哨兵节点减少首次渲染卡顿。

---

## 快速使用（推荐：直接下载成品包）

普通用户（尤其是 NAS / Docker 用户）**无需安装 Node.js 或自行编译**：

1. 前往本仓库右侧的 **[Releases](../../releases)** 页面，下载最新版 `lanlu-rhine-webui-*.zip` 并解压，得到 `rhine-webui/` 文件夹。
2. 将 `rhine-webui/` 放到你的 Lanlu 宿主机目录（例如与 `docker-compose.yml` 同级）。
3. 在 `docker-compose.yml` 的 `lanlu` 服务 `volumes` 中添加只读挂载：

```yaml
services:
  lanlu:
    volumes:
      - ./data:/app/data
      - ./rhine-webui:/app/data/webui:ro
```

4. 重启 Lanlu 容器，或在 Lanlu 管理后台「系统设置 -> WebUI 设置」中将自定义前端路径指向 `/app/data/webui` 即可生效。

---

## 本地离线预览与开发构建

如果你希望二次修改界面，或无需搭建 Lanlu 后端直接体验全部交互效果：

### 环境要求

- Node.js 20+
- pnpm 10+

### 1. 安装依赖

```bash
pnpm install
```

### 2. 脱离 Lanlu 后端离线热更新开发（推荐）

```bash
pnpm dev:mock
```

该命令会同时启动内置离线模拟 API 服务（`http://127.0.0.1:18082`）与 Next.js 开发服务器（`http://localhost:3000`）：
- 登录页输入**任意非空用户名和密码**即可体验完整解锁与跳转动效；
- 密码输入 `wrong` 或 `error` 可触发黑橙 `WARNING` 拒绝警戒动画；
- 用户名输入 `noavatar` 或 `guest` 可预览无上传头像时的默认几何头像样式；
- 首页多视图、筛选、右键编辑、内置 8 页漫画阅读器及设置面板均可完整交互。

### 3. 连接真实 Lanlu 后端联调

在仓库根目录新建 `.env.local`（已被 `.gitignore` 忽略，不会提交到仓库）：

```env
LANLU_API_PROXY=http://你的Lanlu服务地址:8082
```

然后启动开发服务：

```bash
pnpm dev
```

### 4. 构建静态成品包

```bash
pnpm build
```

构建产物输出在 `out/` 目录（自动生成 `.br` Brotli 预压缩文件），将该目录内容作为 `rhine-webui/` 挂载到 Lanlu 即可。如需预览静态成品，可执行 `pnpm preview:mock` 并访问 `http://127.0.0.1:8082`。

---

## 参考项目与致谢

本皮肤在设计构思、动效实现、光学材质与交互规范上参考并借鉴了以下优秀开源项目与官方映像作品，在此向各位原作者致以诚挚感谢：

| 项目 / 来源 | 地址 | 参考内容说明 |
| :--- | :--- | :--- |
| **Lanlu（兰鹿）** | [github.com/copurxia/lanlu](https://github.com/copurxia/lanlu) | 上游本体项目与基础前端工程架构（基于提交 `27c5e06` 修改） |
| **《明日方舟》特别映像 [莱茵生命：访问]** | [bilibili.com/video/BV1rr4y1b7sz](https://bilibili.com/video/BV1rr4y1b7sz) | 原 PV 视觉风格、莫比乌斯环雕塑、科研终端动效与配色核心灵感来源 |
| **RhineLabUI** | [github.com/LBEILC/RhineLabUI](https://github.com/LBEILC/RhineLabUI) | 莱茵生命实验室网页视觉体系与界面组件灵感参考 |
| **RhinE** | [github.com/ericzhang12111-cell/RhinE](https://github.com/ericzhang12111-cell/RhinE) | 莱茵主题排版、配色体系与主题化交互细节参考 |
| **YHMX** | [github.com/Yhmx6/YHMX](https://github.com/Yhmx6/YHMX) | 等高线山脊过场帷幕、阻尼弹簧标尺滑块、3D 线框地球仪与光学视差 HUD 动效参考 |
| **Rhine-Lab-Dashboard** | [github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard](https://github.com/Hanamiya-ruruka/Rhine-Lab-Dashboard) | 莱茵生命终端设置面板与控制台档案库界面布局参考 |
| **endfield-ui-skill** | [github.com/hhikr/endfield-ui-skill](https://github.com/hhikr/endfield-ui-skill) | 科研/工业风 UI 设计语言、转场节奏与交互规范参考 |
| **AndroidLiquidGlass** | [github.com/Kyant0/AndroidLiquidGlass](https://github.com/Kyant0/AndroidLiquidGlass) | Liquid Glass 液态玻璃材质参数体系、色散与菲涅耳高光设计理念参考 |

---

## 版权与开源声明

1. **开源协议**：本项目代码部分基于上游 [Lanlu](https://github.com/copurxia/lanlu) 修改，沿用其 [BSD 3-Clause License](./LICENSE) 开源协议；引用的第三方开源项目思路与组件均归各自原作者所有，请遵守对应项目的开源许可证要求。
2. **二创与素材版权声明**：本项目为个人非商业性质的爱好者二次创作与界面美化作品。所涉及的《明日方舟》、「莱茵生命（Rhine Lab）」相关视觉元素、图标样式与世界观设定版权归 **上海鹰角网络科技有限公司（Hypergryph）** 所有；部分本地字体文件仅供个人学习与非商业展示测试使用，如需用于其他用途请自行获取相应字体授权或替换为开源字体。
3. **非商业用途**：请勿将本项目及其打包产物用于任何形式的商业盈利、付费分发或侵权用途。若任何素材或引用涉及版权异议，请通过 Issue 联系，作者将在确认后第一时间处理或移除。

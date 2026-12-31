# lineage-viewer

简体中文 | [English](./README.en.md)

> A lightweight, framework-free Web Component for interactive table-level and column-level data lineage visualization.

lineage-viewer 是一个轻量、无框架依赖、可嵌入的数据血缘查看器。它使用原生 Web Component、Shadow DOM 和 SVG，仅需传入 JSON，即可在任意网页或前端框架中展示交互式表级与字段级血缘。

[![CI](https://github.com/0verme/lineage-viewer/actions/workflows/ci.yml/badge.svg)](https://github.com/0verme/lineage-viewer/actions/workflows/ci.yml) `TypeScript` · `Web Component` · `Zero runtime dependencies` · `Apache-2.0`

[在线演示](https://lineage.overme.cn) · [字段转换示例](https://lineage.overme.cn/demo.html?id=column-transform) · [JSON Playground](https://lineage.overme.cn/playground.html) · [快速开始](#快速开始) · [英文文档](./README.en.md)

[![官网精选喜鹊追溯与案例缩略图](docs/assets/demo-gallery.png)](https://lineage.overme.cn/)

独立 Demo 和 JSON Playground 共用血缘分析工作台。可按表名、字段名、ID 和类型定位资产，沿真实方向追溯，在连线上查看转换表达式。路径统计仅覆盖已加载图谱。[操作录屏](./docs/assets/workbench/analysis.webm) · [生产宿主参考](./examples/production-host-min/README.md)

### 大规模血缘分析

工作台从 80 个资产起提供“分层总览”，可手动折叠各层。从 1,000 个资产起，初次加载时默认折叠全部层。点击画布上的分层卡片可逐批展开资产，打开顶部的层级明细可搜索资产或展开整层。工作台优先使用节点的 `layer`，缺少分层的资产归入“未分层”。如果所有节点都未指定层级，则按依赖方向推算层级。

运行 `npm run dev` 后，打开 `/site/demo.html?id=warehouse-10k&lang=zh-CN` 或 `/site/playground.html?demo=warehouse-10k&lang=zh-CN`。这个十层零售数仓独立于画廊的 13 个案例，也可在“切换案例”或 JSON Playground 中按需加载。直接搜索折叠层中的 `paid_cents`，选中后即可查看门店 0501 从实付金额到每日营收的两跳下游。“返回完整图谱”会恢复原来的折叠状态。Playground 支持导入最大 16 MiB 的 JSON 文件。

直接嵌入的 Viewer 默认保留所有资产。万级图谱在远景中批量绘制节点和连线，省略文字与逐线交互。放大后只挂载视口及附近的图形元素。使用 `exportSvg({ scope: "scene" })` 可导出当前场景的完整细节，包括屏幕外的资产。要导出工作台中所有单独的资产，请先“全部展开”。[万节点基准](./docs/evidence/warehouse-10k/README.md)

在 [240 个资产的十层数仓](https://lineage.overme.cn/demo.html?id=large-graph)中搜索 `net_revenue_30d`，可按当前方向追溯上游、下游或双向路径，并切换“1 跳”和“2 跳”。展开或收起宽表时，聚焦字段会保持在原来的屏幕位置。[跨渠道营收宽表](https://lineage.overme.cn/demo.html?id=wide-revenue) · [性能数据和录屏](./docs/evidence/large-graph/README.md)

## Features

- 表级和字段级血缘，支持字段转换表达式与可选喜鹊逐跳动画。
- 面向宽表和大图的字段密度、语义缩放、局部上下游和交互式小地图。
- 可导出当前视口、场景或局部血缘的 SVG 与 PNG。
- 原生 Web Component 与 Shadow DOM，支持 Vanilla、Vue 3 和 React，无运行时图谱库依赖。

字段边支持 `passthrough`、`rename`、`transform` 和 `aggregate` 元数据，以及 `SUM(amount)`、`concat(first_name, last_name)` 等表达式。点击字段可按 `upstream`、`downstream` 或 `both` 高亮完整路径。

## Demo

首页默认选中订单金额，点击“播放追溯”可查看它如何经销售和退款分支流向看板。13 个案例均有真实图谱预览，并可打开独立演示或 JSON Playground。[在线画廊](https://lineage.overme.cn/) · [节点规范与浅深主题](./docs/design.md)

- [Table lineage](https://lineage.overme.cn/demo.html?id=simple-pipeline)
- [Column lineage](https://lineage.overme.cn/demo.html?id=column-basic)
- [Transformation](https://lineage.overme.cn/demo.html?id=column-transform)
- [Lineage Flow 动态追踪](https://lineage.overme.cn/demo.html?id=lineage-flow)：看喜鹊沿表和字段逐跳传播，对比经典圆点并重播追溯路径。

每个 Demo 都可查看输入 JSON、点击字段、高亮路径，并检查组件派发的事件。Lineage Flow 仅表达血缘关系，不代表实时作业执行状态。

## Why lineage-viewer

完整的数据治理平台通常同时包含采集、存储、权限和协作能力，但很多产品只需要一个可以嵌入现有页面的血缘 Viewer。

lineage-viewer 专注于：

- **Lightweight**：零运行时框架依赖。
- **Embeddable**：标准 Web Component，可用于原生 JavaScript、React、Vue 或 iframe 场景。
- **Customizable**：Schema 驱动，接收已有的表、任务、数据集或字段血缘 JSON。

[SQLGlot Adapter](docs/sqlglot-adapter.md) 在 Python 端解析非递归 CTE、按列序合并的 `UNION` / `UNION ALL`、窗口函数和筛选条件，追溯到物理表字段。默认仅绘制取值连线，间接依赖保存在目标字段的 `metadata.sqlglot.dependencies` 中。使用 `sql_to_lineage(sql, include_dependencies=True)` 或 CLI 参数 `--include-dependencies` 可将筛选、关联、分区和排序字段分别连线。

运行 `npm run dev` 后打开 `/site/demo.html?id=sql-running-balance&lang=zh-CN`，在“字段角色”中选择“筛选”，可查看[订单与退款累计净额](examples/sqlglot-adapter/advanced.sql)的两条 `WHERE` 条件。切换到“取值”，在“SQL 证据”中查看退款金额在哪个 CTE、哪个 `UNION ALL` 分支取负。JSON Playground 也支持按角色查看元数据中的间接依赖，切换角色不会改写输入 JSON。

[OpenLineage Adapter](docs/openlineage-adapter.md) 可将 RunEvent 中的 Job、Dataset 与字段血缘转换为同一格式。两个 Adapter 均不会把解析依赖引入 Web Component 核心。

## 快速开始

宿主可以用 `metadata.styleToken` 和 CSS `::part()` 区分计划与实际依赖。[宿主集成](docs/production-integration.md) · [图谱导出](docs/export.md)

```sh
npm install --save-exact lineage-viewer@1.6.0
```

```html
<lineage-viewer></lineage-viewer>
```

```ts
import "lineage-viewer/define";
```

### 门户主题（1.5.0）

在源码目录运行 `npm run dev` 后，打开开发服务器的 [门户示例](./examples/appearance/index.html) 路径 `/examples/appearance/`。可以切换默认和门户样式、查看字段级关系、调整布局方向并导出 SVG。

使用 `nodeAlignment: "center"` 让同一连通块的各层居中，`portStyle: "circle"` 在表级连线端点显示圆形端口。`nodeRenderer` 返回图标、上下文、角标和强调色，`edgeStyle` 定义颜色、宽度和虚线。React 宿主通过 `LineageViewerCanvas` 的 `options` 传入同一配置。以上选项自 1.5.0 起可用，默认保留原有样式。[接口与接入示例](docs/public-api.md#card-and-edge-appearance)

从 1.6.0 起，设置 `edgeRouting: "orthogonal"` 可让相邻层的表级连线使用独立端口和圆角折线。将鼠标移到卡片上可看清直接关联的线，移开后恢复原来的高亮。默认保留曲线。[布线规则](docs/public-api.md#orthogonal-routing)

## 项目状态

`1.4.0` 支持按关系 ID 检查与定位、平行关系独立命中和小画布全图适配，也可从 `lineage-viewer/minimap` 导入 `mountMiniMap`，在 React 或 Vanilla 宿主中使用官网同款小地图。[公共 API](docs/public-api.md#workbench-minimap)

公开 Schema、导出类型、组件属性、方法和事件遵循语义化版本；破坏性变更只在新的主版本中发布。

## 在线演示

正式演示站点为 [lineage.overme.cn](https://lineage.overme.cn)。站点默认使用简体中文，支持 `?lang=zh-CN` 与 `?lang=en`；切换按钮会保存语言偏好，并为当前页面保留语言参数。稳定演示地址为 `/demo.html?id=<demo-id>`，JSON Playground 为 `/playground.html`。

## 核心特性

- 以 TypeScript 编写，使用原生浏览器 API、ESM、Web Component、Shadow DOM 和 SVG。
- 校验并规范化 JSON 数据；提供稳定诊断信息，以及 strict（严格模式）与 lenient（宽松模式）。
- 处理重复节点、重复边、缺失 source/target、自环和环；支持 upstream、downstream、connected 高亮。
- 使用确定性的分层布局，支持 `LR`、`RL`、`TB`、`BT` 方向、缩放、平移、fit、reset、聚焦与选择。
- 提供 Demo Gallery、JSON Playground、原生 JavaScript、React、Vue 示例和可供宿主监听的事件。

### 已实现的基础能力

项目已提供 Vite、Vitest、Playwright、ESLint、Prettier、打包与 CI 基线；确定性布局会进行 SCC 收缩、最长路径分层、稳定层内排序、基础交叉减少与断开块打包。SVG 包含节点、边、箭头、空态和无效态，并使用 `ResizeObserver` 适配视图大小。`examples/vanilla/`、`examples/react/` 和 `examples/vue/` 提供最小集成示例；演示站提供多场景、只读 JSON、诊断与事件检查。

技术原则包括：TypeScript strict 模式、原生浏览器 API 和 ESM、尽可能零运行时依赖、Schema/图处理/布局/渲染/交互职责分离、全部公开示例使用合成数据，以及显式注册自定义元素而非导入时修改全局状态。

## 适用场景

适合已经拥有标准化节点与边数据的数仓、ETL、任务、数据集或字段血缘展示。它是查看器，不负责 SQL 解析、自动发现血缘、扫描数据库或调度器、元数据存储、权限管理、协作和通用图编辑，也不替代 Apache Atlas 或 DataHub。

## 完整集成示例

从 npm 安装：

```sh
npm install --save-exact lineage-viewer@1.6.0
```

```html
<lineage-viewer id="viewer"></lineage-viewer>
```

```ts
import "lineage-viewer/define";

const viewer = document.querySelector("#viewer");
if (!(viewer instanceof HTMLElement)) throw new Error("找不到 lineage-viewer");

(viewer as import("lineage-viewer").LineageViewerElement).data = {
  nodes: [
    { id: "ods_orders", label: "ODS 订单表", subtitle: "原始订单数据" },
    { id: "dwd_orders", label: "DWD 订单明细", subtitle: "标准订单明细" },
  ],
  edges: [{ id: "edge_1", source: "ods_orders", target: "dwd_orders", label: "清洗转换" }],
};
```

```css
lineage-viewer {
  display: block;
  width: 100%;
  height: 600px;
}
```

## 安装方式

包面向具备 Custom Elements、Shadow DOM、SVG、`ResizeObserver` 与 ES modules 的现代浏览器，不是 Node.js 运行时库。使用上面的 npm 命令安装；仅在验证本地未发布改动时才需要运行 `npm pack` 并安装生成的 tarball。[源码开发和离线构建](docs/production-integration.md#source-development-and-offline-builds) · [DAP 元数据接入示例](https://github.com/0verme/data-asset-portal-community/tree/main/examples/metadata_ingestion)

## 基础用法

`lineage-viewer/define` 会自动注册 `<lineage-viewer>`；根入口不带副作用，适合需要显式注册的场景：

```ts
import { defineLineageViewer } from "lineage-viewer";
defineLineageViewer();
```

通过 `data` 属性或 `setData()` 设置数据。对象赋值后再直接修改其内部字段不会被观察，修改后须重新赋值或调用 `setData()`。

## JSON 数据格式

`schemaVersion` 可省略或为 `"1.0"`；`nodes` 与 `edges` 必须是数组。节点 `id` 唯一，边的 `source` 与 `target` 必须引用已有节点。`label` 始终按纯文本处理。

```json
{
  "schemaVersion": "1.0",
  "nodes": [{ "id": "orders", "label": "订单" }],
  "edges": []
}
```

完整字段、诊断码和规则见[数据格式文档](docs/data-schema.md)。

## Web Component 属性

全部为 JavaScript properties，不支持也不会同步 HTML attributes。读取 `options` 获得解析后的只读快照，写入时传入部分选项。默认值为：`direction: "LR"`、`fitOnLoad: true`、`readonly: true`、`showSelfLoops: false`、`showEdgeLabels: false`、`validationMode: "lenient"`、`nodeWidth: 180`、`nodeHeight: 72`、`layerGap: 72`、`nodeGap: 32`、`highlightMode: "connected"`、`flowAnimation: "off"`。`selectedNodeId` 为只读。

## JavaScript API

`setData(data)`、`setOptions(options)`、`getDiagnostics()`、`fitView()`、`resetView()`、`focusNode(nodeId)`、`focusField(nodeId, fieldId)`、`selectNode(nodeId)`、`selectField(nodeId, fieldId)`、`search()`、`searchFields()`、`clearSelection()` 与 `destroy()` 均为当前公开 API。`searchFields(keyword)` 会按字段名、表名或类型匹配并定位首个结果。未知节点或字段 ID 不执行操作；`destroy()` 幂等且会永久禁用实例。详见[公共 API](docs/public-api.md)。

## 事件

组件派发会冒泡且可穿透 Shadow DOM 的 `CustomEvent`：`lineage-ready`、`lineage-error`、`lineage-warning`、`lineage-node-click`、`lineage-field-click`、`lineage-edge-click`、`lineage-selection-change`。边点击事件包含来源、目标、转换类型和表达式。事件 detail 的完整结构见[公共 API](docs/public-api.md)。

## 高亮与交互

鼠标滚轮以指针位置为锚点 zoom；空白处可拖动平移。点击节点或字段会选择并高亮血缘路径，点击字段边可检查转换详情，点击空白处会清除选择。`highlightMode` 可为 `connected`、`both`、`upstream`、`downstream` 或 `none`；可用 `fitView()`、`resetView()`、`focusNode()` 和 `focusField()` 控制视图。

工作台将“双向追溯”与“全部关联”分开。以 `first_name → full_name ← last_name` 为例，选中 `first_name` 后，双向追溯只高亮它通往 `full_name` 的路径。切换到全部关联还会显示共同输入 `last_name`。嵌入组件默认保留 1.x 的高亮行为。使用 `viewer.setOptions({ directedTrace: true, highlightMode: "both" })` 启用工作台的双向追溯。

### Lineage Flow 动态追踪

动效默认关闭。设置 `{ flowAnimation: "selection", flowAnimationStyle: "flight" }` 后，喜鹊会携带数据粒子沿选中的血缘曲线飞行。每次抵达表或映射字段后才会解锁下一段，分支最多同时出现三只喜鹊。已有宿主仅设置 `flowAnimation: "selection"` 时仍使用经典圆点。通过 `highlightMode` 选择上游、下游或双向追溯，调用 `viewer.replayFlowAnimation()` 可直接重播当前选择。

动效复用现有 SVG 边路径，不改变布局或血缘数据，也不代表实时数据传输/作业状态。每个 Viewer 最多动画 48 条路径和 48 个粒子；超限时保留静态高亮。系统启用 `prefers-reduced-motion`、页面隐藏、选择清除、数据或布局变化、组件断开或销毁时会停止动效。完整示例见 [Lineage Flow Demo](https://lineage.overme.cn/demo.html?id=lineage-flow)。

## 严格模式与宽松模式

默认 lenient（宽松模式）会尽可能保留可恢复的数据，并通过诊断报告问题；strict（严格模式）只要存在错误就不生成图。根对象形状不合法和不支持的 Schema 版本在两种模式下都不可恢复。重复节点优先保留第一个有效项，重复边会去重；默认隐藏自环，打开 `showSelfLoops` 后才显示。

## iframe 嵌入

可直接嵌入正式站点，无需跨窗口 API：

```html
<iframe
  title="lineage-viewer 在线演示"
  src="https://lineage.overme.cn/?lang=zh-CN"
  width="100%"
  height="720"
></iframe>
```

如需展示自己的数据，请在宿主页面安装组件并传入 `data`，而不是依赖此演示 iframe。

## 本地开发

需要 Node.js `>=22.13.0`。安装依赖并运行完整检查：

```sh
npm ci
npm run check
```

Playwright 在新环境中可能需要先执行 `npx playwright install chromium webkit firefox`。

## 构建命令

```sh
npm run dev
npm run typecheck
npm run lint
npm run format:check
npm test
npm run test:e2e
npm run build
npm run build:site
npm run preview:site
npm run pack:check
npm run test:package
npm run screenshot:gallery
npm run screenshot:playground
```

`build` 生成 ESM 与声明文件到 `dist`；`build:site` 生成静态演示站到 `site-dist`。部署使用 `npx wrangler deploy`，并需配置 Cloudflare 凭据。

`wrangler.jsonc` 将 `site-dist/` 配置为 Cloudflare Workers Static Assets。`cloudflare.yml` 在推送到 `main` 或手动触发时构建并部署站点；部署前需在仓库中配置 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID`。截图命令仅用于有意更新上方文档截图。

## 浏览器兼容性

支持具备 Custom Elements、Shadow DOM、SVG、`ResizeObserver` 和 ES modules 的现代浏览器。项目未声明旧版浏览器或 Node.js 环境兼容性。

## 项目路线图

核心 Viewer（Phase 1–9）与稳定 1.x 内核已完成。当前 Post-1.0 重心是生态包打磨与生产宿主集成：见[路线图](docs/roadmap.md)与 [M1+M2 任务清单](docs/milestones-m1-m2.md)。企业 React 宿主可参考[生产集成指南](docs/production-integration.md)。

## 已知限制

布局使用固定节点宽度和字段行高，不测量文本。跨层连线会绕开中间层的卡片，密集图中的连线和标签仍可能互相交叠。循环 SCC 使用确定性的同层小栈。`readonly` 目前仅保存为选项，尚无独立交互行为。内部 Shadow DOM 类名、SVG 结构和生成 ID 不是兼容性承诺。

## 贡献指南

欢迎通过 issue 或 pull request 参与。提交前请阅读 [CONTRIBUTING.md](./CONTRIBUTING.md) 并运行相关检查；发布前检查清单位于[发布准备](docs/release-readiness.md)。公开示例和测试仅使用合成数据。安全问题请按 [SECURITY.md](./SECURITY.md) 私下报告。

## 开源协议

采用 [Apache License 2.0](LICENSE)；另请阅读 [NOTICE](NOTICE)。

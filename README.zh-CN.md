# hive-panel

[English](README.md) · **简体中文**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![npm](https://img.shields.io/npm/v/@d86e/hive-panel?style=flat-square&logo=npm&color=cb3837)](https://www.npmjs.com/package/@d86e/hive-panel)

**独立的 Hive 蜂群浏览器看板：谁在线、每个 agent 在做什么、四列任务泳道、事件尾巴——数据全部来自工具已经写下的 refs 和文件。**

> 零依赖 · 一个本地 HTTP 服务，只绑 127.0.0.1 · 没有数据库

## 快速开始

```bash
npx @d86e/hive-panel --repo /path/to/repo
# 打开 http://127.0.0.1:7717
```

`--repo` 默认是当前目录，`--port` 默认是 `7717`。服务只绑 `127.0.0.1`；不加 `--write` 时是只读的。

如果 `7717` 已被占用，服务只打印一行提示后退出，不再抛原始堆栈。让系统分配一个空闲端口，
并从启动输出里读真实端口（`--port 0`）：

```bash
npx @d86e/hive-panel --repo /path/to/repo --port 0
# hive-panel  http://127.0.0.1:52341
# port        52341
```

直接从这个仓库跑（和 npm 包是同一个入口）：

```bash
node bin/hive-panel.js --repo .
```

Hive 的 CLI 不在 PATH 上时，用环境变量指给它们（不需要改任何文件；`git` 从 PATH 解析，
端口只绑 IPv4 回环）：

```bash
HIVE_TASKS_BIN=/path/to/hive-tasks/bin/hive-tasks.js \
HIVE_BIN=/path/to/hive-consensus/bin/hive.js \
npx @d86e/hive-panel --repo .
```

## DSH 内不需要它

DSH Web 界面自带 **Hive / 蜂群** 标签页，由另一个插件 `dsh-hive-panel` 提供：它在 DSH 的 `connection.fetch` 上注册同源路由，并通过 DSH 的命令执行层（`ctx.shell`）在会话的工作目录里跑 Hive CLI。它不调用这个服务、不经过 `7717`，也不要求 `hive-panel` 在跑。

这个独立看板留给 DSH 之外的场景：终端、别的编辑器、CI，或者第二个浏览器标签页。两者只共享仓库——refs 和 `.hive/`——不共享进程、端口或数据库。

## 显示什么

| 列 | 来源 |
| --- | --- |
| Agents | `hive board --json`（状态、当前卡、文件、最后出现） |
| Tasks | `hive-tasks list --json`，分成 pending / claimed / done / failed |
| Events | `.hive/events.jsonl` 最后 80 行 |
| 顶部 | 模式（free / freeze）与 `hive-tasks stats --json` |

页面每 3 秒轮询一次 `/api/snapshot`。一个进程服务一个仓库。

## 仓库还没初始化时

`GET /api/snapshot` 永远返回 `200`。`initialised` 在 git 里出现 `refs/hive/v1` 下的 ref（ref 本身，或像 `refs/hive/v1/mode` 这样的子 ref）之后变成 `true`。在它是 `false` 时，服务不去跑 Hive CLI：`board` 和 `tasks` 是 `[]`、`stats` 是 `null`，页面显示「初始化 Hive」面板。这样启动器可以从「还没初始化」一直观察到就绪，而不用把中间状态当成错误。

## 写模式

```bash
npx @d86e/hive-panel --repo /path/to/repo --write
```

多出冻结开关、新建任务（add）、给女王下目标（plan）、提交（commit），以及卡片动作（认领/完成/失败/重试/删除）；每个动作对应 `/api/actions/*` 里一个固定入口，参数由固定构造函数拼装，别的一概不可调用。页面本身仍然只读——它发 POST，然后靠轮询刷新。删除是抽屉里的红色按钮，带二次确认；已认领的卡按钮保持禁用（先释放或重开）。

给女王设目标的对话框里，**最大任务数**默认 `50`；填 `0` 表示不限（原样传给 `--max-cards`）。

## API

```
GET  /api/snapshot   -> { at, repo, initialised, mode, board, tasks, stats, events, writable }
GET  /api/health     -> { ok, repo, port, pid }
GET  /api/actions    -> { writable, actions: [...] }
POST /api/actions/<name>   见 SPEC.md 的动作表
POST /api/mode       { mode, reason }
POST /api/retry      { id }
GET  /                -> 页面
```

- `GET /api/snapshot` 一次返回整块看板；`initialised` 见上，`writable` 对应 `--write`。
- `GET /api/health` 返回服务**真正在监听**的端口（`--port 0` 时就是系统分配的那个）、仓库路径和 `pid`；永远 `200`，不受 `--write` 影响。
- `GET /api/actions` 列出可调用的动作名和当前写标志。
- `POST /api/actions/<name>` 返回 `{ ok, code, stdout, stderr }`；不加 `--write` 时所有 POST 都是 `403`。
- `POST /api/mode`、`POST /api/retry` 是对应动作的别名。
- `--port 0` 让系统选端口，启动输出会在 URL 行和 `port <n>` 行打印真实端口，启动器可以解析它，再调 `/api/health` 确认。

## 设计

- 默认只读：页面从不认领、完成或修改卡片；写操作要 `--write` 显式打开，并且只走固定的动作表。
- 只走契约：shell 调文档化的 CLI，不 import 核心代码。缺 CLI 时退化成空数据，页面不报错。
- 独立：只需要仓库。DSH 里用另一个插件（见上），这个看板是给 DSH 之外用的。

## 限制

- 只在本机：绑 `127.0.0.1`，没有认证。不要暴露到网络；确实要远程访问，就在前面加一层带认证的反向代理。
- 一个进程一个仓库、一个端口。
- Agents 列需要安装 `hive-consensus`。
- 轮询而非推流；3 秒对蜂群够用。

## 许可

MIT

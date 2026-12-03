# hive-panel

[English](README.md) · **简体中文**

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Hive 蜂群的只读看板：谁在线、每个 agent 在做什么、四列任务泳道、事件尾巴——数据全部来自工具已经写下的 refs 和文件。**

> 零依赖 · 一个 HTTP 服务 · 没有数据库

## 快速开始

```bash
npx hive-panel --repo ~/Codes/project --port 7717
# 打开 http://127.0.0.1:7717
```

CLI 不在 PATH 上时：

```bash
HIVE_TASKS_BIN=/path/to/hive-tasks/bin/hive-tasks.js \
HIVE_BIN=/path/to/hive-consensus/bin/hive.js hive-panel --repo .
```

## 显示什么

| 列 | 来源 |
| --- | --- |
| Agents | hive board --json（状态、当前卡、文件、最后出现） |
| Tasks | hive-tasks list --json，分成 pending / claimed / done / blocked |
| Events | .hive/events.jsonl 最后 80 行 |
| 顶部 | 模式（free / freeze）与 hive-tasks stats --json |

页面每 3 秒轮询一次 /api/snapshot。不加 `--write` 时它是只读的。

## 写模式

```bash
hive-panel --repo ~/Codes/project --write
```

多出冻结开关、`new card`、`run round`、失败/阻塞卡片的 retry，以及 `/api/actions/*`：
面板认识的每个 CLI 动作一个入口，参数由固定构造函数拼装，别的一概不可调用。
页面本身仍然只读——它发 POST，然后靠轮询刷新。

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

## 设计

- 只读：面板从不认领、完成或修改卡片。
- 只走契约：shell 调文档化的 CLI，不 import 核心代码。
- DSH 在后：同一个 snapshot 接口就是将来 DSH 客户端插件要渲染的东西。

## 限制

- 轮询而非推流；3 秒对蜂群够用。
- 一个进程一个仓库。
- Agents 列需要安装 hive-consensus。

## 许可

MIT
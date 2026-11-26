# 输入框统计条（@local/usage-cost）

输入框下方那条统计条：缓存命中、按峰谷定价估算的费用、上下文占用，以及工作区改动。

## 目录里不止一个包

这条统计条由**两个包**组成，装好之后在 profile 里是两条独立记录：

| 包 | 位置 | 职责 |
|---|---|---|
| `@local/usage-cost` | 本目录 | 客户端半 `client.js` 画 pill；宿主半 `index.js` 跑会话投影，按峰谷分桶算费用 |
| `@local/usage-cost-ledger` | `../usage-cost-ledger/` | 纯宿主插件：注册 `/api/usage-cost-ledger.summary`，提供工作区（git 相对 HEAD）与会话分轮的增删行汇总 |

pill 里工作区那一栏的数字就是 `client.js` 去 fetch 后者的路由拿到的；这个包本身没有
`dsh.client`，所以自检面板把它归到「纯宿主插件」，不会出现在 `__DSH_BOOT__.entries` 里。

## 为什么拆成两个包

1. **能力边界**：工作区汇总要 `subprocess` 起 git、要 `sessionQuery` 读会话事件，
   这些只有宿主进程有，客户端半做不了，所以那部分注定是宿主侧。
2. **故障隔离**：git 不可用、`workspaceChanges` 服务改名时，只有工作区一栏降级，pill 的费用照常显示。
   合并成一个包后，宿主半的 `inject` 面会变大，任一服务缺失整包 failed，费用会一起消失。
3. **可复用**：汇总接口不绑定 pill，别处要同一份数据可以直接 fetch。

代价也真实存在：profile 多一条记录、设置里多一行、路由改名要两边同步。取舍记录在
仓库 `AGENTS.md` 的目录说明里。

## 出问题先看哪里

- pill 的「工作区」栏显示「本地统计插件没有返回数据」→ `@local/usage-cost-ledger` 未激活、
  路由被改名，或 Host 拒绝了请求（对应 `client.js` 的 `changes.failedNote`）。
- 自检：`~/.dsh/storages/self-check/usage-cost-ledger.json`，以及 设置 → 插件 →「自检」的
  「纯宿主插件」一组。
- 体检：`scripts/doctor.sh`，确认两个包都真加载。

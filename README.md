# 应猴传说：高唐之战

校园地图卡牌游戏。好友版可建 2～4 人各自为战，2 对 2 和神牌房仍是 4 人。你也可以先开本地桌试玩。

## P4 更新

新增 8 门选修课和 16 位神角色。普通房按常规规则开局，想玩神牌时由房主打开开关。P4 也延续了桌游风界面，并优化了联机操作的响应速度。

[下载 P4 部署包](https://github.com/NoobPvPerL/monkey-legend/releases) · [规则索引](docs/rules-spec.md)

## 本地试玩

使用 Node.js 22.12+（22.x）或 24.x：

```sh
npm ci
npm run dev
```

打开终端显示的地址，选择「离线试玩」。同一台设备可按回合换手，使用与线上相同的 P4 地图和规则。已有构建产物时，也可用 `node tools/package-offline.mjs 同屏试玩.html` 生成双击可玩的离线文件。

## 好友联机部署

WorkBuddy 好友版内置数据库，不用单独开云库。从源码运行可用 `npm run build:friends`，再用 `npm run start:friends`。发布和开房步骤见[好友版部署说明](docs/p4-friends-workbuddy.md)。

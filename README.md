# 应猴传说：高唐之战

一款校园地图卡牌游戏。输个昵称就能建房，朋友用房间码加入。也可以在一台电脑上轮流玩。

## 最近更新 · P4

- **新内容**：加入 8 门课程和 16 位神角色。想用神牌，由房主在开局前开启。
- **好友房**：普通各自为战支持 2～4 人，默认 4 人；双人同盟和神牌房仍是 4 人。
- **界面与说明**：删掉重复提示，统一按钮样式。卡牌、角色和课程说明直接写清什么时候能用、花多少、有什么效果。
- **离线同屏**：使用和线上相同的 P4 地图、规则和牌面，轮到下一位时先遮住手牌。
- **联机响应**：优化了房间状态同步和操作回执。

[规则索引](docs/rules-spec.md) · [P4 发布记录](https://github.com/NoobPvPerL/monkey-legend/releases)

## 本地试玩

用 Node.js 22.12+（22.x）或 24.x：

```sh
npm ci
npm run dev
```

打开终端显示的地址，从首页进入离线试玩。想要双击就能玩的独立 HTML，先运行 `npm run build`，再运行 `node tools/package-offline.mjs 同屏试玩.html`。

## 好友联机部署

WorkBuddy 好友版内置数据库，不用另开云库。从源码运行：`npm run build:friends`，再执行 `npm run start:friends`。发布和更新见[好友版部署说明](docs/p4-friends-workbuddy.md)。

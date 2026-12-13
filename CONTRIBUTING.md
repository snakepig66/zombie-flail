# 参与贡献

仓库是公开的，**任何 GitHub 账号都可以提 Pull Request，不需要事先获得权限**。

## 怎么提 PR

1. 点仓库右上角的 **Fork**，把仓库复制到你的账号下。
2. 克隆到本机，新建一个分支：
   ```bash
   git clone https://github.com/你的账号/zombie-flail.git
   cd zombie-flail
   git checkout -b 改动的名字
   ```
3. 改代码。仓库没有第三方依赖，不需要 `npm install`，需要 Node.js 22 或更高版本。
4. 提交前在本机跑一遍：
   ```bash
   node scripts/check.mjs   # 源码能被真实加载
   npm test                 # 重新打包并跑全部自动化测试
   ```
5. 提交、推送，回到 GitHub 点 **Compare & pull request**。

PR 提交后会自动跑一遍自检和全部测试，测试不过的 PR 不会合并。

## 提 PR 时请注意

- **一条 PR 只做一件事**，方便单独讨论和合并。
- **改了画面请附截图**（手机竖屏，`390×844` 或相近尺寸）。
- **改了玩法数值请附实测**：用 `node tools/swingsim.mjs 200 0 spread world` 跑一遍，把通关率和平均波次写进 PR 说明。
- **不要提交生成物**：`dist/`、`assets/raw/`、`tools/shots/` 已在 `.gitignore` 里；`minigame/game.js` 和 `minigame/assets/` 由 `npm test` 自动重新生成，不用手改。
- **不要提交密钥**。生图脚本只从环境变量 `OPENDESIGN_API_KEY` 读密钥，广告位 ID 在 `src/core/ads.config.js`，上线前由维护者填写。

## 目录速览

| 目录 | 内容 |
| --- | --- |
| `src/game/` | 玩法规则（`swing.js`）与数值表（`data.js`）、每日挑战、好友挑战、局外成长 |
| `src/scenes/` | 对局与各个页面 |
| `src/core/` | 主循环、存档、平台适配（浏览器 / 微信）、音效、音乐、素材加载 |
| `src/ui/` | 设计令牌、通用绘制组件、图标 |
| `tests/` | 自动化测试 |
| `scripts/` | 打包、网页版打包、本地服务器、实机验证 |
| `tools/` | 数值模拟、美术清单与生成 / 处理 / 对照 |

## 报问题、提想法

直接开 [Issue](https://github.com/snakepig66/zombie-flail/issues)：复现步骤、期望的结果、实际的结果，有截图更好。

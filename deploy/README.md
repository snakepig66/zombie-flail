# 网页版部署

`dist/` 是网页版静态文件，另外有一个可选的云存档服务 `server/save-api.mjs`（Node 内置 `http` + `sqlite`，无第三方依赖）。
没有存档服务时游戏照常能玩，只是进度只留在浏览器 localStorage；服务起来后，同一份存档会按匿名玩家 id 存进 SQLite，
退出后再进来、或者只清掉 localStorage，进度还能拉回来；如果连 cookie 一起清掉、或者换设备，匿名身份就没了，进度找不回（没有账号体系）。

## 本机预览

```bash
node scripts/webbuild.mjs
npm run serve:api      # 终端 1：存档 API，127.0.0.1:8787，数据库默认 ./saves.db
npm run serve          # 终端 2：静态服务器，http://127.0.0.1:5178
# 浏览器打开 http://127.0.0.1:5178/dist/index.html
```

`scripts/serve.mjs` 会把 `/api/` 转发到 `ZF_API_ORIGIN`（默认 `http://127.0.0.1:8787`），
所以本地页面和线上一样用同源 `/api/save`，不需要改代码。
本机想换数据库位置：`ZF_DB=/tmp/zf-saves.db npm run serve:api`。

## 发布到服务器

线上是 tx1（腾讯云广州，`ubuntu@119.29.240.249`），站点目录 `/var/www/xiangjiangshi`。
存档服务装在 `/opt/xiangjiangshi-save`，数据库在 `/var/lib/xiangjiangshi-save/saves.db`，只监听 `127.0.0.1:8787`，
外部访问一律经过 nginx 的 `/api/` 反向代理。**不要**把 8787 端口直接暴露到公网。

### 1. 构建

```bash
node scripts/webbuild.mjs          # 生成 dist/（含 game.js、cloud.js、index.html、素材、图标）
```

### 2. 首次安装存档服务

```bash
# 服务器上（只需第一次）
sudo mkdir -p /opt/xiangjiangshi-save /var/lib/xiangjiangshi-save
sudo chown www-data:www-data /var/lib/xiangjiangshi-save
sudo cp server/save-api.mjs /opt/xiangjiangshi-save/
sudo cp deploy/xiangjiangshi-save.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now xiangjiangshi-save
curl -s http://127.0.0.1:8787/api/health
```

服务用 `www-data` 运行，unit 里对文件系统做了只读约束，只允许写数据库目录。
unit 里的 `ExecStart=/usr/bin/node` 按服务器实际的 Node 路径改（`which node`）；需要 Node ≥ 22.5（`node:sqlite`），
tx1 上是 v22.23.4。

升级 API 时只替换文件再 `sudo systemctl restart xiangjiangshi-save`。

### 3. nginx

`deploy/xiangjiangshi.nginx.conf` 里三个 server 块都加了 `/api/` 反向代理（443 域名、80 跳转、80 IP 直连），
并限了请求体 320 KB 和 10 秒超时。首次或改配置后：

```bash
sudo cp deploy/xiangjiangshi.nginx.conf /etc/nginx/sites-available/xiangjiangshi
sudo nginx -t && sudo systemctl reload nginx
```

### 4. 发布静态文件

发布新版本时不要直接覆盖：先把 `dist/` 打包传到服务器，旧站点留一份备份，再 `rsync -a --delete` 进站点目录
（`--delete` 会清掉已经不用的旧素材，但不会动 `/api/`，那是 nginx 转发的）。

```bash
tar -czf dist-$(date +%Y%m%d-%H%M%S).tgz -C dist .
scp dist-*.tgz 用户@服务器:/home/ubuntu/backups/
# 服务器上解到临时目录，再 rsync 进 /var/www/xiangjiangshi/；发布前先把旧站点也打一份 tar 备份
```

### 5. 线上验证

```bash
# 健康检查
curl -s https://game1.llmjar.cn/api/health

# 存档读写：第一次 GET 发 cookie，POST 写一份，再 GET 应当读到同一份
curl -s -c /tmp/zf.jar -b /tmp/zf.jar https://game1.llmjar.cn/api/save
curl -s -c /tmp/zf.jar -b /tmp/zf.jar -H 'Content-Type: application/json' \
  -d '{"save":{"version":5,"lastSeen":1,"coins":123}}' https://game1.llmjar.cn/api/save
curl -s -c /tmp/zf.jar -b /tmp/zf.jar https://game1.llmjar.cn/api/save
```

浏览器实机验证（本机起好 API 后，`webcheck.mjs` 会自动多测一段「清 localStorage 后从云端恢复」）：

```bash
WEBCHECK_URL=https://game1.llmjar.cn/ node scripts/webcheck.mjs 390 844
WEBCHECK_URL=https://game1.llmjar.cn/ node scripts/webcheck.mjs 1920 1080
```

线上地址：**https://game1.llmjar.cn/**（http 自动跳到 https），备用地址 http://119.29.240.249/（IP 没有证书，只能走 http）。
证书由 certbot 签发并自动续期，换域名时先改配置里的 `server_name`，再执行：

```bash
sudo certbot certonly --nginx -d 新域名 -n
sudo nginx -t && sudo systemctl reload nginx
```

## 存档服务说明

- 玩家身份：服务端生成 32 位十六进制匿名 id，放在 `zf_player` cookie 里（HttpOnly、SameSite=Lax、两年有效）。
  浏览器禁用 cookie 时，页面用 localStorage 里的随机 id 通过 `X-Player` 头带过去；两者都没有就新建一个。
  没有账号、密码、手机号，不采集个人信息。
- 数据：每个玩家一行，存整份存档 JSON（`saves(player, data, version, created_at, updated_at)`）。
  请求体上限 256 KB，序列化后的存档上限 240 KB；超出返回 413。
- 合并：页面启动时先拉云端，只有云端 `lastSeen` 更新才覆盖本地；本地更新时保留本地并在下一次写入时推上去。
- 写入节奏：游戏写存档后防抖 1.2 秒推送；切后台 / 关页面时 `fetch(..., {keepalive:true})` 立刻推一次。
- 限流：默认每 IP 每分钟 240 次（`/api/save` 的 GET/POST；`/api/health` 不限），环境变量 `ZF_RATE_LIMIT=0` 可关。
- 备份：`sudo systemctl stop xiangjiangshi-save`，`cp /var/lib/xiangjiangshi-save/saves.db* /home/ubuntu/backups/`，再 `start`。
  WAL 模式下 `saves.db-wal` / `saves.db-shm` 也要一起备份；或者用 `sqlite3 ... ".backup '备份路径'"` 在线备份。
- 日志：`sudo journalctl -u xiangjiangshi-save -f`。服务只对 500 打一行错误，不记录请求体。

## 电脑浏览器里打开

画布是一块竖屏的手机画面：电脑窗口比 9:16 宽时，游戏区保持 9:16、按窗口高度定尺寸、居中显示，两边留深色底，
游戏按手机宽度（最多 430）排版后整体放大，鼠标点击和触摸都按画布位置换算。手机竖屏铺满窗口；手机横着拿时收窄成 9:16 并提示竖过来。

## 网页版与微信版的差别

- 存档同时写浏览器 localStorage 和云端 SQLite。域名和 IP 是两个不同的源：cookie 和 localStorage 都按 host 隔离，
  用 IP 玩出来的存档在 `game1.llmjar.cn` 下看不到，反过来也一样。同一个 host 下清 localStorage 还能从云端恢复。
- 没有广告：复活、金币翻倍、每日免费金币的入口自动隐藏。
- 没有好友排行榜（那是微信开放数据域的能力）：排行榜页会提示「在微信里打开，可以查看好友排行」。
- 分享：结算页的分享按钮把「挑战链接」复制到剪贴板，好友打开网址就是同一局僵尸。
- 震动：安卓 Chrome 支持，iPhone 的 Safari 不支持。
- 摇杆的拖拽在微信里用触摸，在电脑浏览器里用鼠标按住移动。

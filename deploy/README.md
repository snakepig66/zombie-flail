# 网页版部署

`dist/` 是纯静态文件，放到任何 HTTP 服务器的任意目录下即可，没有后端、没有数据库。

## 本机预览

```bash
node scripts/webbuild.mjs
node scripts/serve.mjs 5178
# 浏览器打开 http://127.0.0.1:5178/dist/index.html
```

## 发布到服务器

```bash
node scripts/webbuild.mjs
scp -r dist/* 用户@服务器:/var/www/xiangjiangshi/
```

nginx 配置见 `deploy/xiangjiangshi.nginx.conf`：一个只监听该站点的 server 块，80 端口把 http 跳到 https，443 用 certbot 签发的证书。

## 网页版与微信版的差别

- 存档在浏览器的 localStorage 里（按域名隔离），换浏览器或清除网站数据后进度会丢。
- 没有广告：复活、金币翻倍、每日免费金币的入口自动隐藏。
- 没有好友排行榜（那是微信开放数据域的能力）：排行榜页会提示「在微信里打开，可以查看好友排行」。
- 分享：结算页的分享按钮把「挑战链接」复制到剪贴板，好友打开网址就是同一局僵尸。
- 震动：安卓 Chrome 支持，iPhone 的 Safari 不支持。

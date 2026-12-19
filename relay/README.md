# CookieBridge 局域网中继 + Cloudflare Tunnel

扩展本身不能监听端口。这个中继是一个零依赖的 Node.js WebDAV 服务，负责保存
`cookiebridge-sync.json`；扩展把它当普通 WebDAV 使用。局域网直接访问内网 IP，
外网通过 Cloudflare Tunnel。

## 1. 启动中继

```powershell
cd relay
Copy-Item .env.example .env
notepad .env
node server.mjs
```

Windows 防火墙放行 TCP 8787（仅专用网络）；另一台设备访问：

```text
http://<这台设备的局域网 IP>:8787/dav/
```

健康检查：`http://<IP>:8787/healthz`。

## 2. 配置扩展

- 局域网地址：`http://<这台设备的局域网 IP>:8787/dav/`
- 公网地址：Cloudflare Tunnel 暴露的 `https://sync.judekwong.com/dav/`
- 用户名/密码：`relay/.env` 里的 `CB_RELAY_USER` / `CB_RELAY_PASS`
- 连接方式：自动（局域网优先，失败回退公网）

两个地址必须指向同一份中继数据。密码建议使用长随机值。

## 3. Cloudflare Tunnel

安装 cloudflared 后：

```powershell
cloudflared tunnel login
cloudflared tunnel create cookiebridge-sync
cloudflared tunnel route dns cookiebridge-sync sync.judekwong.com
```

把 `cloudflared/config.example.yml` 复制为 `%USERPROFILE%\.cloudflared\config.yml`，
将 `TUNNEL_ID` 替换为实际 ID，然后：

```powershell
cloudflared tunnel run cookiebridge-sync
```

或在 Docker 中运行 `cloudflare/cloudflared`，把 `service` 指向 `http://relay:8787`。
Cloudflare 负责公网 HTTPS；中继本身只需监听内网。

## 4. 安全

- 中继默认要求 Basic Auth；不要把无密码的中继暴露到公网。
- 局域网 HTTP 只建议在可信 Wi-Fi 使用；公网必须走 Cloudflare Tunnel 的 HTTPS。
- Cookie 仍然先经过扩展的 AES-256-GCM 加密；中继只保存密文。
- 数据目录 `relay/data/` 已被 gitignore，不要提交或上传。
- 公网地址泄露时，攻击者仍需 WebDAV 账号密码和同步口令。

## 5. Docker

```powershell
cd relay
Copy-Item .env.example .env
docker compose up -d --build
```

`docker-compose.yml` 会读取 `.env` 中的用户名/密码，数据保存在 `relay/data/`。

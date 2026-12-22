# 快速获取 Pitot 登录链接

当前独立控制台部署在 `https://pitot.gxai.site/console/`，认证由现有 Docker Pitot 实例 `fanout` 提供。

Pitot 本地认证不使用用户名密码。未配置 SMTP 时，管理员使用一次性登录链接；链接有效期 15 分钟，只能使用一次。登录成功后，浏览器会获得该域名的长期会话 Cookie，后续直接打开控制台即可。

## 一条命令生成适用于 pitot.gxai.site 的链接

把 `<email>` 换成现有 active 用户邮箱：

```bash
EMAIL='<email>'

raw=$(docker exec fanout pitot login-link "$EMAIL" 2>&1)
link=$(printf '%s\n' "$raw" | sed -n 's/^  \(http[^[:space:]]*\)$/\1/p' | head -n 1)

if [ -z "$link" ]; then
  printf '%s\n' "$raw" >&2
  exit 1
fi

token=$(python3 -c \
  'import sys, urllib.parse; print(urllib.parse.parse_qs(urllib.parse.urlsplit(sys.argv[1]).query).get("login_token", [""])[0])' \
  "$link")

printf 'https://pitot.gxai.site/login?login_token=%s\n' "$token"
```

打开输出的 URL，完成登录后访问：

```text
https://pitot.gxai.site/console/
```

## 两条命令版

不需要自动替换域名时，可以直接查看 Pitot 打印的链接：

```bash
docker exec fanout pitot login-link 'admin@fanout.gxai.site'
```

输出中的链接可能指向 `https://fanout.gxai.site/login?...`。如果要登录独立控制台，请将**同一 token** 用于：

```text
https://pitot.gxai.site/login?login_token=<token>
```

不要直接打开 `fanout.gxai.site` 的链接来完成 `pitot.gxai.site` 的登录：Pitot 使用 host-only 的 `__Host-pitot_session` Cookie，两个域名不共享登录态。

## 会话保持时间

当前 `fanout` 容器的会话配置为：

```text
PITOT_SESSION_IDLE_TTL=2160h      # 90 天无活动
PITOT_SESSION_ABSOLUTE_TTL=8760h  # 最长 1 年
```

登录 Cookie 会持久化到浏览器；只要在空闲期限内使用，并且未超过绝对期限，就不需要重新登录。退出登录、清除 Cookie、撤销用户会话或更换浏览器/设备后，需要重新获取链接。

登录链接本身是临时管理员凭据，不要提交到仓库、发送到群聊或写入日志。

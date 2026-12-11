#!/bin/bash
cd "$(dirname "$0")"
PORT=8000
if lsof -i :$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  echo "本地服务已在端口 $PORT 运行。"
else
  python3 -m http.server $PORT >/tmp/abcd-cards-server.log 2>&1 &
  sleep 1
fi
open "http://localhost:$PORT/projection.html"
open "http://localhost:$PORT/index.html"
echo "已打开大屏页 (projection.html) 和 扫码遥控端 (index.html)。关闭本窗口前请勿关闭终端。"

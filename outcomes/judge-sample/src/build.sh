#!/bin/sh
# 从 src/ 的底稿生成给评委下载的四个文件，和读不出来时用的 .md 备用件。要 pandoc 和 Google Chrome。
set -e
cd "$(dirname "$0")"
out=..
tmp=$(mktemp -d)
pandoc 工作日志-2026下半年.md -o "$out/工作日志-2026下半年.docx"
pandoc 组内分享-客服助手半年复盘.md -o "$out/组内分享-客服助手半年复盘.pptx"
{ echo '<style>'; cat pdf.css; echo '</style>'; } > "$tmp/style.html"
pandoc 带爸妈去日本-计划和复盘.md -s --metadata pagetitle=带爸妈去日本 -H "$tmp/style.html" -o "$tmp/trip.html"
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless --disable-gpu --no-pdf-header-footer \
  --print-to-pdf="$out/带爸妈去日本-计划和复盘.pdf" "$tmp/trip.html" 2>/dev/null
rm -r "$tmp"
cp 随手记-2026下半年.md "$out/"
mkdir -p "$out/备用-md"
cp 工作日志-2026下半年.md 组内分享-客服助手半年复盘.md 带爸妈去日本-计划和复盘.md "$out/备用-md/"

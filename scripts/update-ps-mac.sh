#!/bin/bash
# One-time bootstrap for the standalone Photoshop helper and External plugin.
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
umask 077
fail(){ echo "更新停止：$*" >&2; exit 1; }
[[ $(uname -s) == Darwin && $EUID != 0 ]] || fail '请在当前 Mac 用户下运行。'
rev=9028b5bf9a34fa7ccb172ce5f010be7bf379bd91
id=com.local.lk888.psedit
appId=$id.desktop
support="$HOME/Library/Application Support"
plugin="$support/Adobe/UXP/Plugins/External/$id"
app="$HOME/Applications/局部改图.app"
readKey(){ /usr/bin/plutil -extract "$2" raw -o - "$1"; }
for candidate in "$app" /Applications/局部改图.app "$HOME"/Applications/*.app /Applications/*.app; do
  [[ -f "$candidate/Contents/Info.plist" ]] || continue
  if [[ $(readKey "$candidate/Contents/Info.plist" CFBundleIdentifier 2>/dev/null || true) == "$appId" ]]; then app="$candidate"; break; fi
done
[[ ! -L "$app" && ! -L "$plugin" ]] || fail '检测到链接目录，保留原安装。'
if [[ -e "$app" ]]; then
  [[ $(readKey "$app/Contents/Info.plist" CFBundleIdentifier) == "$appId" && -f "$app/Contents/Resources/app/desktop/plugin-service-main.cjs" ]] || fail '现有应用与独立助手不匹配。'
  [[ -w "$(dirname "$app")" ]] || fail '应用目录不可写。'
  signature=$(codesign -dv "$app" 2>&1 || true)
  if [[ "$signature" == *TeamIdentifier=* && "$signature" != *TeamIdentifier=not\ set* ]]; then fail '检测到开发者签名版，请保留签名版安装。'; fi
fi
checkVersion(){
  [[ -e "$1" ]] || return 0
  [[ -f "$1/manifest.json" && $(readKey "$1/manifest.json" id) == "$id" ]] || fail '发现未知插件，已保留。'
  local v
  v=$(readKey "$1/manifest.json" version)
  [[ $v =~ ^0\.1\.([0-9]+)$ ]] && (( 10#${BASH_REMATCH[1]} <= 20 )) || fail '本机版本较新或无法识别，拒绝降级。'
}
checkVersion "$plugin"
checkVersion "$app/Contents/Resources/ps-plugin"
base="$support/PS-LocalEdit-Updates"
mkdir -p "$base" "$(dirname "$plugin")" "$(dirname "$app")"
work=$(mktemp -d "$base/stage.XXXXXXXX")
backup=$(mktemp -d "$base/backup.XXXXXXXX")
appMoved=0; pluginMoved=0; appNew=0; pluginNew=0; doneOK=0; stopped=0
finish(){
  rc=$?
  set +e
  if (( ! doneOK )); then
    if (( appNew )); then
      if state=$(health) && owns "$state"; then osascript -e 'tell application id "com.local.lk888.psedit.desktop" to quit' >/dev/null 2>&1; fi
      mv "$app" "$backup/failed.app"
    fi
    if (( pluginNew )); then mv "$plugin" "$backup/failed-plugin"; fi
    if (( appMoved )); then mv "$backup/previous.bundle" "$app"; fi
    if (( pluginMoved )); then mv "$backup/previous-plugin" "$plugin"; fi
    if (( stopped )); then open -g "$app"; fi
    echo "未完成更新。请查看上方错误。备份位置 $backup"
  fi
  rm -rf "$work"
  exit "$rc"
}
trap finish EXIT
download(){
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --connect-timeout 15 --max-time 240 --retry 2 "$1" -o "$2"
  [[ $(shasum -a 256 "$2" | awk '{print $1}') == "$3" ]] || fail '文件校验未通过。'
}
echo '正在获取并校验局部改图 0.1.20…'
download "https://codeload.github.com/383158353-sys/cine-prompt/tar.gz/$rev" "$work/src.tgz" 8405f6ba1b585ca66cde26e8a0ef861d0db5abc741e3f1fc99af12fe9a3dc814
tar -xzf "$work/src.tgz" -C "$work" "cine-prompt-$rev/desktop"
src="$work/cine-prompt-$rev/desktop"
stage="$work/局部改图.app"
res="$stage/Contents/Resources"
if [[ -d "$app" ]]; then
  ditto "$app" "$stage"
else
  echo '未发现独立助手，正在准备 Mac 运行组件…'
  arch=x64
  digest=e567d13833d0e161d7749727355b98643461df3395b537cfa7bdddf8a8bfedff
  if [[ $(uname -m) == arm64 || $(sysctl -n hw.optional.arm64 2>/dev/null || true) == 1 ]]; then
    arch=arm64
    digest=1d75703019bb16461ae65f3081d7e6f5c0b11e901d0ccb5c343bcf7bcdd6435c
  fi
  download "https://github.com/electron/electron/releases/download/v44.5.1/electron-v44.5.1-darwin-$arch.zip" "$work/runtime.zip" "$digest"
  ditto -x -k "$work/runtime.zip" "$work/runtime"
  mv "$work/runtime/Electron.app" "$stage"
  plist="$stage/Contents/Info.plist"
  plutil -replace CFBundleIdentifier -string "$appId" "$plist"
  plutil -replace CFBundleName -string 局部改图 "$plist"
  plutil -remove CFBundleURLTypes "$plist" 2>/dev/null || true
  plutil -insert CFBundleURLTypes -json '[{"CFBundleURLName":"PS Local Edit","CFBundleURLSchemes":["pslocaledit"]}]' "$plist"
  rm -f "$res/default_app.asar"
fi
[[ ! -L "$res" && ! -L "$res/app" && ! -L "$res/app/desktop" ]] || fail '助手目录结构异常。'
if [[ -d "$res/app" ]] && [[ -n $(find "$res/app" -type l -print -quit) ]]; then fail '助手程序含链接，保留原安装。'; fi
mkdir -p "$res/app/desktop"
echo '{"name":"ps-local-edit-desktop","version":"0.1.20","main":"desktop/plugin-service-main.cjs"}' > "$res/app/package.json"
for file in "$src"/*.cjs "$src"/*.html "$src"/*.swift; do cp -f "$file" "$res/app/desktop/"; done
for dir in ps-plugin ps-companion; do
  rm -rf "$res/$dir"
  ditto "$src/integration/$dir" "$res/$dir"
  diff -qr "$src/integration/$dir" "$res/$dir"
done
if [[ -d "$plugin" ]] && [[ -n $(find "$plugin" -type l -print -quit) ]]; then fail '插件目录含链接，保留原安装。'; fi
if [[ -d "$plugin" ]]; then ditto "$plugin" "$work/external"; fi
ditto "$src/integration/ps-plugin" "$work/external"
codesign --force --sign - "$stage"
codesign --verify "$stage"
health(){ curl --noproxy '*' -fsS --max-time 2 -H 'X-PS-Local-Voice: 1' http://127.0.0.1:17402/health 2>/dev/null; }
owns(){
  local pid
  pid=$(printf '%s' "$1" | plutil -extract pid raw -o - -) || return 1
  [[ $pid =~ ^[0-9]+$ ]] && [[ $(ps -p "$pid" -o comm=) == "$app/Contents/MacOS/"* ]]
}
if state=$(health); then
  owns "$state" || fail '已有其他服务使用助手端口，未关闭它。'
  osascript -e 'tell application id "com.local.lk888.psedit.desktop" to quit'
  stopped=1
  for i in {1..20}; do if ! health >/dev/null; then break; fi; sleep 0.3; done
  if health >/dev/null; then fail '旧助手尚未退出。'; fi
fi
echo '正在更新助手和 Photoshop 插件…'
if [[ -d "$app" ]]; then mv "$app" "$backup/previous.bundle"; appMoved=1; fi
if [[ -d "$plugin" ]]; then mv "$plugin" "$backup/previous-plugin"; pluginMoved=1; fi
mv "$stage" "$app"; appNew=1
mv "$work/external" "$plugin"; pluginNew=1
open -g "$app"
for i in {1..35}; do if state=$(health) && owns "$state"; then break; fi; sleep 0.4; done
owns "$state" || fail '新版助手未通过启动检查。'
for file in "$src"/integration/ps-plugin/*.* "$src"/integration/ps-plugin/modules/*.js; do
  cmp "$file" "$plugin/${file#"$src/integration/ps-plugin/"}"
done
diff -qr "$src/integration/ps-plugin" "$app/Contents/Resources/ps-plugin"
cmp "$src/plugin-update.cjs" "$app/Contents/Resources/app/desktop/plugin-update.cjs"
doneOK=1
echo "局部改图 0.1.20 已更新，两份插件和助手启动检查通过。备份位置 $backup"
echo '若 Photoshop 已打开，请保存作品后重新打开 Photoshop 使新权限生效。'

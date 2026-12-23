[CmdletBinding()]
param([int]$WebPort=4173,[int]$ApiPort=18081,[ValidateSet("Both","Android","Harmony","None")][string]$Device='Both',[switch]$VerifyOnly)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$addr='http://127.0.0.1:4173'
$v=Invoke-RestMethod "http://127.0.0.1:$WebPort/api/venues" -TimeoutSec 10
if(!$v.venues){throw '请先运行 启动吃什么.bat 并等待服务就绪。'}
$site='.meal-data/demo-device'
& node.exe scripts/build.mjs --origin $addr --out $site
if($LASTEXITCODE){throw '构建失败。请在源码目录执行 npm.cmd ci。'}
if((Get-Content "$site/demo-url.txt" -Raw) -ne $addr){throw '设备地址不匹配。'}
Write-Host "设备页面已生成，电脑接口返回 $($v.venues.Count) 个地点。"
if($VerifyOnly){return}
if([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners().Port -contains 4183){throw '请先检查端口 4183，勿重复运行此脚本。'}
if($Device -in 'Both','Android'){
 if(Get-Command adb.exe -ErrorAction SilentlyContinue){
  & adb.exe reverse --no-rebind tcp:4173 tcp:4183
  if($LASTEXITCODE){Write-Warning '请检查 adb devices 与 adb reverse --list，已有同端口映射时请核对目标。'}
 }else{Write-Warning '未找到 adb，请按 README 手动连接 Android。'}
}
if($Device -in 'Both','Harmony'){
 if(Get-Command hdc.exe -ErrorAction SilentlyContinue){
  & hdc.exe rport tcp:4173 tcp:4183
  if($LASTEXITCODE){Write-Warning '请检查 hdc list targets 与 hdc fport ls。'}
 }else{Write-Warning '未找到 hdc，请按 README 手动连接鸿蒙。'}
}
$env:PORT='4183'
$env:MEAL_PORT="$ApiPort"
$env:SITE_DIR=$site
Write-Host '保持窗口打开，看到 4183 地址后再打开应用。结束请按 Ctrl+C。'
& node.exe scripts/preview.mjs

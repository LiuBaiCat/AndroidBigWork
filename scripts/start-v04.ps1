$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
New-Item -ItemType Directory -Force .meal-data | Out-Null
function Test-LocalPort([int]$Number){
  $client=[Net.Sockets.TcpClient]::new()
  try { $client.Connect('127.0.0.1',$Number); return $true } catch {return $false} finally {$client.Dispose()}
}
$lan=(Get-NetIPConfiguration | Where-Object {$_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' -and $_.InterfaceAlias -notmatch 'VMware|Meta'} | ForEach-Object {$_.IPv4Address.IPAddress} | Where-Object {$_ -match '^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)'} | Select-Object -First 1)
$demoHost=if($lan){$lan}else{'127.0.0.1'}
$envFile=Join-Path (Get-Location) '.env.local'
$envLines=if(Test-Path $envFile){[IO.File]::ReadAllLines($envFile)}else{@()}
$envLines=@($envLines|Where-Object {$_ -notmatch '^MEAL_API_ORIGIN='})+('MEAL_API_ORIGIN=http://'+$demoHost+':4173')
# Windows 上直接打开已有隐藏文件，避免用 Create 覆盖时被拒绝。
$envBytes=[Text.Encoding]::UTF8.GetBytes(($envLines -join [Environment]::NewLine)+[Environment]::NewLine)
$envStream=[IO.File]::Open($envFile,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::Write,[IO.FileShare]::None)
try {
  $envStream.Write($envBytes,0,$envBytes.Length)
  $envStream.SetLength($envBytes.Length)
} finally {
  $envStream.Dispose()
}
& npm.cmd run build
if($LASTEXITCODE -ne 0){throw '演示网页构建失败'}
if (!(Test-LocalPort 33317)) {
  Start-Process pwsh -ArgumentList '-NoProfile','-File','scripts/dev-db.ps1' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -RedirectStandardOutput '.meal-data/mysql.log' -RedirectStandardError '.meal-data/mysql-error.log' | Out-Null
  $deadline=(Get-Date).AddSeconds(35)
  while (!(Test-LocalPort 33317) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
  if (!(Test-LocalPort 33317)) { throw '本机 MySQL 未能在 35 秒内启动，请查看 .meal-data/mysql-error.log' }
}
if (Test-Path '.meal-data/bootstrap.sql') { Move-Item '.meal-data/bootstrap.sql' '.meal-data/bootstrap.applied' -Force }
$env:DB_PASSWORD=(Get-Content '.meal-data/mysql.env' -Raw).Trim().Substring(12)
$env:MEAL_PORT='18081'
if (!$env:MEAL_DEMO_POSTS) { $env:MEAL_DEMO_POSTS='true' }
if(Test-Path "$HOME/.jdks/jbr-21.0.11"){ $env:JAVA_HOME="$HOME/.jdks/jbr-21.0.11" }
if (!(Test-Path "$env:JAVA_HOME/bin/java.exe")) { throw '需要已安装的 JDK 21' }
mvn.cmd -f spring-backend/pom.xml -B -ntp -DskipTests package
if ($LASTEXITCODE -ne 0) { throw 'Spring Boot 构建失败' }
if (!(Test-LocalPort 18081)) {
  $api=Start-Process -FilePath "$env:JAVA_HOME/bin/java.exe" -ArgumentList '-jar','spring-backend/target/meal-0.4.0.jar' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -RedirectStandardOutput '.meal-data/app.log' -RedirectStandardError '.meal-data/app-error.log' -PassThru
  $api.Id | Set-Content '.meal-data/api.pid'
  $deadline=(Get-Date).AddSeconds(35)
  while (!(Test-LocalPort 18081) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
  if (!(Test-LocalPort 18081)) { Get-Content '.meal-data/app-error.log' -Tail 25; throw 'Spring Boot 未能在 35 秒内启动' }
}
$env:DB_PASSWORD=$null
$env:ADMIN_PASSWORD=$null
if (!(Test-LocalPort 4173)) {
  $node=(Get-Command node.exe).Source
  $web=Start-Process -FilePath $node -ArgumentList '--env-file-if-exists=.env.local','scripts/preview.mjs' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -RedirectStandardOutput '.meal-data/web.log' -RedirectStandardError '.meal-data/web-error.log' -PassThru
  $web.Id | Set-Content '.meal-data/web.pid'
  $deadline=(Get-Date).AddSeconds(10)
  while (!(Test-LocalPort 4173) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 300 }
  if (!(Test-LocalPort 4173)) { throw '本地预览没有启动' }
}
$check=Invoke-RestMethod -Uri 'http://127.0.0.1:4173/api/venues' -TimeoutSec 10
if(!$check.venues){throw '商家接口不可用'}
Write-Output "《吃什么》v0.4 本机服务已启动。电脑预览 http://127.0.0.1:4173，演示端地址 http://${demoHost}:4173"
if($lan){Write-Output '同一网络中的手机和模拟器可连接电脑演示服务。MySQL 与 Spring Boot 仍只监听本机。'}else{Write-Output '未找到局域网地址，当前仅本机可访问。'}

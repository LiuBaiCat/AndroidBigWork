param([ValidateRange(1024,65535)][int]$DbPort=33317,[ValidateRange(1024,65535)][int]$ApiPort=18081,[ValidateRange(1024,65535)][int]$WebPort=4173)
$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
New-Item -ItemType Directory -Force .meal-data | Out-Null
function Test-LocalPort([int]$Number){
  $client=[Net.Sockets.TcpClient]::new()
  try { $client.Connect('127.0.0.1',$Number); return $true } catch {return $false} finally {$client.Dispose()}
}
if (@(@($DbPort,$ApiPort,$WebPort)|Sort-Object -Unique).Count -ne 3){throw '请为三个服务指定不同端口'}
foreach($port in @($ApiPort,$WebPort)){if(Test-LocalPort $port){throw "端口 $port 正被使用，请停止本项目旧服务或更换端口"}}
if((Test-LocalPort $DbPort) -and !(Test-Path '.meal-data/mysql.env')){throw "数据库端口 $DbPort 已占用，请选择空闲端口"}
foreach($tool in 'npm.cmd','node.exe','pwsh.exe','mysql.exe','mysqld.exe','mvn.cmd'){Get-Command $tool -ErrorAction Stop | Out-Null}
if (!(Test-Path "$env:JAVA_HOME/bin/java.exe")){throw '请将 JAVA_HOME 指向 JDK 21'}
& node.exe scripts/build.mjs --origin '' --out .meal-data/web
if($LASTEXITCODE -ne 0){throw '演示网页构建失败'}
if (!(Test-LocalPort $DbPort)) {
  Start-Process pwsh -ArgumentList '-NoProfile','-File','scripts/dev-db.ps1','-DbPort',$DbPort -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -RedirectStandardOutput '.meal-data/mysql.log' -RedirectStandardError '.meal-data/mysql-error.log' | Out-Null
  $deadline=(Get-Date).AddSeconds(35)
  while (!(Test-LocalPort $DbPort) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
  if (!(Test-LocalPort $DbPort)) { throw '本机 MySQL 未能在 35 秒内启动，请查看 .meal-data/mysql-error.log' }
}
if (Test-Path '.meal-data/bootstrap.sql') { Move-Item '.meal-data/bootstrap.sql' '.meal-data/bootstrap.applied' -Force }
$env:DB_PASSWORD=(Get-Content '.meal-data/mysql.env' -Raw).Trim().Substring(12)
$env:MYSQL_PWD=$env:DB_PASSWORD
try {
 $actual=mysql.exe --no-defaults '--host=127.0.0.1' "-P$DbPort" -umeal -N -r -e 'SELECT @@datadir' meal
 if($LASTEXITCODE -or (Resolve-Path $actual).Path.TrimEnd('\') -ne (Resolve-Path .meal-data/mysql-dev).Path){throw '请检查开发库目录与端口'}
} finally { $env:MYSQL_PWD=$null }
$env:DB_URL="jdbc:mysql://127.0.0.1:$DbPort/meal?serverTimezone=Asia/Shanghai"
$env:DB_USER='meal'
$env:MEAL_PORT="$ApiPort"
$env:PORT="$WebPort"
$env:SITE_DIR='.meal-data/web' 

if (!(Test-Path "$env:JAVA_HOME/bin/java.exe")) { throw '需要已安装的 JDK 21' }
mvn.cmd -f spring-backend/pom.xml -B -ntp -DskipTests package
if ($LASTEXITCODE -ne 0) { throw 'Spring Boot 构建失败' }
if (!(Test-LocalPort $ApiPort)) {
  $api=Start-Process -FilePath "$env:JAVA_HOME/bin/java.exe" -ArgumentList '-jar','spring-backend/target/meal-0.4.0.jar' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -RedirectStandardOutput '.meal-data/app.log' -RedirectStandardError '.meal-data/app-error.log' -PassThru
  $api.Id | Set-Content '.meal-data/api.pid'
  $deadline=(Get-Date).AddSeconds(35)
  while (!(Test-LocalPort $ApiPort) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 500 }
  if (!(Test-LocalPort $ApiPort)) { Get-Content '.meal-data/app-error.log' -Tail 25; throw 'Spring Boot 未能在 35 秒内启动' }
}
$env:DB_PASSWORD=$null
$env:ADMIN_PASSWORD=$null
if (!(Test-LocalPort $WebPort)) {
  $node=(Get-Command node.exe).Source
  $web=Start-Process -FilePath $node -ArgumentList 'scripts/preview.mjs' -WorkingDirectory (Get-Location).Path -WindowStyle Hidden -RedirectStandardOutput '.meal-data/web.log' -RedirectStandardError '.meal-data/web-error.log' -PassThru
  $web.Id | Set-Content '.meal-data/web.pid'
  $deadline=(Get-Date).AddSeconds(10)
  while (!(Test-LocalPort $WebPort) -and (Get-Date) -lt $deadline) { Start-Sleep -Milliseconds 300 }
  if (!(Test-LocalPort $WebPort)) { throw '本地预览没有启动' }
}
$check=Invoke-RestMethod "http://127.0.0.1:$WebPort/api/venues" -TimeoutSec 10
if(!$check.venues){throw '商家接口不可用'}
Write-Host "吃什么已启动 http://127.0.0.1:$WebPort 共 $($check.venues.Count) 个地点"


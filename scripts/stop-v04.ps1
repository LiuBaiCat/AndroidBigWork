$ErrorActionPreference='SilentlyContinue'
Set-Location "$PSScriptRoot/.."
foreach($file in @('.meal-data/web.pid','.meal-data/api.pid')){
  if(Test-Path $file){
    $processId=[int](Get-Content $file -Raw).Trim()
    $process=Get-Process -Id $processId -ErrorAction SilentlyContinue
    $command=(Get-CimInstance Win32_Process -Filter "ProcessId=$processId").CommandLine
    $expected=if($file -like '*web.pid'){'scripts/preview.mjs'}else{'spring-backend/target/meal-0.4.0.jar'}
    if($process -and $command -like "*$expected*"){Stop-Process -Id $processId}
    Remove-Item $file -Force
  }
}
Write-Output '已停止由 v0.4 启动脚本登记的网页与 API 进程。MySQL 开发服务继续运行。'

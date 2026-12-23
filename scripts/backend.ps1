$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
if (!$env:DB_PASSWORD) {
  $env:DB_PASSWORD=(Get-Content .meal-data/mysql.env -Raw).Trim().Substring(12)
}
if(Test-Path "$HOME/.jdks/jbr-21.0.11"){ $env:JAVA_HOME="$HOME/.jdks/jbr-21.0.11" }
mvn.cmd -f spring-backend/pom.xml -B -ntp package
if($LASTEXITCODE){throw '后端构建失败'}
& "$env:JAVA_HOME/bin/java.exe" -jar spring-backend/target/meal-0.4.0.jar

param([ValidateRange(1024,65535)][int]$DbPort=33317,[ValidateRange(1024,65535)][int]$TestPort=18085)
$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
$schema='meal_test_'+[guid]::NewGuid().ToString('N')
$env:MYSQL_PWD=(Get-Content .meal-data/local-admin.txt -Raw).Trim().Substring(9)
$mysqlArgs=@('--no-defaults','-uroot','--host=127.0.0.1',"-P$DbPort","-N","-r")
$dir=mysql.exe @mysqlArgs -e 'SELECT @@datadir'
if ((Resolve-Path $dir).Path.TrimEnd('\') -ne (Resolve-Path .meal-data/mysql-dev).Path){throw '非本项目开发库'}
"CREATE DATABASE $schema CHARACTER SET utf8mb4; GRANT SELECT,INSERT,UPDATE,DELETE,CREATE,INDEX,REFERENCES ON $schema.* TO 'meal'@'127.0.0.1';" | mysql.exe @mysqlArgs
if($LASTEXITCODE){throw '测试库初始化失败'}
try {
  $env:MYSQL_PWD=$null
  $env:MEAL_PORT="$TestPort"
  $env:DB_URL="jdbc:mysql://127.0.0.1:$DbPort/$schema"
  $env:DB_PASSWORD=(Get-Content .meal-data/mysql.env -Raw).Trim().Substring(12)
  $env:ADMIN_USERNAME='qa_admin'
  $env:ADMIN_PASSWORD=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(20))
  if(Test-Path "$HOME/.jdks/jbr-21.0.11"){ $env:JAVA_HOME="$HOME/.jdks/jbr-21.0.11" }
  node scripts/build.mjs --out .test-dist --origin ''
  if($LASTEXITCODE){throw '测试站点构建失败'}
  mvn.cmd -f spring-backend/pom.xml -B -ntp -q compile
  if($LASTEXITCODE){throw '后端编译失败'}
  mvn.cmd -f spring-backend/pom.xml -B -ntp -q dependency:build-classpath '-Dmdep.outputFile=target/runtime-classpath.txt' '-Dmdep.includeScope=runtime'
  if($LASTEXITCODE){throw '后端依赖解析失败'}
  $runtime=(Get-Content 'spring-backend/target/runtime-classpath.txt' -Raw).Trim()
  $env:MEAL_TEST_CLASSPATH=(Resolve-Path 'spring-backend/target/classes').Path+';'+$runtime
  node tests/spring.mjs
  if($LASTEXITCODE){throw '集成测试失败'}
} finally {
  $env:MYSQL_PWD=(Get-Content .meal-data/local-admin.txt -Raw).Trim().Substring(9)
  "REVOKE ALL PRIVILEGES ON $schema.* FROM 'meal'@'127.0.0.1'; DROP DATABASE $schema;" | mysql.exe @mysqlArgs
}



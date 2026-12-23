param([ValidateRange(1024,65535)][int]$DbPort=33317)
$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot/.."
$base=(New-Item -ItemType Directory -Force .meal-data).FullName.Replace('\','/')
$data="$base/mysql-dev"
$init="$base/bootstrap.sql"
if (!(Test-Path $data)) {
    $pw=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    $admin=[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    "DB_PASSWORD=$pw" | Set-Content "$base/mysql.env"
    @"
ALTER USER 'root'@'localhost' IDENTIFIED BY '$admin';
CREATE DATABASE meal CHARACTER SET utf8mb4;
CREATE USER 'meal'@'127.0.0.1' IDENTIFIED BY '$pw';
GRANT SELECT,INSERT,UPDATE,DELETE,CREATE,INDEX ON meal.* TO 'meal'@'127.0.0.1';
GRANT REFERENCES ON meal.* TO 'meal'@'127.0.0.1';
"@ | Set-Content $init
    "password=$admin" | Set-Content "$base/local-admin.txt"
    mysqld.exe --no-defaults --initialize-insecure "--datadir=$data" --console
    if ($LASTEXITCODE) { throw '初始化失败' }
}
$argsDb=@('--no-defaults',"--datadir=$data","--port=$DbPort",'--bind-address=127.0.0.1','--mysqlx=OFF','--console')
if (Test-Path $init) { $argsDb+="--init-file=$init" }
mysqld.exe @argsDb

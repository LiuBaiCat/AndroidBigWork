# 吃什么 0.6.0-dev 本地源码

校园选餐与约饭演示工程
请在 Windows 克隆仓库或将 ZIP 解压到实际的纯英文短路径，例如 D:\meal。根目录应能看到 package.json。仅映射盘符仍可能解析回中文目录，导致 Gradle 或 Hvigor 00306003 报错。

## 先试用

安装下方步骤生成的 Android 调试 APK 后可以体验游客选餐。未连接电脑的首次启动以 Android 为宜。鸿蒙未签名 HAP 供支持调试安装的模拟器使用，建议先连接下述服务。演示取材于一食堂一楼、校内后街的手绘资料，校外点位及菜单、价格、营业变化为示例。菜单识别为模拟，审核通过仍不公开。关注与约饭提醒只在应用内前台显示。年度报告按中国时区自然年统计，游客仅取本机最近 100 条中的当年记录，登录后取账号当年记录，不提供真实账单。

## 电脑与模拟器

1. 安装 PowerShell 7、Node.js 22.22.0 或同系列兼容版本、JDK 21、Maven 3.9、MySQL 8.0。将 pwsh、node、npm.cmd、mvn.cmd、mysqld.exe、mysql.exe 加入 PATH，设置 JAVA_HOME。首次获取依赖需要网络。确认 33317、18081、4173、4183 未被其他工程占用。请仅在可信网络演示，预览代理只监听本机回环地址，使用 HTTP。
2. 在根目录运行 npm.cmd ci，双击“启动吃什么.bat”。脚本自动在 .meal-data 初始化独立 MySQL 33317、Spring Boot 18081 和网页预览 4173。浏览器打开 http://127.0.0.1:4173/api/venues 检查地点列表，再打开 http://127.0.0.1:4173 体验网页。电脑预览使用同源 API。启动脚本中的 v0.4 与 meal-0.4.0.jar 属于服务模块命名。
3. 打开模拟器，将 Android SDK 的 platform-tools 或 DevEco SDK 的 toolchains 加入 PATH。用 adb devices 或 hdc list targets 确认对应平台只连了一台设备。在源码根目录执行 pwsh -File .\演示连接.ps1，可用 -Device Android 或 -Device Harmony 只连接一端。保持此窗口打开，看到 4183 端口启动后再开 App。脚本单独生成回环页面，电脑 4183 为设备提供静态页并转发接口至 18081。手机里的 127.0.0.1 指手机自己，所以必须反向映射。
4. 手动连接可先执行 pwsh -File .\演示连接.ps1 -Device None，另开窗口按所用平台执行 adb reverse tcp:4173 tcp:4183 或 hdc rport tcp:4173 tcp:4183。用 adb reverse --list 或 hdc fport ls 核对。若设备重启，请重新映射。若已有别的同端口映射，请先核对归属。设备安装包固定访问设备 4173，请保持到电脑 4183 的反向映射。
5. 从根目录运行 adb install -r android/app/build/outputs/apk/debug/app-debug.apk 或 hdc install -r harmony/entry/build/default/outputs/default/entry-default-unsigned.hap。若签名冲突，请使用新的测试模拟器。登录请现场注册演示账号，不使用个人常用密码。用两个不同账号分别建房发布、去广场申请、回房审批。公开卡片不含房间码，双方同意才可交换联系方式。拍板后自行点“我吃了”。
6. 在设备预览窗口按 Ctrl+C，再双击“停止吃什么.bat”。此操作停止脚本登记的网页和后端，开发库继续运行。仅在需要时移除本次建立的映射，Android 用 adb reverse --remove tcp:4173，鸿蒙对照 hdc fport ls 执行 hdc fport rm tcp:4173 tcp:4183。不要删除已有数据库。若界面空白，检查电脑的 4183/api/venues、设备映射与 WebView，重开应用。

## 从源码复建

在根目录用 PowerShell 7 运行以下命令。双端使用回环地址，在构建安装包前请显式指定地址。

    npm.cmd ci
    $env:MEAL_API_ORIGIN='http://127.0.0.1:4173'
    if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
    npm.cmd run build
    npm.cmd test
    mvn.cmd -f spring-backend/pom.xml -B -ntp package
    .\android\gradlew.bat -p android :app:assembleDebug

构建网页会同时写入 dist 与 harmony/entry/src/main/resources/rawfile/site。Android 需本机配置 ANDROID_HOME 或 android/local.properties，SDK 36，Gradle Wrapper 9.6.0 和 AGP 9.5.3。Gradle 守护进程按工程配置使用 JDK 25，须预装或允许下载。输出为 android/app/build/outputs/apk/debug/app-debug.apk。鸿蒙在完成网页构建后用 DevEco Studio 打开 harmony，配置 SDK 26.0.1，构建 entry 模块的 debug HAP。真机需自行完成签名。输出为 entry/build/default/outputs/default/ 下的未签名 HAP。

## 目录和测试

src 为共享界面与规则，server 为本地辅助模块，spring-backend/src/main 为 API、schema.sql 及初始地点数据，android 与 harmony 为客户端工程，scripts 与 tests 为脚本及测试。完整回归 npm.cmd run smoke 另需 Chrome 和按上述方式启动的本工程开发库。不包含原机配置、运行数据、账号、依赖缓存及打包输出。开源组件说明见 THIRD_PARTY.md，示例图出处见 src/images/来源.md。

## 从空目录复现

    git clone https://github.com/LiuBaiCat/AndroidBigWork.git D:\meal
    cd D:\meal

推荐 PowerShell 7.4 以上。首次运行需要 MySQL 8 自带的 mysqld.exe 和 mysql.exe，不需要预先创建数据库或修改系统 MySQL。初始化脚本在 .meal-data/mysql-dev 中建独立实例，自动生成随机密码并创建 meal 库和应用账号。Spring Boot 启动时执行 schema.sql 并载入地点。开发凭据、测试账号和上传数据仅保存在本机，切勿共享 .meal-data。保留这个目录即可下次继续使用。

若已有另一套开发服务，请在另一份干净源码目录使用独立端口。以下命令替代默认启动和连接步骤。电脑浏览器打开 http://127.0.0.1:4283 。设备仍使用 4173 到 4183 的映射，4183 应为空闲端口。

    npm.cmd ci
    pwsh -File scripts/start-v04.ps1 -DbPort 33427 -ApiPort 18191 -WebPort 4283
    pwsh -File .\演示连接.ps1 -WebPort 4283 -ApiPort 18191

另开终端在同一目录运行以下命令，验证隔离端口的服务。集成测试使用单独的临时库，需要 Chrome。

    npm.cmd test
    pwsh -File scripts/test-v04.ps1 -DbPort 33427 -TestPort 18195

鸿蒙命令行构建前在 DevEco Studio 安装匹配的 SDK。将安装目录下 tools/ohpm/bin、tools/hvigor/bin 和 sdk/default/openharmony/toolchains 加入 PATH，DEVECO_SDK_HOME 指向安装目录下的 sdk。先在项目根目录按上文构建网页，随后运行以下命令。

    cd harmony
    ohpm.bat install
    hvigorw.bat assembleHap --mode module -p module=entry@default -p product=default -p buildMode=debug --no-daemon
    cd ..

调试包只供本地模拟器演示。正式分发需要自己的签名。开发服务没有公网 HTTPS，不要用真实常用密码测试。
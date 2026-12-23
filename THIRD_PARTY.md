# 依赖及许可

前端版本按 package-lock.json，后端版本按 Maven 配置和实际构建的 JAR。完整依赖树可运行 npm.cmd ls --all 和 mvn.cmd -f spring-backend/pom.xml dependency:tree。

- lucide 0.468.0 使用 ISC，含 Feather 的 MIT 部分。qrcode-generator 1.4.4 使用 MIT。
- sharp 0.34.5 使用 Apache-2.0，esbuild 0.25.12 使用 MIT，playwright-core 1.56.1 使用 Apache-2.0。
- Spring Boot 3.5.12 的 Web、JDBC、Validation starter 与 Spring Security Crypto 6.5.9 使用 Apache-2.0。
- MySQL Connector/J 9.6.0 社区版使用 GPL-2.0 并附通用 FOSS 例外。MySQL Community Server 8.0.27 作为外部环境使用。
- Gradle Wrapper 9.6.0 与 Android Gradle Plugin 9.5.3 使用 Apache-2.0。鸿蒙工程依赖本机 DevEco SDK。
- 菜品示例图片按 Unsplash License 使用，见 src/images/来源.md。校园点位据团队提供的手绘图整理。

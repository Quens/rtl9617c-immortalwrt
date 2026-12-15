本项目在 crysister/rtl9617c-immortalwrt 基础上，进行基础配置定制。

## iStoreOS 分支 (`istoreos-25.12`)

本分支在 `master` 基础上叠加 iStoreOS 组件，RTL9617C 平台代码保持一致：

- `store` feed（linkease/istore）：`luci-app-store` 应用商店与 `luci-lib-taskd`。
- `third` feed（jjm2473/openwrt-third）：`luci-theme-argon` 与 `luci-app-argon-config`，替代原先在 CI 中手动克隆主题的步骤。
- CI 默认选中上述包，并保留中文语言、时区与 RTL9617C 的 PON / PE / QoS 组件。

以上改动尚未经过编译与实机验证。

📦 固件特性

预装 LuCI 应用

ONU / PON — 线路协议（10G EPON 非对称 / XG-PON）、LOID / ITU-T SN / MAC 认证、DDMI 光功率、OMCI

PE 卸载看板 — 双核 Taroko PE0/PE1 实时利用率与在线自检

QoS v2 — 首包七层 DPI + 硬件流控 / 审计

主题 — luci-theme-argon，中英文界面

WiFi名称密码： ImmortalWrt@ImmortalWrt-5G 默认密码12345678

下载固件

访问 Releases 页面 下载最新固件：

youhua_pt1570_h10_ct_2p5g-squashfs-sysupgrade.itb — 系统升级固件

youhua_pt1570_h10_ct_2p5g-initramfs-recovery.itb — U-Boot 恢复/首次刷写固件

⚠️ 刷机前置（重要）

PT1570 系列需要 U-Boot + factory.bin 才能刷入本固件：

U-Boot：使用 rtl9617c-uboot Release 中对应机型的 youhua-pt1570-h10-ct-2p5g.boot.bin，通过 rtl9617c-migration-tools 在原厂系统内刷入；

factory.bin（本机身份与校准）：通过 rtl9617c-factory 在备份文件中提取

rtl9617c-factory build --model youhua-pt1570-h10-ct-2p5g --env mtd1-env.bin --env2 mtd2-env2.bin --static-conf mtd3-static_conf.bin -o pt1570-ct-factory.bin

确认 dump 输出的 BASE_MAC / EPON_MAC / PON_SN / 5G、2.4G 校准都非空；

断电重启按住 Reset 进 U-Boot Web Failsafe（http://192.168.0.1/，网线插 千兆口），依次刷入 factory.bin 与 sysupgrade.itb；

首次刷写后 fit UBI 卷建立，之后可直接网页/SSH sysupgrade 升级。

从 OpenWrt/ImmortalWrt 升级：

sysupgrade -n /tmp/youhua_pt1570_h10_ct_2p5g-immortalwrt-rtl9617c-generic-youhua_pt1570_h10_ct_2p5g-squashfs-sysupgrade.itb


🙏 致谢

本项目整合了以下开源项目的成果：

项目	作者	贡献
rtl9617c-factory	lyq1996	Factory 镜像生成工具

rtl9617c-uboot	lyq1996	U-Boot With Web Failsafe

rtl9617c-immortalwrt	crysister	ImmortalWrt 主线移植

rtl9617c-packages	crysister	PON / PE / QoS / WFO 软件包与 LuCI

ImmortalWrt	immortalwrt	上游固件

Actions-OpenWrt	VIKINGYFY	GitHub Actions CI 框架参考


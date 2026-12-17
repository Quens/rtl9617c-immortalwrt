include $(TOPDIR)/rules.mk

LUCI_TITLE:=LuCI RTL9617C hardware status overview card
LUCI_DESCRIPTION:=Status overview card with CPU, hardware offload (PE0/PE1), PON protocol, RX signal and optical module temperature
LUCI_DEPENDS:=+luci-base +luci-app-rtl9617c-pon
LUCI_PKGARCH:=all
PKG_VERSION:=1.0.0
PKG_RELEASE:=1
PKG_LICENSE:=GPL-2.0-only

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature

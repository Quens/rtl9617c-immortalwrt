'use strict';
'require baseclass';
'require fs';
'require rpc';
'require uci';

var callPonStatus = rpc.declare({
	object: 'luci.rtl9617c-pon',
	method: 'status',
	expect: { '': {} },
	reject: true
});

var callDeviceStatus = rpc.declare({
	object: 'network.device',
	method: 'status',
	params: [ 'name' ],
	expect: { '': {} }
});

var protocolNames = {
	epon: 'EPON',
	'epon-d10g': _('10G EPON（非对称）'),
	'epon-bi10g': _('10G EPON（对称）'),
	gpon: 'GPON',
	xgpon: 'XG-PON',
	xgspon: 'XGS-PON'
};

var lastDeviceSample = {};

function flag(v) {
	return v === '1' || v === 1 || v === true;
}

function s16(raw) {
	var n = Number(raw);
	return (isFinite(n) && (n & 0x8000)) ? n - 0x10000 : n;
}

function formatRate(bps) {
	if (bps == null || !isFinite(bps) || bps < 0)
		return '—';

	var units = [ 'B/s', 'KiB/s', 'MiB/s', 'GiB/s' ];
	var v = bps, i = 0;

	while (v >= 1024 && i < units.length - 1) {
		v /= 1024;
		i++;
	}

	return v.toFixed(i ? 1 : 0) + ' ' + units[i];
}

function cpuSummary(cpuinfo, freqraw, governor) {
	var info = cpuinfo || '';
	var model = '';
	var m = /^model name\s*:\s*(.+)$/m.exec(info) || /^Processor\s*:\s*(.+)$/m.exec(info);
	if (m)
		model = m[1].trim();

	var cores = (info.match(/^processor\s*:/gm) || []).length;
	var parts = [];

	if (model)
		parts.push(model + (cores > 1 ? ' ×' + cores : ''));

	var freq = Number(freqraw);
	if (isFinite(freq) && freq > 0)
		parts.push((freq / 1000000).toFixed(1) + ' GHz');

	if (governor)
		parts.push(governor);

	return parts.length ? parts.join(' · ') : '—';
}

function cpuTemperature(raw) {
	if (raw == null || String(raw).trim() === '')
		return '—';

	var n = Number(raw);
	if (!isFinite(n))
		return '—';

	return (n / 1000).toFixed(1) + ' °C';
}

function peUtilisation(pon) {
	var pe = (pon || {}).pe || {};
	var cores = pe.cores || [];

	if (!cores.length)
		return pe.available === false ? _('不可用') : '—';

	return cores.map(function(core) {
		var pct = Number(core.util_permille);
		return 'PE' + (core.core != null ? core.core : '?') + ' ' +
			(isFinite(pct) ? (pct / 10).toFixed(1) + '%' : '—');
	}).join(' · ');
}

function activeProtocol(pon) {
	var mode = ((pon || {}).serdes || {}).mode;

	if (mode == null || mode === '')
		return '—';

	return protocolNames[mode] || String(mode);
}

function omciLive(data) {
	var omci = data.omci, path = data.data_path || {};

	return !!(omci && omci.live &&
		(omci.session == null || path.session == null ||
			String(omci.session) === String(path.session)));
}

function ponLinkState(data) {
	data = data || {};

	var serdes = data.serdes || {},
	    mac = data.mac || {},
	    mpcp = data.mpcp || {},
	    optical = data.optical || {};

	if (data.service && data.service.enabled === '0')
		return _('未启用');

	var failed = [ 'service', 'activation', 'bosa', 'serdes', 'mac', 'mpcp' ].filter(function(name) {
		return data[name] && data[name].error != null && +data[name].error !== 0;
	});

	if (failed.length)
		return _('初始化异常');

	if (flag(optical.tx_fault))
		return _('光模块发射故障');

	if (flag(optical.rx_los) || flag(serdes.rx_los))
		return _('接收失光');

	if (!protocolNames[serdes.mode] || serdes.configured == null)
		return _('状态不可用');

	if (serdes.configured === '0' || mac.enabled === '0' ||
	    (/^epon/.test(serdes.mode) && mpcp.enabled === '0'))
		return _('未启用');

	if (/^(gpon|xgpon|xgspon)$/.test(serdes.mode)) {
		var businessError = [ 'data_path', 'omci' ].filter(function(name) {
			return data[name] && (name !== 'omci' || omciLive(data)) &&
				data[name].error != null && +data[name].error !== 0;
		});

		if (businessError.length)
			return _('业务配置异常');

		if (!omciLive(data))
			return _('OMCI 状态不可用');

		if (+data.omci.auth > 1)
			return _('认证未通过');

		if (mac.activation === 'O5' && flag(mac.prepared))
			return flag((data.data_path || {}).configured)
				? _('已激活 · 业务已配置')
				: _('已激活 · 等待业务下发');

		return _('等待激活');
	}

	if (!flag(mpcp.enabled) || !/^[0-9a-f]+$/i.test(mpcp.registered || '') ||
	    !parseInt(mpcp.registered, 16))
		return _('等待注册');

	var ports = (data.oam_ports || []).filter(function(port) {
		return port && port.live && port.registered;
	});

	if (ports.some(function(port) { return port.auth_state === 'rejected'; }))
		return _('认证未通过');

	var accepted = ports.filter(function(port) {
		return port.auth_state === 'accepted' && port.discovery_stable;
	})[0];

	if (accepted) {
		if (accepted.auth_source === 'ctc-result')
			return _('已注册 · OLT 认证通过');
		if (accepted.auth_source === 'mac-discovery')
			return _('已注册 · OAM 就绪（MAC 模式）');
		return _('已注册 · OLT 配置已下发');
	}

	return _('已注册 · 等待认证');
}

function opticalTemperature(pon) {
	var raw = ((pon || {}).transceiver || {}).temperature_raw;

	if (raw == null || raw === '')
		return '—';

	return (s16(raw) / 256).toFixed(1) + ' °C';
}

function wanDevice() {
	var dev = uci.get('network', 'wan', 'device') || uci.get('network', 'wan', 'ifname');
	return (typeof dev === 'string' && dev.length) ? dev : null;
}

function rateFor(key, stats) {
	stats = stats || {};
	var rx = Number(stats.rx_bytes), tx = Number(stats.tx_bytes);
	if (!isFinite(rx) || !isFinite(tx))
		return '—';

	var now = Date.now();
	var previous = lastDeviceSample[key];
	lastDeviceSample[key] = { time: now, rx: rx, tx: tx };

	if (!previous)
		return _('采样中…');

	var elapsed = (now - previous.time) / 1000;
	if (!(elapsed > 0))
		return '—';

	return '↓' + formatRate(Math.max(0, rx - previous.rx) / elapsed) +
		' ↑' + formatRate(Math.max(0, tx - previous.tx) / elapsed);
}

function lanThroughput(brLanStatus) {
	// br-lan bridges all wired LAN ports and the WiFi AP interfaces, so its
	// counters include both wired and wireless LAN traffic. br-lan's tx_bytes
	// is router->LAN (client download) and rx_bytes is LAN->router (upload);
	// swap so ↓ is download and ↑ is upload from the LAN client's perspective.
	var stats = (brLanStatus || {}).statistics;
	if (stats)
		stats = { rx_bytes: stats.tx_bytes, tx_bytes: stats.rx_bytes };
	return rateFor('lan:br-lan-client', stats);
}

function portStats(pon, device) {
	var ports = (pon || {}).ports || [];
	for (var i = 0; i < ports.length; i++) {
		if (ports[i] && ports[i].device === device && ports[i].statistics)
			return ports[i].statistics;
	}
	return null;
}

function wanThroughput(pon, wanif, deviceStatus) {
	if (!wanif)
		return _('未提供');

	// Physical WAN ports (lan1-4, pon0) are all present in PON status;
	// virtual ones (e.g. pppoe-wan) fall back to network.device status.
	var stats = portStats(pon, wanif) || (deviceStatus || {}).statistics;
	return rateFor('wan:' + wanif, stats);
}

function cellValue(value) {
	if (Array.isArray(value))
		return E('div', {}, value.map(function(line) {
			return E('div', {}, [ line ]);
		}));

	return value != null ? value : '—';
}

return baseclass.extend({
	title: _('硬件'),

	load: function() {
		return L.resolveDefault(uci.load('network'), null).then(function() {
			var wanif = wanDevice() || 'lan1';

			return Promise.all([
				L.resolveDefault(callPonStatus(), {}),
				L.resolveDefault(fs.read('/proc/cpuinfo'), ''),
				L.resolveDefault(fs.read('/sys/class/thermal/thermal_zone0/temp'), ''),
				L.resolveDefault(fs.read('/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq'), ''),
				L.resolveDefault(fs.read('/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor'), ''),
				L.resolveDefault(callDeviceStatus(wanif), {}),
				L.resolveDefault(callDeviceStatus('br-lan'), {})
			]);
		});
	},

	render: function(data) {
		var pon = data[0] || {};
		var cpuinfo = data[1] || '';
		var tempraw = data[2] || '';
		var freqraw = data[3] || '';
		var governor = String(data[4] || '').trim();
		var wanStatus = data[5] || {};
		var brLanStatus = data[6] || {};
		var wanif = wanDevice() || 'lan1';

		var fields = [
			[ _('处理器'), cpuSummary(cpuinfo, freqraw, governor) ],
			[ _('CPU 温度'), cpuTemperature(tempraw) ],
			[ _('硬件卸载使用率(%)'), peUtilisation(pon) ],
			[ _('光链路协议'), activeProtocol(pon) ],
			[ _('光链路状态'), ponLinkState(pon) ],
			[ _('光模块温度'), opticalTemperature(pon) ],
			[ _('端口吞吐 (WAN)'), wanThroughput(pon, wanif, wanStatus) ],
			[ _('端口吞吐 (LAN)'), lanThroughput(brLanStatus) ]
		];

		var table = E('table', { 'class': 'table' });

		for (var i = 0; i < fields.length; i++) {
			table.appendChild(E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td left', 'width': '33%' }, [ fields[i][0] ]),
				E('td', { 'class': 'td left' }, [ cellValue(fields[i][1]) ])
			]));
		}

		return table;
	}
});

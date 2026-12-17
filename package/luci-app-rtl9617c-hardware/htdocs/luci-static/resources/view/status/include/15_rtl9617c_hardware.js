'use strict';
'require baseclass';
'require fs';
'require rpc';

var callPonStatus = rpc.declare({
	object: 'luci.rtl9617c-pon',
	method: 'status',
	expect: { '': {} },
	reject: true
});

var callCPUUsage = rpc.declare({
	object: 'luci',
	method: 'getCPUUsage'
});

var protocolNames = {
	epon: 'EPON',
	'epon-d10g': _('10G EPON（非对称）'),
	'epon-bi10g': _('10G EPON（对称）'),
	gpon: 'GPON',
	xgpon: 'XG-PON',
	xgspon: 'XGS-PON'
};

var lastPortSample = null;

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

function rxSignal(pon) {
	var optical = (pon || {}).optical || {};
	var serdes = (pon || {}).serdes || {};

	if (optical.rx_los == null && serdes.rx_los == null)
		return _('未提供');

	return (flag(optical.rx_los) || flag(serdes.rx_los)) ? _('丢失（LOS）') : _('正常');
}

function opticalTemperature(pon) {
	var raw = ((pon || {}).transceiver || {}).temperature_raw;

	if (raw == null || raw === '')
		return '—';

	return (s16(raw) / 256).toFixed(1) + ' °C';
}

function portThroughput(pon) {
	var ports = ((pon || {}).ports || []).filter(function(port) {
		return port && port.device && port.statistics;
	});

	var now = Date.now();
	var current = {};

	ports.forEach(function(port) {
		current[port.device] = {
			rx: Number(port.statistics.rx_bytes) || 0,
			tx: Number(port.statistics.tx_bytes) || 0
		};
	});

	var previous = lastPortSample;
	lastPortSample = { time: now, ports: current };

	if (!previous)
		return _('采样中…');

	var elapsed = (now - previous.time) / 1000;
	if (!(elapsed > 0))
		return '—';

	var lines = [];

	ports.forEach(function(port) {
		var cur = current[port.device];
		var old = previous.ports[port.device];

		if (!cur || !old)
			return;

		if (cur.rx === 0 && cur.tx === 0)
			return;

		var rx = Math.max(0, cur.rx - old.rx) / elapsed;
		var tx = Math.max(0, cur.tx - old.tx) / elapsed;

		lines.push(port.device + ' ↓' + formatRate(rx) + ' ↑' + formatRate(tx));
	});

	return lines.length ? lines : '—';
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
		return Promise.all([
			L.resolveDefault(callPonStatus(), {}),
			L.resolveDefault(callCPUUsage(), {}),
			L.resolveDefault(fs.read('/proc/cpuinfo'), ''),
			L.resolveDefault(fs.read('/sys/class/thermal/thermal_zone0/temp'), ''),
			L.resolveDefault(fs.read('/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq'), ''),
			L.resolveDefault(fs.read('/sys/devices/system/cpu/cpu0/cpufreq/scaling_governor'), '')
		]);
	},

	render: function(data) {
		var pon = data[0] || {};
		var cpuusage = data[1] || {};
		var cpuinfo = data[2] || '';
		var tempraw = data[3] || '';
		var freqraw = data[4] || '';
		var governor = String(data[5] || '').trim();

		var fields = [
			[ _('处理器'), cpuSummary(cpuinfo, freqraw, governor) ],
			[ _('CPU 占用'), cpuusage.cpuusage || '—' ],
			[ _('CPU 温度'), cpuTemperature(tempraw) ],
			[ _('硬件卸载占用'), peUtilisation(pon) ],
			[ _('运行协议'), activeProtocol(pon) ],
			[ _('接收光信号'), rxSignal(pon) ],
			[ _('光模块温度'), opticalTemperature(pon) ],
			[ _('端口吞吐'), portThroughput(pon) ]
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

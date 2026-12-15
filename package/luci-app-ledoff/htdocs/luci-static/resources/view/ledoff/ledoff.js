'use strict';
'require view';
'require form';
'require uci';

return view.extend({
	load: function() {
		return uci.load('ledoff');
	},

	render: function() {
		var m, s, o;

		m = new form.Map('ledoff', _('灯光控制'),
			_('统一管理设备的 LED 指示灯。总开关开启时保持系统默认状态，也可按时间段关闭；总开关关闭时立即关闭所有灯光，不再执行下方的关闭灯光开关与时间段设置。保存并应用后约 5 秒内生效。'));

		s = m.section(form.NamedSection, 'main', 'ledoff');
		s.addremove = false;
		s.anonymous = false;

		o = s.option(form.Flag, 'enabled', _('灯光总开关'),
			_('总开关。开启时保持系统默认状态（或按时间段策略关闭）；关闭时立即关闭全部灯光，忽略“关闭灯光”开关与起止时间设置。'));
		o.default = '1';
		o.rmempty = false;

		o = s.option(form.Flag, 'disable_led', _('关闭灯光'),
			_('开启后在设定的时间段内关闭全部 LED 灯。'));
		o.default = '0';
		o.rmempty = false;
		o.depends('enabled', '1');

		o = s.option(form.Value, 'start_time', _('开始时间'),
			_('关闭灯光的开始时间（HH:MM）。'));
		o.default = '00:00';
		o.placeholder = '00:00';
		o.rmempty = false;
		o.depends('enabled', '1');
		o.depends('disable_led', '1');
		o.validate = function(section_id, value) {
			if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value || ''))
				return _('时间格式无效，请使用 HH:MM（如 00:00）');
			return true;
		};

		o = s.option(form.Value, 'end_time', _('结束时间'),
			_('关闭灯光的结束时间（HH:MM）。开始时间与结束时间相同表示全天关闭所有灯光；结束时间早于开始时间表示跨夜，例如 22:00 到 07:00。'));
		o.default = '07:00';
		o.placeholder = '07:00';
		o.rmempty = false;
		o.depends('enabled', '1');
		o.depends('disable_led', '1');
		o.validate = function(section_id, value) {
			if (!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value || ''))
				return _('时间格式无效，请使用 HH:MM（如 07:00）');
			return true;
		};

		return m.render();
	}
});

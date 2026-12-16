// Variant configurator for quotations and sales orders.
//
// Every item row gets a small button at the front:
//  - empty row   → search template, choose attributes, see price, add
//  - variant     → open the configurator with the variant's values (reconfigure)
//  - other item  → no button
// Clicking into the row itself = normal ERPNext entry.

frappe.provide("variante_plus");

variante_plus.API = "erpnext_variante_plus.api";
variante_plus.DOCTYPES = ["Quotation", "Sales Order"];

// ---------------------------------------------------------------- Row button

variante_plus.setup_grid = function (frm) {
	const grid = frm.fields_dict.items && frm.fields_dict.items.grid;
	if (!grid) return;

	// One click handler and one observer per table – not again on every refresh.
	if (!grid.__evp_ready) {
		grid.__evp_ready = true;

		grid.wrapper.on("click", ".evp-row-btn", function (e) {
			e.preventDefault();
			e.stopPropagation();
			const cdn = $(this).closest(".grid-row").attr("data-name");
			const row = locals[grid.doctype] && locals[grid.doctype][cdn];
			if (row) variante_plus.open(frm, row);
		});

		let timer;
		new MutationObserver(() => {
			clearTimeout(timer);
			timer = setTimeout(() => variante_plus.decorate_rows(frm), 50);
		}).observe(grid.wrapper.find(".grid-body").get(0), { childList: true, subtree: true });
	}
	variante_plus.decorate_rows(frm);
};

variante_plus.variant_cache = {};

variante_plus.decorate_rows = function (frm) {
	const grid = frm.fields_dict.items.grid;
	const cache = variante_plus.variant_cache;
	const unknown = [
		...new Set(
			(frm.doc.items || []).map((d) => d.item_code).filter((c) => c && !(c in cache))
		),
	];

	const draw = () => {
		(grid.grid_rows || []).forEach((grid_row) => {
			const $index = grid_row.row && grid_row.row.find(".row-index");
			if (!$index || !$index.length) return;

			const code = grid_row.doc.item_code;
			const show = !code || cache[code];
			let $btn = $index.find(".evp-row-btn");

			if (!show) {
				$btn.remove();
				return;
			}
			if (!$btn.length) {
				$btn = $(
					`<button type="button" class="evp-row-btn"
						title="${__("Configure variant")}" aria-label="${__("Configure variant")}"></button>`
				).appendTo($index);
			}
		});
	};

	if (!unknown.length) return draw();

	frappe.db
		.get_list("Item", {
			filters: { name: ["in", unknown] },
			fields: ["name", "variant_of"],
			limit: unknown.length,
		})
		.then((rows) => {
			unknown.forEach((c) => (cache[c] = false));
			rows.forEach((r) => (cache[r.name] = Boolean(r.variant_of)));
			draw();
		});
};

variante_plus.DOCTYPES.forEach((doctype) => {
	frappe.ui.form.on(doctype, {
		refresh: (frm) => variante_plus.setup_grid(frm),
		items_add: (frm) => variante_plus.decorate_rows(frm),
	});
	frappe.ui.form.on(doctype + " Item", {
		item_code: (frm) => variante_plus.decorate_rows(frm),
	});
});

// ---------------------------------------------------------------- Dialog

variante_plus.open = function (frm, row) {
	const dialog = new frappe.ui.Dialog({
		title: __("Configure variant"),
		size: "large",
		fields: [
			{
				fieldtype: "Data",
				fieldname: "search",
				label: __("Search item template"),
				placeholder: __("Name or item code"),
			},
			{ fieldtype: "HTML", fieldname: "results" },
			{ fieldtype: "HTML", fieldname: "config" },
		],
		primary_action_label: __("Add"),
		primary_action: () => variante_plus.apply(frm, row, dialog),
	});
	dialog.$wrapper.addClass("evp-dialog");
	dialog.__frm = frm;
	dialog.get_primary_btn().prop("disabled", true);

	const $search = dialog.fields_dict.search.$input;
	let timer;
	$search.on("input", () => {
		clearTimeout(timer);
		timer = setTimeout(() => variante_plus.search(dialog, $search.val()), 250);
	});

	dialog.show();

	if (row.item_code) {
		// variant in the row → reconfigure directly
		dialog.set_df_property("search", "hidden", 1);
		variante_plus.load(frm, dialog, row.item_code);
	} else {
		variante_plus.search(dialog, "");
		setTimeout(() => $search.trigger("focus"), 300);
	}
};

variante_plus.search = function (dialog, txt) {
	frappe.call(`${variante_plus.API}.search_templates`, { txt }).then((r) => {
		const $results = dialog.fields_dict.results.$wrapper.empty();
		const list = r.message || [];
		if (!list.length) {
			$results.html(`<div class="text-muted evp-empty">${__("No item templates found")}</div>`);
			return;
		}
		const $list = $('<div class="evp-results"></div>').appendTo($results);
		list.forEach((t) => {
			$(`<button type="button" class="evp-result">
					<span class="evp-result-name"></span>
					<span class="evp-result-code text-muted"></span>
				</button>`)
				.find(".evp-result-name")
				.text(t.item_name)
				.end()
				.find(".evp-result-code")
				.text(t.name !== t.item_name ? t.name : "")
				.end()
				.on("click", function () {
					$list.find(".evp-result").removeClass("active");
					$(this).addClass("active");
					variante_plus.load(dialog.__frm, dialog, t.name);
				})
				.appendTo($list);
		});
	});
};

variante_plus.load = function (frm, dialog, item_code) {
	frappe
		.call(`${variante_plus.API}.get_configurator`, {
			item_code,
			price_list: frm.doc.selling_price_list,
			tax_category: frm.doc.tax_category,
			company: frm.doc.company,
			taxes: (frm.doc.taxes || []).map((t) => ({
				account_head: t.account_head,
				rate: t.rate,
				charge_type: t.charge_type,
				included_in_print_rate: t.included_in_print_rate,
			})),
		})
		.then((r) => {
			dialog.__cfg = r.message;
			variante_plus.render(frm, dialog);
		});
};

variante_plus.render = function (frm, dialog) {
	const cfg = dialog.__cfg;
	const fmt = (v) => format_currency(v, frm.doc.currency);
	const esc = frappe.utils.escape_html;

	const rows = cfg.attributes
		.map((a, i) => {
			const chosen = cfg.selected[a.attribute] || (a.values[0] && a.values[0].value);
			const options = a.values
				.map(
					(v) =>
						`<option value="${esc(v.value)}" ${v.value === chosen ? "selected" : ""}>${esc(
							v.value
						)}</option>`
				)
				.join("");
			return `<tr>
				<td class="evp-label">${esc(a.attribute)}</td>
				<td><select class="form-control input-xs" data-idx="${i}">${options}</select></td>
				<td class="text-right evp-net" data-idx="${i}"></td>
				<td class="text-right evp-gross" data-idx="${i}"></td>
			</tr>`;
		})
		.join("");

	const $config = dialog.fields_dict.config.$wrapper.html(`
		<table class="table table-sm evp-table">
			<colgroup>
				<col class="evp-col-label"><col class="evp-col-value">
				<col class="evp-col-price"><col class="evp-col-price">
			</colgroup>
			<thead><tr>
				<th></th><th></th>
				<th class="text-right">${__("Net")}</th>
				<th class="text-right">${__("Gross")}</th>
			</tr></thead>
			<tbody>
				<tr class="evp-base">
					<td class="evp-label">${__("Base price")}</td>
					<td>${esc(cfg.template_name)}</td>
					<td class="text-right evp-base-net"></td>
					<td class="text-right evp-base-gross"></td>
				</tr>
				${rows}
			</tbody>
			<tfoot>
				<tr class="evp-total">
					<td class="evp-label">${__("Total")}</td>
					<td class="evp-code"></td>
					<td class="text-right evp-total-net"></td>
					<td class="text-right evp-total-gross"></td>
				</tr>
				<tr>
					<td class="evp-label">${__("Tax rate")}</td>
					<td>${variante_plus.fmt_percent(cfg.tax_rate)}</td>
					<td colspan="2"></td>
				</tr>
				${variante_plus.stock_row(cfg.stock)}
			</tfoot>
		</table>
		<div class="evp-adjusted" hidden></div>`);

	const update = () => {
		const tax = flt(cfg.tax_rate); // from the template, not editable
		const gross = (v) => flt(v * (1 + tax / 100), 2);
		let total = flt(cfg.base_price);
		const abbrs = [];
		cfg.values = {};

		$config.find(".evp-base-net").text(fmt(cfg.base_price));
		$config.find(".evp-base-gross").text(fmt(gross(cfg.base_price)));

		cfg.attributes.forEach((a, i) => {
			const value = $config.find(`select[data-idx="${i}"]`).val();
			const v = a.values.find((x) => x.value === value) || {};
			cfg.values[a.attribute] = value;
			total += flt(v.add_price);
			if (v.abbr && !variante_plus.is_na(value) && !variante_plus.is_na(v.abbr)) {
				abbrs.push(v.abbr);
			}
			$config.find(`.evp-net[data-idx="${i}"]`).text(v.add_price ? fmt(v.add_price) : "");
			$config.find(`.evp-gross[data-idx="${i}"]`).text(v.add_price ? fmt(gross(v.add_price)) : "");
		});

		cfg.total = total;
		$config.find(".evp-total-net").text(fmt(total));
		$config.find(".evp-total-gross").text(fmt(gross(total)));
		$config.find(".evp-code").text([cfg.template_name, ...abbrs].join("-"));

		// availability of the chosen combination; not existing = 0
		const key = cfg.attributes.map((a) => cfg.values[a.attribute] || "").join("\x1f");
		const qty = (cfg.stock && cfg.stock.qty[key]) || {};
		$config.find(".evp-stock-qty").each(function () {
			const q = flt(qty[this.dataset.warehouse]);
			$(this)
				.text(format_number(q, null, Number.isInteger(q) ? 0 : 2))
				.toggleClass("evp-stock-none", !q);
		});
	};

	// Variant matrix: the latest choice wins, other attributes are adjusted.
	const excluded = new Set((cfg.exclusions || []).map((e) => variante_plus.pair_key(...e)));
	const $selects = $config.find("select");
	const $notice = $config.find(".evp-adjusted");
	const fits = (attr, value, others) =>
		others.every(([a, v]) => !excluded.has(variante_plus.pair_key(attr, value, a, v)));

	const on_change = (changed_idx, show_notice) => {
		const changes = excluded.size ? variante_plus.adjust(cfg, $selects, changed_idx, fits) : [];
		update();
		if (excluded.size) variante_plus.mark_unfit(cfg, $selects, fits);
		if (show_notice || changes.length) {
			$notice
				.html(
					changes
						.map(([a, v]) =>
							__("{0} was changed to {1}.", [esc(variante_plus.short_attr(cfg, a)), esc(v)])
						)
						.join("<br>")
				)
				.prop("hidden", !changes.length);
		}
	};

	$config.off("change").on("change", "select", function () {
		on_change(cint(this.dataset.idx), true);
	});
	on_change(0, false);
	dialog.get_primary_btn().prop("disabled", false);
};

variante_plus.pair_key = (a1, v1, a2, v2) =>
	[a1 + "\x1f" + v1, a2 + "\x1f" + v2].sort().join("\x1e");

// The chosen value stays; every other attribute (in template order) keeps its value
// if it fits, otherwise the nearest fitting one – first the following values, then the
// preceding ones.
// Works on a plain list of values (one per attribute) only; returns:
// { values: new list, changes: [[attribute index, new value], …] }
variante_plus.plan = function (cfg, values, changed_idx, fits) {
	const result = values.slice();
	const fixed = [[cfg.attributes[changed_idx].attribute, values[changed_idx]]];
	const changes = [];

	cfg.attributes.forEach((a, i) => {
		if (i === changed_idx) return;
		const current = values[i];
		if (fits(a.attribute, current, fixed)) {
			fixed.push([a.attribute, current]);
			return;
		}
		const pos = a.values.findIndex((v) => v.value === current);
		const order = [...a.values.slice(pos + 1), ...a.values.slice(0, Math.max(pos, 0)).reverse()];
		const next = order.find((v) => fits(a.attribute, v.value, fixed));
		const value = next ? next.value : current;
		if (next) changes.push([i, value]);
		result[i] = value;
		fixed.push([a.attribute, value]);
	});
	return { values: result, changes };
};

variante_plus.current_values = (cfg, $selects) =>
	cfg.attributes.map((_, i) => $selects.filter(`[data-idx="${i}"]`).val());

// Apply the selection; returns [[attribute, new value], …] for the notice.
variante_plus.adjust = function (cfg, $selects, changed_idx, fits) {
	const { changes } = variante_plus.plan(cfg, variante_plus.current_values(cfg, $selects), changed_idx, fits);
	changes.forEach(([i, value]) => $selects.filter(`[data-idx="${i}"]`).val(value));
	return changes.map(([i, value]) => [cfg.attributes[i].attribute, value]);
};

// Short name of an attribute for the hint in the selection: "iPhone 14-Colour" → "Colour".
variante_plus.short_attr = (cfg, attr) => {
	const prefix = (cfg.template_name || "") + "-";
	return attr.startsWith(prefix) && attr.length > prefix.length ? attr.slice(prefix.length) : attr;
};

// Values whose choice would change other attributes get a hint in their text,
// e.g. "Dual eSIM (changes Colour)". Colour alone is not enough: the open list is
// drawn by the operating system (macOS ignores it). They stay selectable.
variante_plus.mark_unfit = function (cfg, $selects, fits) {
	const values = variante_plus.current_values(cfg, $selects);
	cfg.attributes.forEach((a, i) => {
		$selects
			.filter(`[data-idx="${i}"]`)
			.find("option")
			.each(function () {
				const trial = values.slice();
				trial[i] = this.value;
				const { changes } = variante_plus.plan(cfg, trial, i, fits);
				const label = changes.length
					? __("{0} (changes {1})", [
							this.value,
							changes.map(([j]) => variante_plus.short_attr(cfg, cfg.attributes[j].attribute)).join(", "),
					  ])
					: this.value;
				if (this.textContent !== label) this.textContent = label;
				$(this).toggleClass("evp-unfit", !!changes.length);
			});
	});
};

// Available quantity per warehouse as the last row of the main table: warehouses side
// by side, starting in the value column (aligned with "iPhone 14"). update() fills in
// the numbers.
variante_plus.stock_row = function (stock) {
	if (!stock || !stock.warehouses.length) return "";
	const esc = frappe.utils.escape_html;
	const cols = stock.warehouses;
	return `<tr class="evp-stock-row">
		<td class="evp-label">${__("Available")}</td>
		<td colspan="3"><div class="evp-stock-wrap"><table class="evp-stock">
			<tr>${cols.map((w) => `<th>${esc(w.label)}</th>`).join("")}</tr>
			<tr>${cols
				.map((w) => `<td class="evp-stock-qty" data-warehouse="${esc(w.name)}"></td>`)
				.join("")}</tr>
		</table></div></td>
	</tr>`;
};

variante_plus.fmt_percent = (v) => `${format_number(flt(v), null, Number.isInteger(flt(v)) ? 0 : 2)} %`;

variante_plus.is_na = (v) => (v || "").trim().toLowerCase() === "n/a";

// ---------------------------------------------------------------- Apply

variante_plus.apply = function (frm, row, dialog) {
	const cfg = dialog.__cfg;
	if (!cfg) return;

	dialog.get_primary_btn().prop("disabled", true);
	frappe
		.call({
			method: `${variante_plus.API}.get_or_create_variant`,
			args: { template: cfg.template, values: cfg.values },
			freeze: true,
		})
		.then(async (r) => {
			const { item_code, created } = r.message;
			variante_plus.variant_cache[item_code] = true;
			dialog.hide();

			if (created) {
				frappe.show_alert({ message: __("Variant {0} created", [item_code]), indicator: "green" });
			}

			// From here ERPNext calculates: price list, discounts, taxes, totals.
			await frappe.model.set_value(row.doctype, row.name, "item_code", item_code);
			frappe.after_ajax(() => {
				// No price in the document's price list → set the configured price.
				const current = locals[row.doctype][row.name];
				if (current && current.item_code === item_code && !flt(current.price_list_rate)) {
					frappe.model.set_value(row.doctype, row.name, "rate", cfg.total);
				}
			});
		})
		.catch(() => dialog.get_primary_btn().prop("disabled", false));
};

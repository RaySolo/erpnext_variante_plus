// Copyright (C) 2025–2026 RaMP/IT
// License: GNU General Public License v3. See license.txt
//
// Item master:
// - Variant matrix on the template (tab Variants, below the variant attributes).
//   A tick = combination possible. Only removed ticks are stored
//   (child table custom_variant_exclusions, hidden).
// - Hide "Duplicate" for variants – that is what the configurator is for.
// - "Multiple Variants": the button counts only combinations the matrix allows.

frappe.provide("variante_plus.matrix");

frappe.ui.form.on("Item", {
	refresh(frm) {
		variante_plus.matrix.toggle_duplicate(frm);
		variante_plus.matrix.load(frm);
		variante_plus.matrix.patch_multiple_variants_dialog(frm);
	},
	has_variants(frm) {
		variante_plus.matrix.load(frm);
	},
	variant_based_on(frm) {
		variante_plus.matrix.load(frm);
	},
});

frappe.ui.form.on("Item Variant Attribute", {
	attribute(frm) {
		variante_plus.matrix.load(frm);
	},
	attributes_remove(frm) {
		variante_plus.matrix.load(frm);
	},
	disabled(frm) {
		variante_plus.matrix.load(frm);
	},
});

variante_plus.matrix.TABLE = "custom_variant_exclusions";

variante_plus.matrix.is_template = (frm) =>
	!frm.is_new() && frm.doc.has_variants && frm.doc.variant_based_on === "Item Attribute";

// ---------------------------------------------------------------- Duplicate

// ERPNext shows "Duplicate" twice: as a button at the top and in the "…" menu.
// Remove both for a variant; a copy would have the same attribute values anyway.
variante_plus.matrix.toggle_duplicate = function (frm) {
	if (!frm.doc.variant_of) return;
	frm.remove_custom_button(__("Duplicate"));
	const label = encodeURIComponent(__("Duplicate"));
	frm.page.menu.find(`[data-label="${label}"]`).parent().hide();
};

// ---------------------------------------------------------------- Matrix

variante_plus.matrix.key = (a1, v1, a2, v2) => {
	const pair = [
		[a1, v1],
		[a2, v2],
	].sort((x, y) => (x[0] + "\x1f" + x[1] < y[0] + "\x1f" + y[1] ? -1 : 1));
	return JSON.stringify(pair);
};

variante_plus.matrix.exclusions = function (frm) {
	const set = new Set();
	(frm.doc[variante_plus.matrix.TABLE] || []).forEach((r) =>
		set.add(variante_plus.matrix.key(r.attribute_1, r.value_1, r.attribute_2, r.value_2))
	);
	return set;
};

variante_plus.matrix.load = function (frm) {
	const field = frm.fields_dict.custom_variant_matrix;
	if (!field) return;
	if (!variante_plus.matrix.is_template(frm)) {
		field.$wrapper.empty();
		return;
	}
	frappe
		.xcall("erpnext_variante_plus.variant_matrix.get_matrix_data", { item_code: frm.doc.name })
		.then((data) => {
			frm.__evp_matrix = data;
			variante_plus.matrix.render(frm);
		});
};

variante_plus.matrix.render = function (frm) {
	const field = frm.fields_dict.custom_variant_matrix;
	const data = frm.__evp_matrix;
	if (!field || !data) return;
	const esc = frappe.utils.escape_html;

	// all values in one row, grouped by attribute
	const values = [];
	data.attributes.forEach((a, ai) => a.values.forEach((v) => values.push({ attr: a.attribute, ai, value: v })));

	const head = `<div class="evp-matrix-head">
		<div class="evp-matrix-title">${__("Variant Matrix")}</div>
		<p class="evp-matrix-help">${__(
			"Shows which values of different attributes can be offered together. A tick means: this combination is possible. Remove the tick for combinations that do not exist. Grey fields join two values of the same attribute – they are not a combination and cannot be clicked. The configurator in quotations and sales orders adjusts the selection automatically and points this out. New attribute values can be combined with all others at first."
		)}</p>
	</div>`;

	if (data.attributes.length < 2) {
		field.$wrapper.html(
			`<div class="evp-matrix">${head}<p class="text-muted">${__(
				"The matrix appears as soon as the template has at least two attributes."
			)}</p></div>`
		);
		return;
	}

	const excluded = variante_plus.matrix.exclusions(frm);
	const key = variante_plus.matrix.key;

	// lower triangle: row i, columns j < i. The first row would have no cell.
	const cols = values.slice(0, -1);
	const groups = [];
	cols.forEach((c) => {
		const last = groups[groups.length - 1];
		if (last && last.attr === c.attr) last.span++;
		else groups.push({ attr: c.attr, span: 1 });
	});

	let html = `<div class="evp-matrix">${head}<div class="evp-matrix-scroll"><table class="evp-matrix-table">
		<thead>
			<tr><th colspan="2"></th>${groups
				.map(
					(g, gi) =>
						// the last group often has only one column: the name may overflow to the right
						// instead of widening the column
						`<th class="evp-matrix-group ${gi === groups.length - 1 ? "evp-matrix-last" : ""}" colspan="${
							g.span
						}"><div>${esc(g.attr)}</div></th>`
				)
				.join("")}</tr>
			<tr><th colspan="2"></th>${cols
				.map((c, j) => {
					const first = j === 0 || cols[j - 1].ai !== c.ai;
					return `<th class="evp-matrix-col ${first ? "evp-matrix-start" : ""}"><span>${esc(
						c.value
					)}</span></th>`;
				})
				.join("")}</tr>
		</thead><tbody>`;

	values.forEach((r, i) => {
		if (i === 0) return;
		const first_of_attr = values[i - 1].ai !== r.ai;
		// row 0 is dropped, so only count values from index 1
		const span = values.filter((v, idx) => idx > 0 && v.ai === r.ai).length;
		const attr_cell =
			first_of_attr || i === 1
				? `<th class="evp-matrix-group-row" rowspan="${span}">${esc(r.attr)}</th>`
				: "";
		html += `<tr class="${first_of_attr ? "evp-matrix-start" : ""}">${attr_cell}<th class="evp-matrix-row">${esc(
			r.value
		)}</th>`;
		cols.forEach((c, j) => {
			const start = j === 0 || cols[j - 1].ai !== c.ai ? "evp-matrix-start" : "";
			if (j >= i) {
				html += `<td class="evp-matrix-empty ${start}"></td>`;
			} else if (c.ai === r.ai) {
				html += `<td class="evp-matrix-same ${start}"></td>`;
			} else {
				const k = key(r.attr, r.value, c.attr, c.value);
				html += `<td class="evp-matrix-cell ${start}"><input type="checkbox" ${
					excluded.has(k) ? "" : "checked"
				} ${frm.perm[0]?.write ? "" : "disabled"} data-key="${esc(k)}"></td>`;
			}
		});
		html += "</tr>";
	});
	html += `</tbody></table></div><div class="evp-matrix-conflicts"></div></div>`;

	field.$wrapper.html(html);
	field.$wrapper.find(".evp-matrix-cell input").on("change", function () {
		variante_plus.matrix.toggle(frm, JSON.parse(this.dataset.key), this.checked);
	});
	variante_plus.matrix.show_conflicts(frm);
};

variante_plus.matrix.toggle = function (frm, pair, possible) {
	const [[a1, v1], [a2, v2]] = pair;
	const table = variante_plus.matrix.TABLE;
	const key = variante_plus.matrix.key(a1, v1, a2, v2);
	const rows = frm.doc[table] || [];
	const existing = rows.filter((r) => variante_plus.matrix.key(r.attribute_1, r.value_1, r.attribute_2, r.value_2) === key);

	if (possible) {
		frm.doc[table] = rows.filter((r) => !existing.includes(r));
		frm.doc[table].forEach((r, i) => (r.idx = i + 1));
	} else if (!existing.length) {
		frm.add_child(table, { attribute_1: a1, value_1: v1, attribute_2: a2, value_2: v2 });
	}
	frm.dirty();
	variante_plus.matrix.show_conflicts(frm);
};

// Existing variants that contradict the matrix – notice only, nothing is changed.
variante_plus.matrix.show_conflicts = function (frm) {
	const data = frm.__evp_matrix;
	const $box = frm.fields_dict.custom_variant_matrix.$wrapper.find(".evp-matrix-conflicts");
	if (!data || !$box.length) return;

	const excluded = variante_plus.matrix.exclusions(frm);
	const names = Object.keys(data.variants).filter((name) => {
		const entries = Object.entries(data.variants[name]);
		return entries.some(([a1, v1], i) =>
			entries.slice(i + 1).some(([a2, v2]) => excluded.has(variante_plus.matrix.key(a1, v1, a2, v2)))
		);
	});

	if (!names.length) {
		$box.empty();
		return;
	}
	const route = `/desk/item?name=${encodeURIComponent(JSON.stringify(["in", names]))}`;
	$box.html(
		`<div class="evp-matrix-warning">${
			names.length === 1
				? __("1 existing variant contradicts the matrix.")
				: __("{0} existing variants contradict the matrix.", [names.length])
		} <a href="${route}">${__("Show")}</a></div>`
	);
};

// ---------------------------------------------------------------- Multiple variants

// ERPNext counts all combinations in the button. Here: only those the matrix allows.
// The dialog is built after the attribute values have loaded; hence the short wait.
variante_plus.matrix.patch_multiple_variants_dialog = function () {
	if (!erpnext.item || erpnext.item.__evp_patched) return;
	erpnext.item.__evp_patched = true;
	const original = erpnext.item.show_multiple_variants_dialog;

	erpnext.item.show_multiple_variants_dialog = function (frm) {
		const before = erpnext.item.multiple_variant_dialog;
		const result = original.apply(this, arguments);
		let tries = 0;
		const wait = setInterval(() => {
			const dialog = erpnext.item.multiple_variant_dialog;
			if ((dialog && dialog !== before) || ++tries > 50) {
				clearInterval(wait);
				if (dialog && dialog !== before) variante_plus.matrix.watch_count(frm, dialog);
			}
		}, 100);
		return result;
	};
};

variante_plus.matrix.watch_count = function (frm, dialog) {
	const excluded = variante_plus.matrix.exclusions(frm);
	if (!excluded.size) return;
	const $btn = dialog.get_primary_btn();

	const count = () => {
		const selected = frm.doc.attributes
			.filter((r) => !r.disabled)
			.map((r) => ({ attr: r.attribute, values: dialog.get_value(frappe.scrub(r.attribute)) || [] }))
			.filter((s) => s.values.length);
		if (!selected.length) return null;

		let combos = [[]];
		selected.forEach((s) => {
			combos = combos.flatMap((c) => s.values.map((v) => c.concat([[s.attr, v]])));
		});
		return combos.filter(
			(c) =>
				!c.some(([a1, v1], i) =>
					c.slice(i + 1).some(([a2, v2]) => excluded.has(variante_plus.matrix.key(a1, v1, a2, v2)))
				)
		).length;
	};

	const update = () => {
		const n = count();
		if (n === null) return;
		const label = n === 1 ? __("Make {0} Variant", [n]) : __("Make {0} Variants", [n]);
		if ($btn.html() !== label) $btn.html(label);
		n ? dialog.enable_primary_action() : dialog.disable_primary_action();
	};

	// ERPNext resets the text on every change – correct it afterwards.
	new MutationObserver(() => {
		const n = count();
		if (n === null) return;
		const label = n === 1 ? __("Make {0} Variant", [n]) : __("Make {0} Variants", [n]);
		if ($btn.html() !== label) update();
	}).observe($btn[0], { childList: true, characterData: true, subtree: true });
	update();
};

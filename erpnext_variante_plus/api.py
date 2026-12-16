"""API for the variant configurator in quotations and sales orders."""

import frappe
from frappe import _
from frappe.utils import flt

from erpnext_variante_plus.variant_matrix import get_exclusions

NA = "n/a"


def is_na(value) -> bool:
	""""n/a" = the attribute does not apply to this variant."""
	return (value or "").strip().lower() == NA


@frappe.whitelist()
def search_templates(txt: str | None = None) -> list[dict]:
	"""Search item templates (items with variants) – ERPNext itself cannot do this."""
	or_filters = None
	if txt:
		or_filters = {"name": ["like", f"%{txt}%"], "item_name": ["like", f"%{txt}%"]}

	return frappe.get_list(
		"Item",
		filters={"has_variants": 1, "disabled": 0, "variant_based_on": "Item Attribute"},
		or_filters=or_filters,
		fields=["name", "item_name", "item_group"],
		order_by="item_name asc",
		limit_page_length=20,
	)


@frappe.whitelist()
def get_configurator(
	item_code: str,
	price_list: str | None = None,
	tax_category: str | None = None,
	company: str | None = None,
	taxes: list | str | None = None,
) -> dict:
	"""Everything the dialog needs: base price, attributes in maintained order with
	abbreviation and surcharge, tax rate for the gross price and – for a variant – the
	currently selected values.

	item_code may be a template or a variant."""
	item = frappe.get_doc("Item", item_code)
	item.check_permission("read")

	selected = {}
	if item.variant_of:
		selected = {a.attribute: a.attribute_value for a in item.attributes}
		template = frappe.get_doc("Item", item.variant_of)
		template.check_permission("read")
	elif item.has_variants:
		template = item
	else:
		frappe.throw(_("{0} is neither an item template nor a variant.").format(item_code))

	attributes = []
	for row in template.attributes:
		values = frappe.get_all(
			"Item Attribute Value",
			filters={"parent": row.attribute, "parenttype": "Item Attribute"},
			fields=["attribute_value", "abbr", "custom_add_price"],
			order_by="idx asc",
		)
		attributes.append(
			{
				"attribute": row.attribute,
				"values": [
					{
						"value": v.attribute_value,
						"abbr": v.abbr,
						"add_price": flt(v.custom_add_price),
					}
					for v in values
				],
			}
		)

	return {
		"template": template.name,
		"template_name": template.item_name,
		"base_price": get_base_price(template, price_list),
		"tax_rate": get_tax_rate(template, tax_category, company, taxes),
		"attributes": attributes,
		"selected": selected,
		"stock": get_stock(template, company),
		# Variant matrix: pairs that do not exist – [[attribute, value, attribute, value], …]
		"exclusions": [[a1, v1, a2, v2] for (a1, v1), (a2, v2) in get_exclusions(template)],
	}


def get_stock(template, company: str | None = None) -> dict:
	"""Available quantity (stock minus quantity reserved for orders) of all existing
	variants per warehouse. Key per variant: its attribute values in template order,
	joined with the control character 0x1F – the dialog builds the same key from the
	current selection. Variants that do not exist are missing and count as 0 in the dialog.

	Shown are the company's warehouses that are not a group, not disabled, not a transit
	or rejected warehouse and have "Show in Configurator" set. If the template does not
	keep stock ("Maintain Stock" off), the row is omitted."""
	if not template.is_stock_item:
		return {"warehouses": [], "qty": {}}
	filters = {
		"is_group": 0,
		"disabled": 0,
		"is_rejected_warehouse": 0,
		"warehouse_type": ["!=", "Transit"],
		"custom_show_in_configurator": 1,
	}
	if company:
		filters["company"] = company
	warehouses = frappe.get_all(
		"Warehouse", filters=filters, fields=["name", "warehouse_name"], order_by="lft asc"
	)
	if not warehouses:
		return {"warehouses": [], "qty": {}}

	order = [row.attribute for row in template.attributes]
	variants = frappe.get_all("Item", filters={"variant_of": template.name}, pluck="name")
	keys = {}
	if variants:
		values = {}
		for a in frappe.get_all(
			"Item Variant Attribute",
			filters={"parent": ["in", variants], "parenttype": "Item"},
			fields=["parent", "attribute", "attribute_value"],
		):
			values.setdefault(a.parent, {})[a.attribute] = a.attribute_value
		keys = {code: "\x1f".join(v.get(attr) or "" for attr in order) for code, v in values.items()}

	qty = {}
	if keys:
		for b in frappe.get_all(
			"Bin",
			filters={"item_code": ["in", list(keys)], "warehouse": ["in", [w.name for w in warehouses]]},
			fields=["item_code", "warehouse", "actual_qty", "reserved_qty"],
		):
			available = max(flt(b.actual_qty) - flt(b.reserved_qty), 0)
			qty.setdefault(keys[b.item_code], {})[b.warehouse] = available

	return {
		"warehouses": [{"name": w.name, "label": w.warehouse_name} for w in warehouses],
		"qty": qty,
	}


@frappe.whitelist(methods=["POST"])
def get_or_create_variant(template: str, values: dict | str) -> dict:
	"""Find the matching variant (ERPNext logic), otherwise create it via ERPNext."""
	from erpnext.controllers.item_variant import create_variant, get_variant

	values = frappe.parse_json(values)
	frappe.has_permission("Item", doc=template, throw=True)

	if existing := get_variant(template, values):
		return {"item_code": existing, "created": False}

	frappe.has_permission("Item", ptype="create", throw=True)
	variant = create_variant(template, values)
	variant.insert()
	return {"item_code": variant.name, "created": True}


# ---------------------------------------------------------------- Helpers


def get_base_price(template, price_list: str | None = None) -> float:
	"""Base price of the template: item price in the document's price list, otherwise
	the standard selling rate stored on the template."""
	if price_list:
		rate = frappe.db.get_value(
			"Item Price",
			{"item_code": template.name, "price_list": price_list, "selling": 1},
			"price_list_rate",
		)
		if rate:
			return flt(rate)
	return flt(template.standard_rate)


def get_add_price(attribute: str, value: str) -> float:
	return flt(
		frappe.db.get_value(
			"Item Attribute Value",
			{"parent": attribute, "parenttype": "Item Attribute", "attribute_value": value},
			"custom_add_price",
		)
	)


def get_tax_rate(template, tax_category=None, company=None, taxes=None) -> float:
	"""Tax rate as ERPNext would calculate it for the row: the document's tax rows
	("On Net Total"), overridden per account by the item tax template. If the document
	has no taxes yet, the company's default sales tax template applies."""
	taxes = frappe.parse_json(taxes) or []
	if not taxes and company:
		default = frappe.db.get_value(
			"Sales Taxes and Charges Template", {"company": company, "is_default": 1, "disabled": 0}
		)
		if default:
			taxes = frappe.get_all(
				"Sales Taxes and Charges",
				filters={"parent": default, "parenttype": "Sales Taxes and Charges Template"},
				fields=["account_head", "rate", "charge_type", "included_in_print_rate"],
			)

	item_rates = get_item_tax_map(template, tax_category)
	return sum(
		flt(item_rates.get(t.get("account_head"), t.get("rate")))
		for t in taxes
		if t.get("charge_type") == "On Net Total" and not t.get("included_in_print_rate")
	)


def get_item_tax_map(template, tax_category=None) -> dict:
	"""Account → rate from the item tax template of the template or its item group
	(matching tax category before the one without category)."""
	rows = list(template.taxes)
	if not rows and template.item_group:
		rows = list(frappe.get_cached_doc("Item Group", template.item_group).taxes)
	if not rows:
		return {}

	row = next((r for r in rows if tax_category and r.tax_category == tax_category), None)
	row = row or next((r for r in rows if not r.tax_category), None) or rows[0]
	if not row.item_tax_template:
		return {}

	return {
		d.tax_type: flt(d.tax_rate)
		for d in frappe.get_cached_doc("Item Tax Template", row.item_tax_template).taxes
		if not d.not_applicable
	}

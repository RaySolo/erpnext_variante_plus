"""Derive variant price, name and description from the template and the attributes."""

import frappe
from frappe.utils import flt

from erpnext_variante_plus.api import get_add_price, get_base_price, is_na


def update_variant_description(doc, method=None):
	"""before_insert: set item code and name; description = template + values."""
	if not doc.variant_of:
		return

	template = frappe.get_cached_doc("Item", doc.variant_of)
	_set_variant_code(doc, template)
	doc.description = build_description(template.description, doc.attributes)


def update_variant_price(doc, method=None):
	"""before_save, new items only: standard selling rate = base price + surcharges.
	ERPNext creates the item price from it on insert."""
	if not doc.variant_of or not doc.is_new():
		return

	template = frappe.get_cached_doc("Item", doc.variant_of)
	doc.standard_rate = get_base_price(template) + sum(
		get_add_price(a.attribute, a.attribute_value) for a in doc.attributes
	)


def heritance_from_template(doc, method=None):
	"""on_update of the template: pass a changed description on to all variants."""
	if not doc.has_variants or not doc.has_value_changed("description"):
		return

	for name in frappe.get_all("Item", filters={"variant_of": doc.name}, pluck="name"):
		attributes = frappe.get_all(
			"Item Variant Attribute",
			filters={"parent": name, "parenttype": "Item"},
			fields=["attribute", "attribute_value"],
			order_by="idx asc",
		)
		frappe.db.set_value("Item", name, "description", build_description(doc.description, attributes))


# ---------------------------------------------------------------- Helpers


def build_description(template_description, attributes) -> str:
	lines = [a.attribute_value for a in attributes if a.attribute_value and not is_na(a.attribute_value)]
	return (template_description or "") + "".join(f"{v}<br>" for v in lines)


def _set_variant_code(doc, template):
	"""Name = template name + abbreviations without n/a ("iPhone 14-256-SI").
	Item code: if the site assigns item codes via a naming series, the variant also gets
	the next free number from its template's series. Otherwise the ERPNext standard
	applies (template item code + abbreviations)."""
	from erpnext.controllers.item_variant import get_variant_abbreviations

	used = [a for a in doc.attributes if not is_na(a.attribute_value)]
	abbrs = [x for x in get_variant_abbreviations(used) if not is_na(x)]
	suffix = "-" + "-".join(abbrs) if abbrs else ""
	doc.item_name = template.item_name + suffix

	if frappe.db.get_default("item_naming_by") == "Naming Series" and template.naming_series:
		from frappe.model.naming import make_autoname

		doc.naming_series = template.naming_series
		doc.item_code = make_autoname(template.naming_series, doc=doc)
	else:
		doc.item_code = template.item_code + suffix

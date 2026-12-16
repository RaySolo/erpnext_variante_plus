"""Buying price for variants: Base Buying Rate of the template + Add Buying Price of
the attribute values.

- The base buying rate is stored on the template (field custom_base_buying_rate).
  ERPNext passes it on to all variants because the field is listed in the Item Variant
  Settings (add_variant_field).
- If a variant has no price in the default buying price list, one is created: when the
  variant is created and when a quotation or sales order is saved. An existing price is
  never overwritten – purchasing maintains it.
"""

import erpnext
import frappe
from frappe.utils import flt

FIELD = "custom_base_buying_rate"


# ---------------------------------------------------------------- Events


def on_variant_insert(doc, method=None):
	"""Item after_insert: a new variant gets its buying price right away."""
	if doc.variant_of:
		ensure_buying_price(doc.name)


def on_sales_document(doc, method=None):
	"""Quotation/Sales Order on_update: add a buying price for variants in the document
	that have none."""
	codes = {row.item_code for row in doc.get("items") or [] if row.item_code}
	if not codes:
		return
	variants = frappe.get_all(
		"Item", filters={"name": ["in", list(codes)], "variant_of": ["is", "set"]}, pluck="name"
	)
	for code in variants:
		ensure_buying_price(code)


# ---------------------------------------------------------------- Core


def ensure_buying_price(item_code: str) -> bool:
	"""Create the variant's buying price if it is missing. True if created."""
	price_list = get_buying_price_list()
	if not price_list:
		return False
	if frappe.db.exists("Item Price", {"item_code": item_code, "price_list": price_list}):
		return False

	rate = get_variant_buying_rate(item_code)
	if not rate:
		return False

	default_currency = erpnext.get_default_currency()
	currency = frappe.get_cached_value("Price List", price_list, "currency") or default_currency
	if default_currency and currency != default_currency:
		from erpnext.setup.utils import get_exchange_rate

		exchange_rate = flt(get_exchange_rate(currency, default_currency, args="for_buying"))
		if not exchange_rate:
			return False
		rate = flt(rate / exchange_rate, frappe.get_precision("Item Price", "price_list_rate", currency))

	item = frappe.get_cached_value("Item", item_code, ["stock_uom", "brand"], as_dict=True)
	frappe.get_doc(
		{
			"doctype": "Item Price",
			"price_list": price_list,
			"item_code": item_code,
			"uom": item.stock_uom,
			"brand": item.brand,
			"currency": currency,
			"price_list_rate": rate,
		}
	).insert(ignore_permissions=True)  # even if the sales user may not create buying prices
	return True


def get_variant_buying_rate(item_code: str) -> float:
	"""Base buying rate (inherited, else from the template) + Add Buying Price of the
	values. 0 = no base buying rate."""
	item = frappe.get_cached_doc("Item", item_code)
	base = flt(item.get(FIELD))
	if not base and item.variant_of:
		base = flt(frappe.db.get_value("Item", item.variant_of, FIELD))
	if not base:
		return 0
	return base + sum(get_add_buying_price(a.attribute, a.attribute_value) for a in item.attributes)


def get_add_buying_price(attribute: str, value: str) -> float:
	return flt(
		frappe.db.get_value(
			"Item Attribute Value",
			{"parent": attribute, "parenttype": "Item Attribute", "attribute_value": value},
			"custom_add_buying_price",
		)
	)


def get_buying_price_list() -> str | None:
	return frappe.db.get_single_value("Buying Settings", "buying_price_list") or frappe.db.get_value(
		"Price List", {"buying": 1, "enabled": 1}, order_by="creation asc"
	)


# ---------------------------------------------------------------- Inheritance


def add_variant_field():
	"""Add the base buying rate to the fields ERPNext copies to variants."""
	if not frappe.get_meta("Item").has_field(FIELD):
		return
	settings = frappe.get_single("Item Variant Settings")
	if any(row.field_name == FIELD for row in settings.fields):
		return
	settings.append("fields", {"field_name": FIELD})
	settings.save(ignore_permissions=True)


def remove_variant_field():
	settings = frappe.get_single("Item Variant Settings")
	keep = [row for row in settings.fields if row.field_name != FIELD]
	if len(keep) != len(settings.fields):
		settings.fields = keep
		settings.save(ignore_permissions=True)

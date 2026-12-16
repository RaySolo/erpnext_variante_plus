"""Variant matrix: which values of different attributes can be combined.

Maintained on the template (tab Variants, below the variant attributes). Only the
pairs that are NOT possible are stored, in the child table custom_variant_exclusions;
everything else – including newly added values – counts as possible.

Takes effect in three places:
- Item validate: a variant with an impossible combination is rejected
  (not during data import – fully defined items arrive there).
- "Create → Multiple Variants": impossible combinations are not created at all
  (replaces erpnext.controllers.item_variant.enqueue_multiple_variant_creation).
- Configurator in quotation/sales order: receives the pairs via get_configurator.
"""

import json

import frappe
from frappe import _

TABLE = "custom_variant_exclusions"


# ---------------------------------------------------------------- Pairs


def pair_key(attr_a, value_a, attr_b, value_b) -> tuple:
	"""A pair independent of order: ((attr, value), (attr, value)) sorted."""
	return tuple(sorted([(attr_a, value_a), (attr_b, value_b)]))


def get_exclusions(template) -> set:
	if isinstance(template, str):
		template = frappe.get_cached_doc("Item", template)
	return {
		pair_key(r.attribute_1, r.value_1, r.attribute_2, r.value_2) for r in template.get(TABLE) or []
	}


def find_conflicts(values: dict, exclusions: set) -> list[tuple]:
	"""All impossible pairs in a combination {attribute: value}."""
	items = [(a, v) for a, v in values.items() if v]
	conflicts = []
	for i, (a1, v1) in enumerate(items):
		for a2, v2 in items[i + 1 :]:
			key = pair_key(a1, v1, a2, v2)
			if key in exclusions:
				conflicts.append(key)
	return conflicts


def conflict_message(conflicts: list[tuple]) -> str:
	return "<br>".join(
		_("{0} „{1}“ and {2} „{3}“ cannot be combined (variant matrix).").format(a1, v1, a2, v2)
		for (a1, v1), (a2, v2) in conflicts
	)


# ---------------------------------------------------------------- Item events


def validate_item(doc, method=None):
	if doc.has_variants:
		_clean_template(doc)
	elif doc.variant_of:
		_check_variant(doc)


def _check_variant(doc):
	"""New variant or changed attributes: check the combination against the matrix."""
	if frappe.flags.in_import or doc.variant_based_on != "Item Attribute":
		return
	if not doc.is_new() and not doc.has_attribute_changes():
		return
	exclusions = get_exclusions(doc.variant_of)
	if not exclusions:
		return
	conflicts = find_conflicts({a.attribute: a.attribute_value for a in doc.attributes}, exclusions)
	if conflicts:
		frappe.throw(conflict_message(conflicts), title=_("Combination not possible"))


def _clean_template(doc):
	"""Remove pairs whose attribute is no longer on the template; merge duplicates and
	store them sorted. Values deleted from the item attribute stay behind harmlessly –
	they can never be chosen."""
	rows = doc.get(TABLE) or []
	if not rows:
		return
	attributes = {a.attribute for a in doc.attributes}
	seen, keep = set(), []
	for r in rows:
		if r.attribute_1 not in attributes or r.attribute_2 not in attributes:
			continue
		(a1, v1), (a2, v2) = key = pair_key(r.attribute_1, r.value_1, r.attribute_2, r.value_2)
		if key in seen or a1 == a2:
			continue
		seen.add(key)
		r.attribute_1, r.value_1, r.attribute_2, r.value_2 = a1, v1, a2, v2
		keep.append(r)
	if len(keep) != len(rows):
		doc.set(TABLE, keep)


# ---------------------------------------------------------------- Matrix on the template


@frappe.whitelist()
def get_matrix_data(item_code: str) -> dict:
	"""Values per attribute (maintained order) and existing variants with their values –
	the form computes matrix and contradictions from this, even before saving."""
	template = frappe.get_doc("Item", item_code)
	template.check_permission("read")

	attributes = []
	for row in template.attributes:
		if row.disabled:
			continue
		values = frappe.get_all(
			"Item Attribute Value",
			filters={"parent": row.attribute, "parenttype": "Item Attribute"},
			pluck="attribute_value",
			order_by="idx asc",
		)
		attributes.append({"attribute": row.attribute, "values": values})

	variants = {}
	names = frappe.get_all("Item", filters={"variant_of": template.name, "disabled": 0}, pluck="name")
	if names:
		for a in frappe.get_all(
			"Item Variant Attribute",
			filters={"parent": ["in", names], "parenttype": "Item"},
			fields=["parent", "attribute", "attribute_value"],
		):
			variants.setdefault(a.parent, {})[a.attribute] = a.attribute_value

	return {"attributes": attributes, "variants": variants}


# ---------------------------------------------------------------- Multiple variants


@frappe.whitelist(methods=["POST"])
def enqueue_multiple_variant_creation(item, args, use_template_image=False):
	"""Like ERPNext, but only combinations the variant matrix allows.
	Without matrix entries, ERPNext's own function runs unchanged."""
	from erpnext.controllers import item_variant

	if not get_exclusions(item):
		return item_variant.enqueue_multiple_variant_creation(item, args, use_template_image)

	frappe.has_permission("Item", ptype="create", throw=True)
	use_template_image = frappe.parse_json(use_template_image)
	args = json.loads(args) if isinstance(args, str) else args
	args = {key: values for key, values in args.items() if values}
	if not args:
		frappe.throw(_("Please select at least one attribute value"))

	combinations = valid_combinations(item, args)
	if len(combinations) >= 600:
		frappe.throw(_("Please do not create more than 500 items at a time"))
	if len(combinations) < 10:
		return create_variants(item, combinations, use_template_image)

	frappe.enqueue(
		"erpnext_variante_plus.variant_matrix.create_variants",
		item=item,
		combinations=combinations,
		use_template_image=use_template_image,
		now=frappe.in_test,
	)
	return "queued"


def valid_combinations(item, args: dict) -> list[dict]:
	from erpnext.controllers.item_variant import generate_keyed_value_combinations

	exclusions = get_exclusions(item)
	return [c for c in generate_keyed_value_combinations(args) if not find_conflicts(c, exclusions)]


def create_variants(item, combinations: list[dict], use_template_image=False) -> int:
	"""Like erpnext.controllers.item_variant.create_multiple_variants, but with a
	ready-made list of valid combinations."""
	from erpnext.controllers.item_variant import create_variant, get_variant

	template = frappe.get_doc("Item", item)
	count = 0
	for values in combinations:
		if not get_variant(item, args=values):
			variant = create_variant(item, values)
			if use_template_image and template.image:
				variant.image = template.image
			variant.save()
			count += 1
	return count

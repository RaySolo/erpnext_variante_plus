# Copyright (C) 2025–2026 RaMP/IT
# License: GNU General Public License v3. See license.txt

from frappe.model.document import Document


class VariantExclusion(Document):
	"""A combination of two attribute values that does not exist according to the
	variant matrix. Pairs are stored sorted (attribute_1/value_1 ≤ attribute_2/value_2)."""

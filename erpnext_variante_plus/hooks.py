app_name = "erpnext_variante_plus"
app_title = "ERPNext-Variante-Plus"
app_publisher = "RaMP/IT"
app_description = """Item variants with a surcharge per attribute value and a
variant configurator with instant price in quotations and sales orders."""
app_email = "post@ramp-it.de"
app_license = "gpl-3.0"
required_apps = ["erpnext"]

# Maintain variant price, name and description on the server
doc_events = {
	"Item": {
		"before_insert": "erpnext_variante_plus.controllers.update_variant.update_variant_description",
		"before_save": "erpnext_variante_plus.controllers.update_variant.update_variant_price",
		"on_update": "erpnext_variante_plus.controllers.update_variant.heritance_from_template",
		"after_insert": "erpnext_variante_plus.buying_price.on_variant_insert",
		"validate": "erpnext_variante_plus.variant_matrix.validate_item",
	},
	# Create a buying price if a variant in the document has none yet
	"Quotation": {"on_update": "erpnext_variante_plus.buying_price.on_sales_document"},
	"Sales Order": {"on_update": "erpnext_variante_plus.buying_price.on_sales_document"},
}

# Configurator dialog in quotations and sales orders.
# Checksum in the file name: the browser caches assets for 12 hours; this way it loads
# the new version after every change (and bench clear-cache).
def _asset(path):
	import hashlib
	import os

	full = os.path.join(os.path.dirname(__file__), "public", path)
	with open(full, "rb") as f:
		return f"/assets/erpnext_variante_plus/{path}?v={hashlib.md5(f.read()).hexdigest()[:8]}"


app_include_js = _asset("js/variant_configurator.js")
app_include_css = _asset("css/variant_configurator.css")

# Variant matrix on the template; hide "Duplicate" for variants
doctype_js = {"Item": "public/js/item.js"}

# "Multiple Variants": only create combinations the variant matrix allows
override_whitelisted_methods = {
	"erpnext.controllers.item_variant.enqueue_multiple_variant_creation": (
		"erpnext_variante_plus.variant_matrix.enqueue_multiple_variant_creation"
	),
}

# Fields of the app: surcharges (Add Price / Add Buying Price) on the attribute value,
# Base Buying Rate on the item, "Show in Configurator" on the warehouse, variant matrix
# on the template
fixtures = [
	{
		"dt": "Custom Field",
		"filters": [
			[
				"name",
				"in",
				[
					"custom_add_price",
					"Item Attribute Value-custom_add_buying_price",
					"Item-custom_base_buying_rate",
					"Warehouse-custom_show_in_configurator",
					"Item-custom_variant_matrix",
					"Item-custom_variant_exclusions",
				],
			]
		],
	},
]

# Pass the Base Buying Rate from the template on to its variants (ERPNext Item Variant Settings)
after_migrate = "erpnext_variante_plus.buying_price.add_variant_field"
before_uninstall = "erpnext_variante_plus.buying_price.remove_variant_field"

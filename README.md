# Variante Plus

**English** | [Deutsch](README.de.md)

**Create variants only when they are needed – right in the quotation.**

Variante Plus is an extension for ERPNext. Purchasing creates only the common variants of an item. When a customer asks for a different one, sales puts it together in the quotation or sales order in a few clicks, sees the price immediately and adds it. If the variant does not exist yet, it is created on the spot – with everything needed for selling it.

> The screenshots show the German user interface. All texts of the app are translatable; in an English ERPNext they appear in English.

---

## The problem in standard ERPNext

ERPNext supports variants: a **template** (e.g. "iPhone 14") with **attributes** (storage, colour, SIM) from which the individual items are created.

Variants are created either one by one or via **Create → Multiple Variants**. There you pick the values per attribute, and ERPNext creates **every combination**. Individual combinations cannot be excluded:

| Attribute | Values |
|---|---|
| Storage | 128 GB, 256 GB, 512 GB |
| Colour | Black, Silver, Purple |
| SIM | Single eSIM, Dual eSIM |

All values result in 3 × 3 × 2 = **18 items**. If you rarely sell Dual eSIM, you leave the value out and get 9 items – and when a customer needs Dual eSIM later, the variant is missing.

Then the detour begins: sales tells purchasing that customer X needs variant Y. Purchasing creates it, maintains the price, reports back. Only then can the quotation be written. The alternative – creating all combinations just in case – fills the item list with items that are never sold.

## How Variante Plus solves it

**Purchasing:** creates the template and only those variants that are likely to sell. Rather too few than too many.

**Sales:** In the item table of quotations and sales orders, variant items are marked with a bar next to the row number. Clicking the bar opens the configurator – in an empty row to search for a template, in a variant row to reconfigure it:

![Item table in a quotation: rows 1 and 3 are variants](docs/images/angebot-zeilen.png)

1. Search for the template, e.g. "iPhone 14". (ERPNext itself does not let you select templates in transactions, only finished variants.)
2. Choose the desired value per attribute. The smallest model is preselected.
3. The price appears immediately, **net and gross**, with the surcharge per value. The tax rate comes from the template and cannot be changed in the configurator. Below it, the **available quantity per warehouse** – stock minus what is reserved for other orders. It changes as you switch values, so sales can see during the conversation which version can be delivered right away.
4. **Add** – the variant goes into the row. If it does not exist yet, it is created.

![Configurator: base price, surcharge per value, total net and gross, available quantity in the main warehouse](docs/images/konfigurator.png)

If a chosen value does not fit the rest of the selection (see *Variant matrix*), the configurator switches the other attributes to the next fitting value and says what it changed – e.g. "Colour was changed to Purple." Values that would trigger such a change are already marked in the selection, e.g. "Dual eSIM (changes Colour)". They stay selectable anyway: the customer's wish always comes first.

From then on ERPNext calculates as usual: price list, discounts, pricing rules, taxes.

As a side effect, sales also finds existing variants faster: instead of searching a long item list for "iPhone 14 256 GB Purple", they pick the template and the values.

The configurator is deliberately available only in **quotations** and **sales orders** – where customers still change their minds ("make it 256 GB after all"). Delivery notes and invoices remain unchanged.

## What changes compared to ERPNext

These points concern item maintenance and should be known before rollout.

**Attributes belong to one template.** Instead of one shared attribute "Colour" for all items, each template gets its own attributes: "iPhone 14-Colour", "iPhone 14-Storage". Reason: ERPNext always shows *all* values of an attribute. A shared "Colour" grows to dozens of values over the years, most of which do not fit the item. Separate attributes show only what exists for this item – and allow their own surcharges.

**Surcharges are stored on the attribute value.** In the item attribute, each value has two columns next to the abbreviation: **Add Price** for selling and **Add Buying Price** for buying.

| iPhone 14-Storage | Abbreviation | Add Price | Add Buying Price |
|---|---|---|---|
| 128 GB | 128 | 0.00 | 0.00 |
| 256 GB | 256 | 120.00 | 95.00 |
| 512 GB | 512 | 350.00 | 280.00 |

![Item attribute with the columns Add Price and Add Buying Price](docs/images/attributwerte.png)

- **Selling price** of a new variant = standard selling rate of the template + Add Price of the chosen values. It is created in the default selling price list.
- **Buying price** of a variant = **Base Buying Rate** + Add Buying Price of the values. Purchasing enters the base buying rate on the template (tab *Purchasing*); ERPNext passes it on to all variants when saving, including existing ones. The buying price is created in the default buying price list as soon as the variant is created or saved in a quotation or sales order – only if there is no price yet. Variante Plus never overwrites an existing price. This way a purchase order to the supplier has the right price straight away.
- If a surcharge changes later, it applies to new variants. Prices of existing variants are maintained in the price list.
- The configurator deliberately does not show a margin. It can be evaluated with the ERPNext report *Gross Profit*, which uses the actual valuation cost.

**Variant matrix: combinations that do not exist.** Not every value fits every other one – a model may only be available in one colour with larger storage. ERPNext itself cannot record this. Variante Plus adds a matrix of all values to the template (tab *Variants*, below the variant attributes), prefilled with ticks. Where a combination is not possible, you remove the tick. Grey fields join values of the same attribute and are not a combination. New values can be combined with all others at first.

![Variant matrix on the template: Dual eSIM only in Purple](docs/images/variantenmatrix.png)

The matrix applies wherever variants are created:
- **Create → Multiple Variants** creates only possible combinations; the button counts only those. This way the common variants can be created in one step without producing unfitting ones.
- **Configurator** and **single variant:** an impossible combination is not saved.
- **Existing variants** that would no longer be possible after removing a tick are left untouched. Below the matrix it says how many there are, with a link to the list – whether they are disabled is up to purchasing (there may still be stock).
- **Data import** is not checked: there, fully defined items arrive from another system.

For variants, **Duplicate** is hidden – a copy would have the same values; new variants are created via the configurator.

**Which warehouses the configurator shows.** All warehouses of the company, except warehouse groups, disabled warehouses, transit and rejected warehouses. Warehouses whose stock is not for sale (e.g. returns) are excluded once on the warehouse: untick **Show in Configurator**. For items without stock keeping, the row is omitted.

**The order of values matters.** The configurator shows the values in the maintained order and preselects the first one. Convention: smallest value at the top, largest at the bottom.

**"n/a" for "does not apply".** If an attribute has a value "n/a", it stands for variants where the attribute plays no role. It does not appear in the item name or the description.

**Name and number of new variants.**
- Item name = template name + abbreviations, e.g. "iPhone 14-256-PU".
- Item code: if the system assigns item codes via a naming series, the variant gets the next free number from its template's series. Otherwise the ERPNext standard applies (template code + abbreviations).
- Description = description of the template + the chosen values. If the template's description changes, it is passed on to all variants.

**Where are the values?** In the template, the table "Variant Attributes" shows only the attribute names; the column "Attribute Value" stays empty there (this is ERPNext standard). Values and surcharges are maintained in the respective item attribute – clicking the attribute name takes you there.

## Limitations

- **One selling price list.** Surcharges apply uniformly. A new variant gets its price in the default selling price list. If a company works with several selling price lists, the surcharges are missing in the others. The same applies to buying with the default buying price list.
- **Only variants based on attributes.** Templates with "Variant Based On: Manufacturer" are not supported.

## Requirements and installation

- ERPNext version 16

```bash
cd ~/frappe-bench
bench get-app <URL of this repository>
bench --site <site> install-app erpnext_variante_plus
```

Installation adds: **Add Price** and **Add Buying Price** on the item attribute value, **Base Buying Rate** and **Variant Matrix** on the item, **Show in Configurator** on the warehouse (set for all warehouses). ERPNext's function for *Multiple Variants* is replaced by a version that respects the variant matrix; without matrix entries it works like the original. The base buying rate is added to the list of inherited fields in the *Item Variant Settings* (removed again on uninstall). No other ERPNext settings are changed.

## License

GNU General Public License, version 3 (GPLv3) – like ERPNext. Full text in [license.txt](license.txt).

Copyright (C) 2025–2026 RaMP/IT

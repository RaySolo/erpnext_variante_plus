# Variante Plus

[English](README.md) | **Deutsch**

**Varianten nur anlegen, wenn sie gebraucht werden – und zwar direkt im Angebot.**

Variante Plus ist eine Erweiterung für ERPNext. Der Einkauf legt von einem Artikel nur die gängigen Varianten an. Fragt ein Kunde nach einer anderen, stellt der Vertrieb sie im Angebot oder Auftrag in wenigen Klicks zusammen, sieht sofort den Preis und übernimmt sie. Gibt es die Variante noch nicht, wird sie dabei angelegt – mit allem, was für den Verkauf nötig ist.

---

## Das Problem im normalen ERPNext

ERPNext kennt Varianten: eine **Vorlage** (z. B. „iPhone 14“) mit **Attributen** (Speicher, Farbe, SIM), aus denen die einzelnen Artikel entstehen.

Angelegt werden Varianten entweder einzeln oder über **Erstellen → Mehrere Varianten**. Dort wählt man je Attribut die Werte, und ERPNext legt **jede Kombination** an. Einzelne Kombinationen lassen sich nicht ausschließen:

| Attribut | Werte |
|---|---|
| Speicher | 128 GB, 256 GB, 512 GB |
| Farbe | Schwarz, Silber, Violett |
| SIM | Single-eSIM, Dual-eSIM |

Alle Werte ergeben 3 × 3 × 2 = **18 Artikel**. Wer Dual-eSIM selten verkauft, lässt den Wert weg und bekommt 9 Artikel – braucht ein Kunde später doch Dual-eSIM, fehlt die Variante.

Dann beginnt der Umweg: Der Vertrieb meldet dem Einkauf, dass für Kunde X die Variante Y gebraucht wird. Der Einkauf legt sie an, pflegt den Preis, gibt Bescheid. Erst dann kann das Angebot geschrieben werden. Die Alternative – vorsorglich alle Kombinationen anlegen – füllt die Artikelliste mit Artikeln, die nie verkauft werden.

## Wie Variante Plus es löst

**Einkauf:** legt die Vorlage an und davon nur die Varianten, die sich voraussichtlich verkaufen. Lieber zu wenige als zu viele.

**Vertrieb:** In der Artikeltabelle von Angebot und Auftrag sind Variantenartikel mit einem Balken neben der Zeilennummer markiert. Ein Klick auf den Balken öffnet den Konfigurator – bei einer leeren Zeile zur Suche nach der Vorlage, bei einer Variante zum Umkonfigurieren:

![Artikeltabelle im Angebot: Zeilen 1 und 3 sind Varianten](docs/images/angebot-zeilen.png)


1. Vorlage suchen, z. B. „iPhone 14“. (In ERPNext selbst lassen sich Vorlagen in Belegen nicht auswählen, nur fertige Varianten.)
2. Je Attribut den gewünschten Wert wählen. Vorgewählt ist das kleinste Modell.
3. Der Preis steht sofort da, **netto und brutto**, mit den Aufpreisen je Wert. Der Steuersatz kommt aus der Vorlage und ist im Konfigurator nicht änderbar. Darunter die **verfügbare Menge je Lager** – Lagerbestand abzüglich dessen, was für andere Aufträge reserviert ist. Beim Umschalten eines Werts ändert sie sich mit; so sieht der Vertrieb im Gespräch, welche Ausführung sofort lieferbar ist.
4. **Hinzufügen** – die Variante kommt in die Zeile. Gibt es sie noch nicht, wird sie angelegt.

![Konfigurator: Basispreis, Aufpreise je Wert, Summe netto und brutto, verfügbare Menge im Hauptlager](docs/images/konfigurator.png)

Passt ein gewählter Wert nicht zur übrigen Auswahl (siehe *Variantenmatrix*), stellt der Konfigurator die anderen Attribute auf den nächsten passenden Wert um und sagt, was er geändert hat – etwa „Farbe wurde auf Violett geändert.“ Werte, die eine solche Umstellung auslösen würden, sind schon in der Auswahl gekennzeichnet, z. B. „Dual-eSIM (ändert Farbe)“. Wählbar bleiben sie trotzdem: Der Kundenwunsch geht immer vor.

Ab dann rechnet ERPNext wie gewohnt: Preisliste, Rabatte, Preisregeln, Steuern.

Nebenbei findet der Vertrieb so auch vorhandene Varianten schneller: Statt in einer langen Artikelliste nach „iPhone 14 256 GB Violett“ zu suchen, wählt er Vorlage und Werte.

Der Konfigurator steht bewusst nur in **Angebot** und **Auftrag** zur Verfügung – dort, wo Kunden noch umentscheiden („doch lieber 256 GB“). Lieferschein und Rechnung bleiben unverändert.

## Was sich gegenüber ERPNext ändert

Diese Punkte betreffen die Pflege der Artikel und sollten vor der Einführung bekannt sein.

**Attribute gehören zu einer Vorlage.** Statt eines gemeinsamen Attributs „Farbe“ für alle Artikel bekommt jede Vorlage eigene Attribute: „iPhone 14-Farbe“, „iPhone 14-Speicher“. Grund: ERPNext zeigt bei einem Attribut immer *alle* Werte. Ein gemeinsames „Farbe“ wächst über die Jahre auf Dutzende Werte, von denen die meisten zum Artikel nicht passen. Eigene Attribute zeigen nur, was es für diesen Artikel gibt – und erlauben eigene Aufpreise.

**Aufpreise stehen am Attributwert.** Im Artikelattribut hat jeder Wert neben Kürzel zwei Spalten: **VK-Preis-Diff** für den Verkauf und **EK-Preis-Diff** für den Einkauf.

| iPhone 14-Speicher | Kürzel | VK-Preis-Diff | EK-Preis-Diff |
|---|---|---|---|
| 128 GB | 128 | 0,00 € | 0,00 € |
| 256 GB | 256 | 120,00 € | 95,00 € |
| 512 GB | 512 | 350,00 € | 280,00 € |

![Artikelattribut mit Spalten VK- und EK-Preis-Diff](docs/images/attributwerte.png)

- **Verkaufspreis** einer neuen Variante = Standard-Verkaufspreis der Vorlage + VK-Preis-Diff der gewählten Werte. Er wird in der Standard-Verkaufspreisliste angelegt.
- **Einkaufspreis** einer Variante = **Grund-EK** + EK-Preis-Diff der Werte. Den Grund-EK trägt der Einkauf an der Vorlage ein (Reiter *Einkauf*); ERPNext vererbt ihn beim Speichern an alle Varianten, auch an bereits vorhandene. Der Einkaufspreis wird in der Standard-Einkaufspreisliste angelegt, sobald die Variante entsteht oder in einem Angebot oder Auftrag gespeichert wird – nur wenn dort noch keiner steht. Einen vorhandenen Preis überschreibt Variante Plus nie. So hat eine Bestellung beim Lieferanten gleich den richtigen Preis.
- Ändert sich später ein Aufpreis, gilt er für neue Varianten. Preise vorhandener Varianten pflegt man in der Preisliste.
- Eine Marge zeigt der Konfigurator bewusst nicht an. Auswerten lässt sie sich mit dem ERPNext-Bericht *Rohgewinn*, der mit den tatsächlichen Einstandskosten rechnet.

**Variantenmatrix: Kombinationen, die es nicht gibt.** Nicht jeder Wert passt zu jedem anderen – ein Modell gibt es vielleicht nur in einer Farbe mit größerem Speicher. In ERPNext selbst lässt sich das nicht hinterlegen. Variante Plus ergänzt an der Vorlage (Reiter *Varianten*, unter den Variantenattributen) eine Matrix aller Werte, vorausgefüllt mit Häkchen. Wo eine Kombination nicht möglich ist, entfernt man das Häkchen. Graue Felder verbinden Werte desselben Attributs und sind keine Kombination. Neue Werte sind zunächst mit allen kombinierbar.

![Variantenmatrix an der Vorlage: Dual-eSIM nur in Violett](docs/images/variantenmatrix.png)

Die Matrix wirkt überall, wo Varianten entstehen:
- **Erstellen → Mehrere Varianten** legt nur noch mögliche Kombinationen an; der Knopf zählt nur diese. So lassen sich die gängigen Varianten in einem Schritt anlegen, ohne unpassende mitzuerzeugen.
- **Konfigurator** und **Einzelne Variante:** Eine unmögliche Kombination wird nicht gespeichert.
- **Vorhandene Varianten**, die durch ein entferntes Häkchen nicht mehr möglich wären, bleiben unangetastet. Unter der Matrix steht, wie viele es sind, mit Link auf die Liste – ob sie deaktiviert werden, entscheidet der Einkauf (vielleicht ist noch Bestand da).
- Der **Datenimport** wird nicht geprüft: Dort kommen fertig definierte Artikel aus einem anderen System an.

Bei Varianten ist **Duplizieren** ausgeblendet – eine Kopie hätte dieselben Werte; neue Varianten entstehen über den Konfigurator.

**Welche Lager der Konfigurator zeigt.** Alle Lager der Firma, außer Lagergruppen, deaktivierten Lagern, Transit- und Ausschusslagern. Lager, deren Bestand nicht verkauft wird (z. B. Rücksendungen), nimmt man einmal am Lager heraus: Häkchen **Im Konfigurator anzeigen** entfernen. Für Artikel ohne Lagerführung entfällt die Zeile.

**Reihenfolge der Werte zählt.** Der Konfigurator zeigt die Werte in der gepflegten Reihenfolge und wählt jeweils den ersten vor. Vereinbarung: kleinster Wert oben, größter unten.

**„n/a“ für „trifft nicht zu“.** Hat ein Attribut einen Wert „n/a“, steht er für Varianten, bei denen das Attribut keine Rolle spielt. Er erscheint nicht im Artikelnamen und nicht in der Beschreibung.

**Name und Nummer neuer Varianten.**
- Artikelname = Name der Vorlage + Kürzel, z. B. „iPhone 14-256-VI“.
- Artikelnummer: Vergibt das System Artikelnummern über einen Nummernkreis, bekommt die Variante die nächste freie Nummer aus dem Kreis ihrer Vorlage. Sonst gilt der ERPNext-Standard (Nummer der Vorlage + Kürzel).
- Beschreibung = Beschreibung der Vorlage + die gewählten Werte. Ändert sich die Beschreibung der Vorlage, wird sie an alle Varianten weitergegeben.

**Wo stehen die Werte?** In der Vorlage zeigt die Tabelle „Variantenattribute“ nur die Namen der Attribute; die Spalte „Attributwert“ bleibt dort leer (das ist ERPNext-Standard). Werte und Aufpreise pflegt man im jeweiligen Artikelattribut – ein Klick auf den Attributnamen führt dorthin.

## Grenzen

- **Eine Verkaufspreisliste.** Aufpreise gelten einheitlich. Eine neue Variante bekommt ihren Preis in der Standard-Verkaufspreisliste. Arbeitet eine Firma mit mehreren Verkaufspreislisten, fehlen in den übrigen die Aufpreise. Für den Einkauf gilt dasselbe mit der Standard-Einkaufspreisliste.
- **Nur Varianten nach Attributen.** Vorlagen mit „Variante basierend auf: Hersteller“ werden nicht unterstützt.

## Voraussetzungen und Installation

- ERPNext Version 16

```bash
cd ~/frappe-bench
bench get-app <URL dieses Repositorys>
bench --site <site> install-app erpnext_variante_plus
```

Bei der Installation werden angelegt: **VK-Preis-Diff** und **EK-Preis-Diff** am Artikelattributwert, **Grund-EK** und **Variantenmatrix** am Artikel, **Im Konfigurator anzeigen** am Lager (bei allen Lagern gesetzt). ERPNexts Funktion für *Mehrere Varianten* wird durch eine Fassung ersetzt, die die Variantenmatrix beachtet; ohne Einträge in der Matrix arbeitet sie wie das Original. Der Grund-EK wird in den *Einstellungen für Artikelvarianten* in die Liste der vererbten Felder eingetragen (beim Deinstallieren wieder entfernt). Sonst werden keine Einstellungen von ERPNext verändert.

## Lizenz

GNU General Public License, Version 3 (GPLv3) – wie ERPNext. Volltext in [license.txt](license.txt).

Copyright (C) 2025–2026 RaMP/IT

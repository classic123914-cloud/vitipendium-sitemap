# Vitipendium-Sitemap

Öffentliche XML-Sitemap: https://classic123914-cloud.github.io/vitipendium-sitemap/sitemap.xml

Der tägliche GitHub-Workflow (09:17 Uhr Europe/Berlin) spiegelt die öffentlich bereitgestellte und redaktionell gepflegte Wiki-Sitemap: https://www.vitipendium.de/Vitipendium:Sitemap?action=raw. Er prüft die XML-Struktur, URL-Anzahl, Pflichtseiten, Kanonikalität und den Vergleich zur letzten Veröffentlichung, bevor er die identischen XML-Bytes veröffentlicht. Google-Verifizierungsdateien bleiben erhalten. Nur manuell kann nach autorisierter Freigabe der API-Modus gewählt werden; dieser ermittelt die Hauptartikel und Portale direkt, ohne Weiterleitungen, noindex-Seiten und fehlerhafte externe Linktitel.

## Betrieb und Fehlerfälle

- HTTP 403 wird mit Zeit, URL, Status und ausgewählten Antwortheadern protokolliert. Der Job bricht ohne erneuten 403-Versuch ab: Zugriffsregel auf Serverseite prüfen; kein Tarn-User-Agent und kein Umgehen einer Sperre.
- Bei vorübergehenden Fehlern (Netz-/Timeout, 408, 429, ausgewählte 5xx, API maxlag/ratelimited/readonly) erfolgen maximal zwei Wiederholungen unter Beachtung von Retry-After (bei längerer Wartezeit Abbruch).
- Automatische Tests, XML-Validierung, Duplikat- und Kanonikalitätsprüfung, Pflichtartikel, Portal-Prüfung und Abgleich mit der veröffentlichten XML verhindern unvollständige Veröffentlichungen. Bei einem Rückgang über 10 % ist eine manuelle Prüfung nötig. Kein Deployment, wenn Prüfungen fehlschlagen. Die fünf am 24.12.2026 kanonisch geprüften Fachseiten (Weinlagen, Herkunfts-Schaubilder, Vorträge und Schaubilder, PPWR-Fachartikel und PPWR-Kurzfassung) sind Pflicht-URLs: bei Fehlen schlägt die Validierung fehl. Keine künstliche Ergänzung im Generator; bei einer beabsichtigten Umbenennung Pflichtliste anhand des tatsächlich kanonischen Ziels aktualisieren.
- status.json wird erst mit einem erfolgreichen Pages-Deployment öffentlich aktualisiert. sourceMode=mirror, sourceUrl, mirroredAt und sourceSha256 kennzeichnen die Herkunft und Integrität des öffentlichen Wiki-Sitemap-Spiegels. Der Zeitstempel bezeichnet die Spiegelung, nicht das Änderungsdatum aller Artikel. Der vorherige öffentliche Stand bleibt im Fehlerfall unverändert.
- Keine automatische Sperre oder Löschung von Wiki-Artikeln: ausgeschlossene fehlerhafte Linktitel werden im Log vermerkt.

## Lokale, netzunabhängige Tests

    node --test build-sitemap.test.mjs
    python3 -m unittest test_validate_sitemap

## Aktueller Befund (24.12.2026)

Google Search Console nennt die Wiki-Sitemap `https://www.vitipendium.de/Vitipendium:Sitemap?action=raw` als Quelle. Sie liefert gültiges XML über HTTP 200. Die Wiki-API verlangt dagegen öffentlich eine Anmeldung (403); die übliche `/sitemap.xml` antwortet mit 404 und robots.txt enthält keinen Sitemap-Verweis. GitHub Pages spiegelt nun die aktuelle veröffentlichte Wiki-Sitemap. Das ist keine automatische Erfassung sämtlicher neuer Wiki-Seiten; neue Artikel müssen in der Wiki-Sitemap aufgenommen werden. Kein Umgehen der API-Sperre. Bis zur serverseitigen Lösung die tatsächlich veröffentlichte Sitemap und Indexierung separat prüfen.

## Zielarchitektur (Serverbetreiber erforderlich)

Die MediaWiki-Sitemap serverseitig mit dem zur installierten Version passenden Wartungsskript `generateSitemap` erzeugen, die Namensräume 0 und 100 sowie den kanonischen WWW-Host verwenden; Weiterleitungen, noindex und fehlerhafte Titel prüfen. Die Ausgabe vor atomarer Veröffentlichung validieren und täglich per Cron aktualisieren. Erst nach Prüfung des neuen öffentlichen Sitemap-Index diesen in robots.txt und Search Console eintragen. Bis dahin bleibt diese GitHub-Sitemap aktiv. Die Analyse von WAF/Webserver-Logs für den ursprünglichen HTTP 403 und die Google-Crawler-Fehler erfordert Serverbetreiberzugriff; Bot-Schutz nicht global abschalten.

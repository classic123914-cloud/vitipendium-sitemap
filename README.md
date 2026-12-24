# Vitipendium-Sitemap

Öffentliche XML-Sitemap: https://classic123914-cloud.github.io/vitipendium-sitemap/sitemap.xml

Der tägliche GitHub-Workflow (09:17 Uhr Europe/Berlin) liest die öffentlichen MediaWiki-Namensräume Hauptartikel und Portal, überspringt Weiterleitungen, explizite noindex-Seiten und fehlerhafte externe Linktitel. Er verwendet ausschließlich kanonische HTTPS-www-Adressen. Die letzten gültigen Google-Verifizierungsdateien bleiben erhalten.

## Betrieb und Fehlerfälle

- HTTP 403 wird mit Zeit, URL, Status und ausgewählten Antwortheadern protokolliert. Der Job bricht ohne erneuten 403-Versuch ab: Zugriffsregel auf Serverseite prüfen; kein Tarn-User-Agent und kein Umgehen einer Sperre.
- Bei vorübergehenden Fehlern (Netz-/Timeout, 408, 429, ausgewählte 5xx, API maxlag/ratelimited/readonly) erfolgen maximal zwei Wiederholungen unter Beachtung von Retry-After (bei längerer Wartezeit Abbruch).
- Automatische Tests, XML-Validierung, Duplikat- und Kanonikalitätsprüfung, Pflichtartikel, Portal-Prüfung und Abgleich mit der veröffentlichten XML verhindern unvollständige Veröffentlichungen. Bei einem Rückgang über 10 % ist eine manuelle Prüfung nötig. Kein Deployment, wenn Prüfungen fehlschlagen. Neue Weinlagen-Seite wird bei Fehlen im Laufprotokoll markiert; sie wird nicht künstlich ergänzt.
- status.json wird erst mit einem erfolgreichen Pages-Deployment öffentlich aktualisiert. Der Zeitstempel bezeichnet die Erzeugung, nicht das Änderungsdatum aller Artikel. Der vorherige öffentliche Stand bleibt im Fehlerfall unverändert.
- Keine automatische Sperre oder Löschung von Wiki-Artikeln: ausgeschlossene fehlerhafte Linktitel werden im Log vermerkt.

## Lokale, netzunabhängige Tests

    node --test build-sitemap.test.mjs
    python3 -m unittest test_validate_sitemap

## Zielarchitektur (Serverbetreiber erforderlich)

Die MediaWiki-Sitemap serverseitig mit dem zur installierten Version passenden Wartungsskript `generateSitemap` erzeugen, die Namensräume 0 und 100 sowie den kanonischen WWW-Host verwenden; Weiterleitungen, noindex und fehlerhafte Titel prüfen. Die Ausgabe vor atomarer Veröffentlichung validieren und täglich per Cron aktualisieren. Erst nach Prüfung des neuen öffentlichen Sitemap-Index diesen in robots.txt und Search Console eintragen. Bis dahin bleibt diese GitHub-Sitemap aktiv. Die Analyse von WAF/Webserver-Logs für den ursprünglichen HTTP 403 und die Google-Crawler-Fehler erfordert Serverbetreiberzugriff; Bot-Schutz nicht global abschalten.

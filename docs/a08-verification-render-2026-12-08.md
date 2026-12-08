# A08 — Vérification Render du 8 décembre 2026

**Statut : A08 OUVERTE.** Ce constat met à jour la checklist du 23 juillet 2026 sur la région et la purge de conservation. Il ne clôture pas A08.

## Méthode

Lecture de l’état réel du compte Render (espace « My Workspace ») par l’API Render, le 8 décembre 2026 vers 23 h 15 (heure de Paris). Aucune valeur de variable n’a été lue ni recopiée. Seuls les noms de variables, les régions, les plans et les identifiants de ressources sont conservés.

## Constats

| Contrôle | Attendu par le Blueprint | Constat réel | Résultat |
| --- | --- | --- | --- |
| Région du service web `secret-clubhouse` | Frankfurt | Oregon (US West) | Écart, accepté par décision du responsable (voir ci-dessous) |
| Région PostgreSQL `secret-clubhouse-db` (PostgreSQL 18, plan basic-256mb) | Frankfurt | Oregon (US West) | Écart, accepté par décision du responsable |
| Cron `secret-clubhouse-retention` | Cron quotidien à 03:17 UTC | Aucune ressource Cron pour Secret Clubhouse | Remplacé par une purge quotidienne intégrée au service web |
| Liste d’accès IP de PostgreSQL | Accès privé | `0.0.0.0/0` (accès externe protégé par mot de passe et TLS) | À restreindre |
| Version servie | SHA vert en CI | `be89b5e` avant ce changement | Conforme au moment du constat |
| Variables requises (noms seulement) | Voir `render.yaml` | `DATABASE_URL`, `JWT_SECRET`, `CONTENT_ENCRYPTION_KEY`, clés APNs, FCM, VAPID, TURN, `PLATFORM_ADMIN_EMAILS`, `NODE_ENV` présentes | Présentes |

## Décision du responsable sur la région

Le 8 décembre 2026, le responsable du traitement a choisi de **conserver l’hébergement en Oregon et de le déclarer**, plutôt que de migrer vers Francfort. Une migration impose de changer l’adresse du serveur intégrée aux applications publiées sur l’App Store et Google Play, et de recopier manuellement les secrets de chiffrement. Le transfert vers les États-Unis repose sur le DPA de Render (cadre UE–États-Unis lorsqu’il s’applique, sinon clauses contractuelles types). La politique de confidentialité (parents et enfants) indique désormais clairement l’hébergement aux États-Unis. Le texte de la version 11 déclarait déjà ce transfert comme possible. Le numéro de version n’a pas été changé, pour ne pas bloquer l’inscription depuis les applications mobiles déjà publiées.

## Purge de conservation

Comme aucun Cron n’existait, la purge `purgeExpiredData` tourne désormais dans le service web (`server/retention/scheduler.js`) : 10 minutes après chaque démarrage, puis toutes les 24 heures. Elle reste transactionnelle et protégée par le même verrou PostgreSQL. Elle est désactivable avec `RETENTION_IN_PROCESS=false` si un Cron dédié est créé plus tard. Une preuve d’exécution réelle (ligne `retention.completed` dans les journaux Render ou entrée `retention_runs`) doit être archivée après le déploiement.

## Restent à prouver pour clore A08

- restriction de la liste d’accès IP de PostgreSQL et transport privé ;
- fenêtre de session de 30 jours et révocation ;
- clés de chiffrement actives et retenues ;
- restauration réelle d’une sauvegarde ;
- réception effective des alertes et durée de conservation des journaux ;
- première exécution réussie de la purge intégrée en production.

Ne pas clôturer A08 sur la seule base de ce constat.

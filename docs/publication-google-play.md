# Publication sur Google Play

Mise à jour : 3 décembre 2026.

L’application Android `fr.secretclubhouse.app` est publiée par le workflow GitHub Actions
« Publier sur Google Play » (`.github/workflows/google-play.yml`), lancé à la main depuis `main`.
Il construit l’AAB signé avec la clé d’envoi (upload key), puis l’envoie sur la piste choisie
(« Test interne » par défaut, à l’état brouillon tant que l’application n’a jamais été publiée).

## Clé d’envoi

La clé d’envoi est un fichier PKCS12 (`alias upload`, RSA 4096) conservé **hors du dépôt** par
l’éditeur, avec ses mots de passe. Elle doit être sauvegardée dans au moins deux endroits sûrs
(gestionnaire de mots de passe, stockage chiffré). Avec la signature d’application Google Play,
une clé d’envoi perdue peut être réinitialisée auprès de Google, mais jamais retrouvée.

`android/app/build.gradle` ne lit la signature que depuis les variables `ANDROID_KEYSTORE_FILE`,
`ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` et `ANDROID_KEY_PASSWORD`. Sans elles,
`bundleRelease` produit un paquet non signé.

## Secrets GitHub (environnement `google-play`)

| Secret | Contenu |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | Fichier de la clé d’envoi encodé en base64 |
| `ANDROID_KEYSTORE_PASSWORD` | Mot de passe du magasin de clés |
| `ANDROID_KEY_ALIAS` | `upload` |
| `ANDROID_KEY_PASSWORD` | Mot de passe de la clé |
| `GOOGLE_SERVICES_JSON_BASE64` | `android/app/google-services.json` (Firebase/FCM) encodé en base64 |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Clé JSON du compte de service Google Cloud autorisé dans la Play Console |

## Préalables côté Google

1. Compte développeur Google Play Console vérifié.
2. Application créée avec l’identifiant `fr.secretclubhouse.app`, signature d’application Google
   Play activée ; la clé d’envoi est enregistrée par le premier envoi.
3. Premier AAB envoyé manuellement sur la piste de test interne (Google l’exige avant toute
   publication par API).
4. Fiche, classification du contenu, public cible (programme « Familles », 6–13 ans) et section
   « Sécurité des données » cohérents avec la politique de confidentialité et l’AIPD.
5. Compte de service Google Cloud invité dans la Play Console avec le droit de publier sur les
   pistes de test, puis sa clé JSON ajoutée en secret.

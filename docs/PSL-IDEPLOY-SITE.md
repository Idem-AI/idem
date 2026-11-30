# Inscrire `ideploy.site` sur la Public Suffix List

Plan du 29/11/2026, fichier 16 § 6. Les sites gratuits (Graine) vivent sous `<nom>.ideploy.site`. Inscrit dans la
section **PRIVATE** de la Public Suffix List (comme `github.io`), chaque sous-domaine est traité par les navigateurs
comme un site indépendant :

- ses cookies ne peuvent pas être posés sur `ideploy.site` ni lus par un autre sous-domaine ;
- sa réputation (listes d'hameçonnage de Google Safe Browsing, Microsoft SmartScreen) ne contamine pas les autres.

L'inscription est une demande publique (pull request) sur `github.com/publicsuffix/list` : elle part de votre compte,
pas d'un agent.

## Conditions à remplir avant d'envoyer

1. **Le domaine est réservé pour au moins 2 ans encore** au moment de la demande (exigence de la PSL). Vérifier la date
   d'échéance chez le registrar et prolonger si besoin.
2. **Un enregistrement DNS TXT** prouve que vous contrôlez le domaine :

   ```
   _psl.ideploy.site.  TXT  "https://github.com/publicsuffix/list/pull/<numéro de la PR>"
   ```

   Il se crée après l'ouverture de la PR (le numéro n'est connu qu'à ce moment), et doit rester en place.
3. **Aucun cookie posé sur le domaine parent** : iDeploy et IDEM ne posent rien sur `.ideploy.site` (les cookies de
   session sont sur `.idem.africa`). À revérifier avant l'envoi.

## La ligne à ajouter

Dans `public_suffix_list.dat`, section `===BEGIN PRIVATE DOMAINS===`, à sa place **alphabétique selon le nom de
l'organisation** :

```
// IDEM S.A.S : https://idem.africa
// Submitted by IDEM <contact@idem.africa>
ideploy.site
```

## Le texte de la demande (anglais, à adapter)

> **Organization:** IDEM S.A.S (Douala, Cameroon) — https://idem.africa
>
> **Reason for PSL inclusion:** `ideploy.site` hosts free static websites built by our users, each under its own
> subdomain (`<name>.ideploy.site`). Each subdomain is controlled by a different, unrelated user. We want browsers to
> isolate cookies between these sites and to keep a reputation decision about one site from affecting the others.
>
> **Number of users:** <à renseigner au moment de l'envoi, chiffre réel>
>
> **DNS verification:** `_psl.ideploy.site` TXT record pointing to this pull request.
>
> **Registration term:** the domain is registered until <date>, more than 2 years from today.

## Après l'acceptation

La liste est reprise par les navigateurs à leur rythme de publication (plusieurs semaines à quelques mois). Rien à
changer dans le code : les sous-domaines sont déjà indépendants côté iDeploy.

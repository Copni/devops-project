# Postmortem — hausse des HTTP 500 sur le raccourcisseur

## Contexte

Exercice R7 sur le cluster Kind local `shortener`, namespace `dev`, avec
du trafic synthétique passant par l'Ingress. Le changement testé affecte
les requêtes applicatives comme la création et la redirection de liens.

## Impact et détection

L'Ingress a réellement renvoyé des HTTP 500 pendant la panne. La vérification
répétée du lien témoin en a échantillonné 21 avant le rollback. Le taux de
`5xx` sur cinq minutes est passé de 0 % à 29,8 % au moment où l'alerte
`ShortenerErrorBudgetFastBurn` a été observée en `firing`, 3 min 43 s
après l'injection. L'indicateur « 30 jours » du dashboard est calculé avec
l'historique disponible sur ce cluster neuf.

La [chronologie de l'incident](incident-timeline.md) rassemble les heures
UTC, les observations et les captures de l'exercice.

## Mitigation et rétablissement

Le rollback a ciblé la révision saine relevée avant l'exercice. Après le
rollout, les deux réplicas étaient prêts, le réglage de panne avait disparu
et l'Ingress permettait de suivre le lien témoin et de créer puis suivre un
nouveau lien. Loki a relié l'un des HTTP 500 au journal applicatif via le
même identifiant de requête. Le [runbook](runbook.md#high-error-rate) inclut
ces contrôles pour les prochains rollbacks.

Le parcours applicatif a été revérifié avant la résolution de l'alerte.
La fenêtre glissante de cinq minutes contenait encore des erreurs
antérieures, ce qui explique que le graphe soit resté rouge après le retour
des réponses saines. L'injection a eu lieu à 14:53:11 UTC, le parcours a
été revérifié à 14:57:53 UTC et l'incident a été clôturé à 15:03:26 UTC,
une fois le ratio de cinq minutes revenu à 0 % avec FastBurn inactive.

## Cause racine — les cinq pourquoi

1. **Pourquoi certaines opérations échouaient-elles ?** Le middleware
   renvoyait un HTTP 500 avant d'exécuter la route applicative.
2. **Pourquoi le middleware renvoyait-il ces erreurs ?** La configuration
   de la révision d'exercice activait `FAULT_ERROR_RATIO=0.5`.
3. **Pourquoi les deux réplicas pouvaient-ils recevoir ce changement ?**
   La variable d'environnement faisait partie du modèle de pod du
   Deployment et a été propagée par le rolling update.
4. **Pourquoi le rollout pouvait-il sembler sain ?** Les probes couvrent
   le processus et l'accès à PostgreSQL. Les routes de probe sont exclues
   de l'injection.
5. **Pourquoi l'impact a-t-il été détecté côté utilisateurs ?** Le chemin
   de déploiement ne vérifie pas une série de créations et redirections
   via l'Ingress après chaque changement de configuration. L'alerte
   FastBurn observe les erreurs sur le trafic applicatif.

La cause immédiate est le paramètre de simulation. Le risque systémique
illustré par l'exercice est qu'un changement de configuration peut être
accepté par Kubernetes alors que le parcours applicatif régresse.

## Actions de suivi proposées

| Action | Responsable proposé | Échéance | Critère de vérification |
|---|---|---|---|
| Ajouter au déploiement `dev` un smoke test sur l'Ingress après la readiness. | Ali, responsable du R7 | 2026-12-19 | Dix créations suivies de dix redirections attendues. Un seul HTTP 5xx fait échouer le contrôle. |
| Définir un garde-fou sur les paramètres d'injection pour les déploiements partagés. | Ali, responsable du R7 | 2026-12-22 | Un manifeste de déploiement normal comportant une valeur de panne non nulle est rejeté. L'injection reste testable sur le cluster de démo. |

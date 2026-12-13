# Postmortem — hausse des HTTP 500 sur le raccourcisseur

## Contexte

Exercice R7 sur le cluster Kind `shortener`, dans `dev`. Le trafic de test
crée des liens et suit leurs redirections via l'Ingress.

## Impact et détection

Le contrôle du lien témoin a reçu 21 HTTP 500 avant le rollback. Au
déclenchement de `ShortenerErrorBudgetFastBurn`, 3 min 43 s après l'injection,
le taux de `5xx` sur cinq minutes était passé de 0 % à 29,8 %. Le panneau
« 30 jours » utilise l'historique disponible sur le cluster de démo.

Les heures UTC, la requête Loki et les captures figurent dans la [chronologie](incident-timeline.md).

## Mitigation et rétablissement

Le rollback a rétabli la révision saine. À 14:57:53 UTC, les deux pods
étaient prêts, la variable fautive avait disparu et les tests via l'Ingress
passaient. L'incident a été clôturé à 15:03:26 UTC quand le taux de `5xx`
sur cinq minutes est revenu à 0 % et que FastBurn était inactive. L'écart
entre les deux relevés vient des erreurs antérieures encore présentes dans
la fenêtre glissante. Voir les [contrôles du runbook](runbook.md#high-error-rate).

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
5. **Pourquoi l'impact a-t-il été détecté côté utilisateurs ?** Au moment
   de l'exercice, le déploiement ne vérifiait pas les créations et redirections
   via l'Ingress après chaque changement de configuration. L'alerte
   FastBurn observe les erreurs sur le trafic applicatif.

La cause immédiate est le paramètre de simulation. Le risque systémique
illustré par l'exercice est qu'un changement de configuration peut être
accepté par Kubernetes alors que le parcours applicatif régresse.

## Actions de suivi

| Action | Responsable proposé | Échéance | État et critère de vérification |
|---|---|---|---|
| Tester le parcours via l'Ingress après le déploiement `dev`. | Ali, responsable du R7 | 2026-12-19 | **Livré.** Le job `dev` vérifie dix créations et leurs redirections. Un HTTP 5xx fait échouer le test. [PR #11](https://github.com/Copni/devops-project/pull/11) |
| Définir un garde-fou sur les paramètres d'injection pour les déploiements partagés. | Ali, responsable du R7 | 2026-12-22 | **Ouvert.** Un manifeste de déploiement normal comportant une valeur de panne non nulle est rejeté. L'injection reste testable sur le cluster de démo. |

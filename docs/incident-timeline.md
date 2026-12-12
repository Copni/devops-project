# Chronologie R7 — hausse des HTTP 500

Exercice du 12 décembre 2026 sur Kind (`kind-shortener`), namespace `dev`.
API construite depuis `0ca4c996784c2b57377348ebdf4e5cf570392ae8`. Trafic
synthétique envoyé via l'Ingress par `monitoring/traffic.sh`.

| Heure UTC | Étape | Observation |
|---|---|---|
| 14:51:10 | Référence | Prometheus voit deux cibles API disponibles. Le lien témoin `iax0a1b` est créé (`201`) et redirige (`302`). La révision saine de l'API est `1`. |
| 14:53:11 | Injection | Le taux de `5xx` sur cinq minutes est à 0 %. Le déploiement API reçoit `FAULT_ERROR_RATIO=0.5`. |
| 14:53:37 | Premier échec constaté | La redirection du lien témoin renvoie un HTTP `500` via l'Ingress. Identifiant de requête `be933b00e1b0e9407ac030029c6ca872`. |
| 14:54:54 | Alerte en attente | FastBurn est observée en `pending`. Prometheus indique un début à 14:54:23 UTC. Le ratio sur cinq minutes est de 15,5 % au moment du relevé. |
| 14:56:54 | Alerte active | `ShortenerErrorBudgetFastBurn` passe à `firing` dans le relevé, 3 min 43 s après l'injection. Le ratio de `5xx` sur cinq minutes atteint 29,8 %. |
| 14:57:07 | Mitigation | Le rollback cible la révision saine `1`. À ce stade, le contrôle du lien témoin a échantillonné 21 réponses HTTP `500`. |
| 14:57:53 | Correction vérifiée | Les deux réplicas sont prêts et `FAULT_ERROR_RATIO` a disparu du modèle de pod. Le lien témoin redirige encore (`302`). Un nouveau lien est créé (`201`) et redirige (`302`). |
| 14:57:54 | Confirmation par les logs | Loki retrouve le HTTP `500` du lien témoin à 14:53:37 avec le même identifiant de requête. |
| 14:59:39 | Surveillance après rollback | FastBurn est encore en `firing` et le ratio glissant de cinq minutes affiche 44,9 %. La fenêtre inclut encore des requêtes de la période fautive. |
| 15:02:37 | FastBurn résolue | L'alerte n'apparaît plus parmi les alertes actives de Prometheus. Le ratio de cinq minutes est encore à 8,4 % et SlowBurn est en `pending`. |
| 15:03:26 | Clôture de l'incident | Le taux de `5xx` sur cinq minutes est revenu à 0 % et FastBurn reste inactive. Le parcours de création et de redirection a été validé après le rollback. |

## Captures pendant l'incident

- [Dashboard Grafana, 29,8 % de 5xx sur cinq minutes et une alerte active](evidence/r7/grafana-during-incident.png)
- [FastBurn en état firing dans Prometheus](evidence/r7/prometheus-fastburn-firing.png)

Requête LogQL utilisée pour corréler le HTTP `500` avec le journal API :

```logql
{namespace="dev", app="url-shortener"} | json | request_id = "be933b00e1b0e9407ac030029c6ca872"
```

## Rejouer l'exercice

Sur le cluster local de démo, suivre le [README Kubernetes](../README.md#deploy-on-kubernetes)
et le [guide monitoring](../monitoring/README.md#install). Démarrer
`monitoring/traffic.sh http://localhost:8088 1500` dans un terminal
dédié. Suivre la procédure [d'injection](../monitoring/README.md#fault-injection-alert-demos-incident-drills)
avec `FAULT_ERROR_RATIO=0.5` et relever la révision saine avant le changement.
Annuler la révision fautive dès la capture de l'alerte ou après huit minutes
d'injection. Laisser tourner le trafic jusqu'aux vérifications du runbook,
puis arrêter le générateur.

Voir le [postmortem](postmortem.md) et le [runbook](runbook.md#high-error-rate).

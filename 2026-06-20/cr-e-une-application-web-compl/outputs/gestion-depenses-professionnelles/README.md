# Gestion des Dépenses Professionnelles

Application web Flask en français pour gérer les avances d'entreprise, les dépenses professionnelles, les justificatifs et les rapports en Dirham Marocain (DH).

## Installation

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
python app.py
```

Ouvrir ensuite : http://127.0.0.1:5000

## Fonctionnalités

- Tableau de bord avec calcul automatique des totaux en DH
- Gestion des avances de l'entreprise
- Gestion des dépenses avec paiement par argent entreprise ou argent personnel
- Upload de factures PDF et photos de tickets
- Historique avec recherche et filtres
- Rapport par période
- Export PDF professionnel
- Export Excel
- Graphique mensuel des dépenses
- Sauvegarde automatique dans SQLite


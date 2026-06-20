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

## Version iPhone hors ligne avec GitHub Pages

Le dossier `docs/` contient une version PWA statique, sans serveur Python, prête à publier sur GitHub Pages.

Cette version utilise le stockage local du téléphone (`localStorage`) et fonctionne hors ligne après la première ouverture depuis l'adresse HTTPS fournie par GitHub Pages.

### Publication sur GitHub

1. Créer un dépôt GitHub vide, par exemple `gestion-depenses-professionnelles`.
2. Dans ce dossier, lancer :

```powershell
git init
git add .
git commit -m "Ajouter application PWA de gestion des dépenses"
git branch -M main
git remote add origin https://github.com/VOTRE-NOM/gestion-depenses-professionnelles.git
git push -u origin main
```

3. Sur GitHub, ouvrir `Settings` > `Pages`.
4. Dans `Build and deployment`, choisir :
   - Source : `Deploy from a branch`
   - Branch : `main`
   - Folder : `/docs`
5. Ouvrir l'adresse GitHub Pages sur iPhone avec Safari.
6. Toucher `Partager` > `Sur l'écran d'accueil`.

Après installation, l'application peut être ouverte depuis l'écran d'accueil et continuer à fonctionner sans connexion Internet.

Important : GitHub Pages ne lance pas Flask et SQLite. Il sert uniquement la version PWA statique dans `docs/`. La version Flask reste disponible pour une utilisation locale ou un hébergement Python.

# 🎮 GameFinder

**Ta bibliothèque de jeux PC, réinventée.**

GameFinder scanne ton ordinateur, retrouve tous tes jeux installés — Steam, Epic, GOG, Ubisoft, EA, Riot, Battle.net, Xbox… ou simples dossiers — et les présente dans une interface web locale soignée : deux ambiances (Classic et Console), jaquettes, catégories, tags, favoris, filtres et statistiques de stockage disque.

![GameFinder](web/icon.png)

## ✨ Fonctionnalités

### Mode Classic — bibliothèque de travail

- **Disposition repensée** : catégories à gauche (icônes modifiables, glisser-déposer, clic droit), vues en haut, fiche du jeu en colonne dédiée
- **« Tous les jeux »** : liste plate de toute la bibliothèque ; entrée non supprimable en tête des catégories, icône modifiable
- **Fiche « TON ESPACE DE JEU »** : s'ouvre au clic sur un jeu, refermable (× / Échap), catégories du jeu en chips cliquables
- **Liste / Grille** : bascule instantanée avec rendu adapté
- **Catégories** : couleurs et icônes personnalisées, règles automatiques (plateforme / disque / tag), mode organisation
- **Tags personnalisés** : ajout/retrait par jeu, filtrables en un clic
- **Filtres avancés** : recherche, genre, disque, taille min/max, manette, source, visuel — panneau en flux avec chips de filtres actifs supprimables
- **Tri multiple** : nom, taille, dernier lancement, ajout, métadonnées…
- **Actions** : lancer, ouvrir le dossier, fiche Steam, classer, taguer, désinstaller, ignorer les faux positifs
- **Annuler / Rétablir** : historique des actions
- **Page Stockage** : occupation de chaque disque, espace libre, répartition des jeux par disque avec barres segmentées
- **Mise à jour automatique** : vérification des releases GitHub, remplacement de l'exe en un clic
- **Cartes par ligne** : réglage respecté en grille Classic et Console, avec adaptation responsive

### Mode Console — mode canapé

- Interface grand écran pensée pour la **manette** : navigation, sélection, retour, menu contextuel
- Grille de jaquettes avec spine 3D et animations d'arrivée
- Dock de navigation et indicateurs de touches en bas d'écran
- Bascule instantanée Classic ⇄ Console

### Commun

- **Scan automatique** : manifestes Steam (`appmanifest_*.acf`, `libraryfolders.vdf`), Epic, registre Windows (désinstalleurs), dossiers personnalisés
- **Ajout manuel** : dossier, `.exe`, `.bat`, raccourci `.lnk` ou ligne de commande complète
- **Métadonnées Steam** : jaquettes HD, genres, tags communautaires (SteamDB), descriptions, support manette — cache local
- **Icônes d'exécutables** extraites de Windows (Win32/ctypes)
- **Roulette au hasard** : choisir des jeux à la main ou filtrer, puis lancer une roue animée
- **Ouverture dans Firefox** en un clic, icône dans la zone de notification
- **100 % local** : serveur `127.0.0.1` avec token d'authentification, données dans `%APPDATA%\GameFinder`
- **Suivi de lancement** : au clic sur Jouer, un overlay « Lancement en cours » s'affiche ; dès que la fenêtre du jeu apparaît, GameFinder se minimise et revient au premier plan à la fermeture du jeu (annulable via ×)
- **Instance unique** : un second lancement de l'exe est ignoré — la version la plus récente est toujours privilégiée
- **7 langues** : Français, English, Español, Deutsch, Italiano, 日本語, 中文

## 📸 Captures d'écran

![GameFinder](docs/1.png)
![GameFinder](docs/2.png)
![GameFinder](docs/3.png)
![GameFinder](docs/4.png)
![GameFinder](docs/5.png)
![GameFinder](docs/6.png)

## 🚀 Installation

### Exécutable (recommandé)

Télécharge **`GameFinder.exe`** depuis les [releases](https://github.com/CptnMathh/GameFinder/releases) et lance-le — aucune installation requise. Les mises à jour suivantes sont proposées automatiquement dans l'application.

### Manuel

Prérequis : **Python 3.10+** et **Pillow**

```powershell
git clone https://github.com/CptnMathh/GameFinder.git
cd GameFinder
python -m pip install -r requirements.txt
python main.py
```

Au premier lancement, `D:\SteamLibrary\steamapps\common` est ajouté automatiquement s'il existe. Les autres emplacements s'ajoutent dans **⚙ Paramètres**.

## 📦 Build exécutable Windows

```powershell
.\build.ps1
```

Génère `dist\GameFinder.exe` (PyInstaller, onefile, sans console).

## 🔄 Mise à jour automatique

GameFinder interroge les releases GitHub (`vX.Y.Z`) : si une version plus récente est publiée avec un asset `.exe`, l'application propose l'installation — le nouvel exe remplace l'ancien automatiquement au redémarrage, après vérification (URL officielle GitHub, taille, signature `MZ`, digest sha256). Le script de remplacement attend la fermeture complète de l'instance, retente le lancement si le premier boot échoue et journalise dans `%TEMP%\GameFinder-update.log`.

## 🛠️ Stack technique

| Couche | Technologie |
|---|---|
| Backend | Python 3 stdlib (`http.server`, `winreg`, `ctypes`) — zéro framework |
| Frontend | HTML/CSS/JS vanilla dans `web/`, pas de build step |

| Packaging | PyInstaller (`--onefile --windowed`) |
| Données | JSON atomiques dans `%APPDATA%\GameFinder` |

## 🗂️ Structure

```
main.py         Serveur HTTP local, API REST, actions Windows, updater GitHub
scanner.py      Détection des jeux, métadonnées Steam/SteamDB, icônes, cache
web/
  index.html    Structure de la page
  styles.css    Thème Console (big picture)
  classic.css   Thème Classic
  app.js        Logique partagée, mode Console
  classic.js    Rendus et interactions du mode Classic
  i18n.js       Traductions (7 langues)
build.ps1       Script de build PyInstaller
```

## 🔒 Vie privée

Tout reste sur ta machine : le serveur n'écoute que `127.0.0.1`, chaque session a un token aléatoire, et les seules requêtes sortantes sont les APIs publiques Steam/SteamDB pour les jaquettes et tags, et GitHub pour les mises à jour.

## ⚠️ Limites connues

- Les permissions Windows peuvent empêcher le calcul de certaines tailles de dossiers
- Les métadonnées et jaquettes dépendent de la disponibilité des pages Steam/SteamDB
- Le scraping SteamDB peut casser si leur HTML change
- La mise à jour automatique nécessite la version `.exe` (pas `python main.py`)

## 📄 Licence

Projet personnel — MIT (à adapter selon tes souhaits).

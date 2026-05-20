# Rats of Montpellier

A browser-playable top-down roguelike shooting game inspired by a retro French city pixel-art reference scene.

## Features

- Top-down roguelike shooting gameplay
- Procedurally generated rooms and corridors
- WASD / Arrow key movement
- Mouse or keyboard aiming
- Click, Space, or Enter to shoot
- Rat enemies with chasing AI
- Random enemy waves per room
- Health bar, score, timer, coins, floor indicator
- Random item drops: potion, coin, speed boost, stronger bullet
- Multiple floors
- Game over and restart system
- GitHub Pages deployment-ready static files

## Run locally

Open `index.html` directly in a browser, or use a local server:

```bash
python3 -m http.server 8080
```

Then open:

```text
http://localhost:8080
```

## Deploy to GitHub Pages

1. Create a GitHub repository.
2. Upload `index.html`, `style.css`, `main.js`, `assets/`, and `README.md` to the repository root.
3. Go to **Settings → Pages**.
4. Set source to **Deploy from a branch**.
5. Choose `main` branch and `/root`.
6. Open the generated GitHub Pages URL.

## GPT Image 2 asset prompts

See `assets/gpt-image-2-prompts.md` for prompts to generate consistent pixel art sprite sheets and UI elements. The current game is fully playable without external assets because it draws pixel-style sprites directly in Canvas.

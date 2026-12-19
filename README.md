# 🌱 FarmFresh Uganda

A mobile-first farm-to-table marketplace app for Uganda.

---

## 🚀 Quick Start (3 steps)

### Step 1 — Install Node.js (if not already installed)
Download from: https://nodejs.org  
Choose the **LTS version** → install → restart your computer.

Verify it worked — open a terminal and run:
```
node --version
npm --version
```
Both should print version numbers.

---

### Step 2 — Install dependencies
Open this folder in VS Code, then open the **Terminal** (Ctrl + ` ) and run:
```
npm install
```

---

### Step 3 — Start the app
```
npm run dev
```

The app will open automatically at **http://localhost:5173**

---

## 📁 Project Structure

```
farmfresh-uganda/
├── index.html        ← The entire app (HTML + CSS + JS)
├── package.json      ← Project config & scripts
├── vite.config.js    ← Dev server config
└── README.md         ← This file
```

---

## 🎨 App Features

- **Home** — Browse verified vendors with real product photos
- **Cart** — Add items, adjust quantities, place orders
- **Orders** — View order history, rate deliveries
- **Basket** — Subscribe to weekly fresh food boxes
- **Vendor Dashboard** — Manage incoming orders, view earnings

---

## 🛠️ Other Useful Commands

| Command | Description |
|---------|-------------|
| `npm run dev` | Start local dev server |
| `npm run build` | Build for production |
| `npm run preview` | Preview production build |

## Deploy to GitHub + Vercel

1. Create a public or private repository on GitHub.
2. In this project folder, run:
   ```bash
   git init
   git add .
   git commit -m "Build FarmFresh Uganda marketplace"
   git branch -M main
   git remote add origin <YOUR_GITHUB_REPOSITORY_URL>
   git push -u origin main
   ```
3. In Vercel, choose **Add New Project**, import the GitHub repository, and deploy.
4. Vercel detects Vite automatically. The build command is `npm run build` and the output directory is `dist`.

---

## 💡 No Node.js? Open directly!

If you just want to view the app without Node.js, simply:
1. Open the `farmfresh-uganda` folder
2. Double-click `index.html`
3. It opens directly in your browser — no install needed!

<div align="center">

# 💸 Settlr

### Manage money, together.

Track your spending, split trip bills with friends and see exactly who owes whom, down to the last paisa.

[![Live Demo](https://img.shields.io/badge/Live_Demo-settlrspace.vercel.app-6366F1?style=for-the-badge&logo=vercel&logoColor=white)](https://settlrspace.vercel.app)

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-20+-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose-47A248?logo=mongodb&logoColor=white)

[Features](#-features) · [Screenshots](#-screenshots) · [Mobile app](#-get-settlr-on-your-phone) · [Architecture](#-architecture) · [Getting started](#-getting-started) · [API](#-api-overview) · [Deployment](#-deployment)

<img src="docs/screenshots/01-landing.png" alt="Settlr landing page" width="100%">

</div>

---

## ✨ Features

| | Feature | What you get |
|---|---|---|
| ✈️ | **Trips with friends** | Invite by code or link, add friends by name, see live balances. New members join earlier equal and share splits |
| ⚖️ | **Four ways to split** | Equally, exact amounts, percentage or shares |
| 🤝 | **Smart settle-up** | At most n − 1 payments to clear a group of n |
| 🧾 | **Personal expenses** | Search, filter, undo a delete, export to CSV |
| 🎯 | **Budgets and recurring** | Warnings at 80%, rent and subscriptions added automatically |
| 📊 | **Income and analytics** | Savings rate, category breakdown, monthly trends |
| 📈 | **Investments** | Holdings, gains, goals and net worth |
| 🔐 | **Your account** | Email or Google sign-in, light and dark themes, full backup |

## 📸 Screenshots

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/00-login.png" alt="Sign in" width="100%">
<p align="center"><b>Sign in</b><br>Email or Google</p>
</td>
<td width="50%" valign="top">
<img src="docs/screenshots/02-dashboard.png" alt="Dashboard" width="100%">
<p align="center"><b>Dashboard</b><br>Your month at a glance</p>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/03-trip-detail.png" alt="Trip details" width="100%">
<p align="center"><b>Trip details</b><br>Members, balances and expenses</p>
</td>
<td width="50%" valign="top">
<img src="docs/screenshots/04-settlements.png" alt="Settlements" width="100%">
<p align="center"><b>Settlements</b><br>What to pay and receive</p>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/05-expenses.png" alt="Personal expenses" width="100%">
<p align="center"><b>Personal expenses</b><br>Search, filter and export</p>
</td>
<td width="50%" valign="top">
<img src="docs/screenshots/06-budgets.png" alt="Budgets" width="100%">
<p align="center"><b>Budgets</b><br>Limits and recurring bills</p>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<img src="docs/screenshots/07-analytics.png" alt="Analytics" width="100%">
<p align="center"><b>Analytics</b><br>Where your money goes</p>
</td>
<td width="50%" valign="top">
<img src="docs/screenshots/08-investments.png" alt="Investments" width="100%">
<p align="center"><b>Investments</b><br>Holdings, goals and net worth</p>
</td>
</tr>
</table>

## 🛠 Tech stack

| Layer | Tools |
|---|---|
| Frontend | React 19, React Router 7, Vite 8, plain CSS |
| Backend | Node.js, Express 5, Zod validation |
| Database | MongoDB with Mongoose |
| Auth | JWT in an httpOnly cookie, bcrypt, Google sign-in |
| Security | Helmet, CORS, rate limiting |
| Testing | Node test runner, Supertest |
| Hosting | Vercel (client), Render (API) |

## 🏗 Architecture

```mermaid
flowchart LR
    A[Browser<br>React + Vite] -->|/api requests| B[Express API<br>Render]
    B --> C[(MongoDB)]
    A -.->|Google sign-in| D[Google Identity]
    B -.->|verifies token| D
```

The React app is served by Vercel, which forwards `/api` requests to the API on Render. The server calculates and checks all saved balances and splits.

## 🚀 Getting started

### Requirements

- Node.js 20.19+ or 22.12+
- A MongoDB connection string (MongoDB Atlas works)
- Optional: a Google OAuth client ID

### 1. Clone

```bash
git clone https://github.com/Saiyam-Kumar/Settlr-Web.git
cd Settlr-Web
```

### 2. Start the API

```bash
cd server
npm install
cp .env.example .env    # then fill in your values
npm run dev             # http://localhost:4000
```

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | Database connection string (required) |
| `JWT_SECRET` | Random string of 32+ characters (required) |
| `CLIENT_ORIGIN` | Frontend address, default `http://localhost:5173` |
| `GOOGLE_CLIENT_ID` | Google sign-in (optional, remove the line to turn it off) |
| `PORT` | API port, default `4000` |

### 3. Start the client

In a second terminal, from the project root:

```bash
cd client
npm install
cp .env.example .env    # set VITE_GOOGLE_CLIENT_ID, or leave it empty
npm run dev             # http://localhost:5173
```

Vite forwards `/api` requests to the server, so no extra setup is needed.

### Run the tests

```bash
cd server
npm test
```

## 📱 Get Settlr on your phone

Settlr is a Progressive Web App (PWA), so you can install it straight from the browser. No App Store or Play Store needed.

**Website:** https://settlrspace.vercel.app

### Android (Chrome)

1. Open the website in **Chrome**.
2. Tap the **⋮** menu in the top-right corner.
3. Tap **Install app** or **Add to Home screen**.
4. Confirm with **Install**.

### iPhone and iPad (Safari)

1. Open the website in **Safari**.
2. Tap the **Share** button.
3. Scroll down and tap **Add to Home Screen**.
4. Tap **Add**.

Settlr now appears on your home screen and opens full screen like any other app.

### What you get on phones

- Bottom tabs for Home, Expenses, Income and Trips
- A **More** menu for settlements, budgets, investments, analytics and settings
- Updates arrive when you reopen the app

> An internet connection is needed to sign in and to see or change your data.

## 🔌 API overview

| Base path | Handles |
|---|---|
| `/api/auth` | Register, sign in, Google, sign out |
| `/api/personal-expenses` | Personal expenses |
| `/api/trips` | Trips, shared expenses, settlements |
| `/api/budgets`, `/api/recurring` | Budgets and recurring rules |
| `/api/income`, `/api/analytics` | Income and insights |
| `/api/investments`, `/api/goals`, `/api/networth` | Wealth tracking |
| `/api/account` | Profile, password, data export |
| `/api/health` | Server status check |

## 📁 Project structure

```text
Settlr-Web/
├── client/            React app
│   └── src/
│       ├── pages/       one file per screen
│       ├── components/  shared UI and forms
│       ├── auth/        sign-in state
│       └── lib/         money, dates and split helpers
└── server/            Express API
    ├── src/
    │   ├── routes/      API endpoints
    │   ├── models/      MongoDB schemas
    │   ├── middleware/  auth, validation, errors
    │   └── lib/         business logic
    └── test/            automated tests
```

## 🧮 How the money maths works

All split amounts are calculated in whole paise. When a bill does not divide evenly, the leftover paise are handed out one at a time (the largest-remainder method), so the shares always equal the total. For example, ₹100 split three ways is ₹33.34, ₹33.33 and ₹33.33.

## ☁️ Deployment

1. Deploy `server/` to Render with the start command `npm start`. Set the variables above, with `NODE_ENV=production` and `CLIENT_ORIGIN` set to your frontend URL.
2. In `client/vercel.json`, change the `/api` destination to your Render URL.
3. Deploy `client/` to Vercel and set `VITE_GOOGLE_CLIENT_ID` if you use Google sign-in.

## 🤝 Contributing

Found a bug or have an idea? [Open an issue](https://github.com/Saiyam-Kumar/Settlr-Web/issues) or send a pull request.

## 👤 Author

**Saiyam Kumar** · [GitHub](https://github.com/Saiyam-Kumar)

If you like Settlr, consider giving the repository a ⭐

> Settlr records what you enter. It does not move money, fetch market prices or give financial advice.

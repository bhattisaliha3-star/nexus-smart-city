# Nexus Smart City (City Twin)

A full-stack 3D smart-city digital twin simulation and real-time infrastructure monitoring dashboard.

**Live Demo:** https://spectacular-seahorse-fa6ffb.netlify.app

## Features
- **3D Urban Visualization:** Interactive city scene built with React and Three.js / Vite.
- **Power & Infrastructure Monitoring:** Live power load trend charts, peak/minimum metrics, and facility status tracking.
- **Incident & Simulation Engine:** Java-based simulation engine managing city infrastructure, traffic lights, power stations, and emergency incidents.

## Tech Stack
- **Frontend:** React, Vite, Tailwind CSS, Recharts, Three.js
- **Backend:** Java, Maven (`pom.xml`)

## Project Structure
```text
city-twin/
├── src/                  # Java simulation engine, models, and API server
├── pom.xml               # Maven configuration
└── frontend/             # React + Vite 3D frontend

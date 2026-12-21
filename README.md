# PawRescue: Stray Animal Rescue and Care Platform

Web app for reporting and rescuing sick or injured stray animals in Hyderabad, Sindh.

## Technology
- Frontend: HTML, CSS, JavaScript (single-page app), Leaflet + OpenStreetMap for maps
- Backend: Node.js + Express (REST API), bcrypt for password hashing
- Database: MongoDB (Atlas). Collections: users, sessions, cases (with embedded history and rating), shelters, adoptions, photos
- Photos are stored in MongoDB, so no file storage is needed (works on Vercel)
- Hosting: Vercel (free Hobby plan)

## Run on your computer
1. Install Node.js 22 or newer.
2. Copy `.env.example` to `.env` and fill in `MONGODB_URI` and `ADMIN_PASSWORD`.
3. Run `npm install` then `npm start`, and open http://localhost:3000

## Admin login
Email: admin@pawrescue.pk  Password: the `ADMIN_PASSWORD` you set (default `admin123` if you did not set one).
The admin account and the 16 Hyderabad shelters/clinics are created automatically the first time the app connects.

## Roles
- Reporter: reports cases (photo proof required), rates volunteers
- Volunteer: accepts cases and updates status (needs admin approval first)
- Admin: approves volunteers, deletes false cases, manages shelters and adoption listings

See `DEPLOY_GUIDE.md` for the full MongoDB Atlas + Vercel steps.

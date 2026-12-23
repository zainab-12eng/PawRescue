# PawRescue: MongoDB Atlas + Vercel (poori guide, Roman Urdu)

## A. MongoDB Atlas (database)
1. cloud.mongodb.com par apne cluster mein jayein (free M0 cluster kafi hai).
2. **Database Access** > Add New Database User: username aur password banayein.
   Password mein sirf huroof aur numbers rakhein (@ : / jaise nishan na rakhein, warna masla aata hai).
3. **Network Access** > Add IP Address > **Allow Access From Anywhere (0.0.0.0/0)** > Confirm.
   (Yeh zaroori hai, warna Vercel database tak nahi pahunch sakta.)
4. **Database** > apne cluster par **Connect** > **Drivers** > connection string copy karein. Aisi dikhti hai:
   `mongodb+srv://USERNAME:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority`
5. `<password>` ki jagah apna asli password likhein, aur `.net/` ke baad `pawrescue` likh dein:
   `mongodb+srv://USERNAME:PASSWORD@cluster0.xxxxx.mongodb.net/pawrescue?retryWrites=true&w=majority`
   Yehi aap ka **MONGODB_URI** hai.

## B. Apne computer par test (pehle yeh karein)
1. `.env.example` ki copy banayein aur naam `.env` rakhein.
2. `.env` mein `MONGODB_URI=` ke baad apna URI paste karein, aur `ADMIN_PASSWORD=` ke baad apna admin password likhein.
3. Terminal mein: `npm install` phir `npm start`, aur http://localhost:3000 kholein.
4. Admin login: admin@pawrescue.pk aur aap ka ADMIN_PASSWORD.

## C. GitHub par upload
Folder ke andar ki files upload karein (folder khud nahi). **`.env` aur `node_modules` upload NAHI karni.**
Upload honi chahiyen: `public` folder, `server.js`, `package.json`, `shelters-data.js`, `README.md`, `DEPLOY_GUIDE.md`, `.gitignore`, `.env.example`.
`package.json` repository ke sab se upar nazar aani chahiye.

## D. Vercel par deploy
1. vercel.com par **Continue with GitHub** se signup karein (Hobby/free plan).
2. **Add New > Project** > apna GitHub repository **Import** karein.
3. **Environment Variables** mein yeh do add karein:
   - `MONGODB_URI` = aap ka URI (section A ka)
   - `ADMIN_PASSWORD` = aap ka admin password
4. **Deploy** dabayein. Kuch minute baad link milega (`https://...vercel.app`).
5. Link kholein, admin se login karein, aur ek reporter aur volunteer bana kar poora flow test karein.

## E. Agar masla aaye
- **"Database connection failed":** MONGODB_URI mein password ya `/pawrescue` galat hai, ya Network Access mein 0.0.0.0/0 nahi hai.
- **Environment variable badalne ke baad:** Vercel mein **Redeploy** karna parta hai.
- **Photo upload nahi ho rahi:** photo 4 MB se chhoti honi chahiye (app khud chhoti kar deta hai).
- **Page khali:** Vercel > project > Logs mein error dekhein aur mujhe bata dein.

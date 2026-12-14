# Putting the Saucies card online

## 1. Test on your Mac
1. `git pull`, then `npm install`, then `npm start`.
2. `.env` needs `MONGO_URI`, `STAFF_KEY` (long, not guessable) and `BASE_URL=http://localhost:3000`.
3. Look for "MongoDB connected". Open http://localhost:3000.
4. Create a card, note the code, use "Enter 6-digit code", add a pizza.
5. Open the QR link in another tab and watch the count change.
(Scanning from a phone needs the online https address, so test it after deploying.)

## 2. Render
1. New > Web Service > connect this GitHub repo.
2. Branch: `step-1-counter` (or `main`, once you've merged).
3. Build command: `npm install`. Start command: `npm start`. Instance type: Free.
4. Environment: add `MONGO_URI` and `STAFF_KEY`. Do not copy the localhost `BASE_URL`.

## 3. MongoDB Atlas
In Render: your service > Connect > Outbound. In Atlas: Network Access > Add IP Address, add each one.

## 4. Store phone
Open the `https://...onrender.com` address, type the passcode, add to home screen, allow the camera.
Set the screen timeout long and keep it plugged in.

## 5. Email (can wait)
1. Make a free Brevo account and verify the sending address or the saucies27.com domain
   (the domain needs DNS records added by whoever manages it).
2. In Render add `BREVO_API_KEY` and `EMAIL_FROM`.
3. Test with your own email, including the spam folder.
4. Ask the website person to add a "My Pizza Card" button linking to `https://.../find.html`.

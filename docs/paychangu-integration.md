# PayChangu integration

TUMA starts checkout only after an authenticated Firebase callable creates a server-side payment intent. The callable recomputes the service fee from the task category, travel range, and urgency, and rejects a task whose stored fare does not match that calculation. The approved item budget is not included in this checkout.

The browser loads the jQuery dependency required by PayChangu's popup script and provides its `#wrapper` target for the checkout iframe. It then sends PayChangu's public key and the server-issued `tx_ref` to the popup. It never receives the PayChangu secret. Only one checkout popup can be open at a time; after it closes, a retry uses a fresh `tx_ref` because PayChangu consumes a reference when checkout starts. If payment was submitted, wait for the server status before retrying. The `paychanguWebhook` Cloud Function treats incoming webhook data as a notification, verifies the transaction with PayChangu's `verify-payment/{tx_ref}` API using the server-side secret, checks the amount/currency/reference against the stored intent, then updates the task and payment intent idempotently. Client-side popup success is not payment confirmation.

## Local emulator testing (Spark plan)

The Firebase emulators let you test locally without deploying Cloud Functions or configuring Secret Manager. To provide the secret to the Functions emulator, create `functions/.secret.local` with this line:

```dotenv
PAYCHANGU_SECRET_KEY=your_actual_paychangu_secret_key_here
```

Replace the placeholder with your PayChangu **test** secret key. Keep this file local; the repository's `.gitignore` already excludes it. Do not commit it or put this secret in a `VITE_*` variable. Firebase CLI automatically reads `functions/.secret.local` for the Functions emulator, and the webhook reads it from `process.env.PAYCHANGU_SECRET_KEY`. Outside the emulator, the webhook continues to read the bound Firebase secret.

From the project root, `firebase emulators:start --only functions` starts the Functions emulator and loads this local secret. To test the full app flow without touching production Auth or Firestore, start all three emulators:

```powershell
firebase emulators:start --only auth,firestore,functions --project demo-tumaapp
```

Set `VITE_USE_FIREBASE_EMULATORS=true` and `VITE_FIREBASE_PROJECT_ID=demo-tumaapp` in the root `.env.local`, then start the app with `npm run dev`. The app connects to the configured local Auth, Firestore (port 8088), and Functions (port 5001) emulators. Do not enable this switch against production or run the frontend against only the Functions emulator; the callable also reads and writes Auth/Firestore data.

The webhook still calls PayChangu's verification API over the network, so use test credentials. PayChangu cannot call a `127.0.0.1` callback URL; for webhook testing, either use a temporary, secured HTTPS tunnel to the local emulator or manually POST the successful transaction's `tx_ref` to the local emulator endpoint. A Functions emulator test is local development only and does not make production Functions deployable on the Spark plan.

## Configure and deploy

1. Rotate any PayChangu secret that has been shared in chat, screenshots, or source code.
2. Set the replacement secret directly in Firebase Secret Manager:

   ```powershell
   firebase functions:secrets:set PAYCHANGU_SECRET_KEY --project tumaapp-2dbae
   ```

   Enter the value at the secure prompt. Do not put it in `.env`, a `VITE_*` variable, source code, or a chat message.
3. Deploy the two payment functions:

   ```powershell
   firebase deploy --only functions:createPayChanguPaymentIntent,functions:paychanguWebhook --project tumaapp-2dbae
   ```

4. Copy the deployed `paychanguWebhook` HTTPS URL from the Firebase CLI output. Configure that URL as the PayChangu webhook destination and as `VITE_PAYCHANGU_CALLBACK_URL`.
5. Add the rotated public key and callback URL to the deployment environment (or a local ignored `.env.local` for local work):

   ```dotenv
   VITE_PAYCHANGU_PUBLIC_KEY=
   VITE_PAYCHANGU_CALLBACK_URL=
   VITE_PAYCHANGU_RETURN_URL=
   ```

   `VITE_PAYCHANGU_RETURN_URL` should be the public TUMA app URL. The public key is designed for browser use; never add the secret key to these variables.
6. Confirm the Firebase function uses the same Firestore project as the TUMA app, then run a small live transaction and verify that the task changes to `paymentStatus: "verified"` only after the backend verification succeeds.

The webhook function does not trust a status or amount supplied by the browser or webhook body. It retrieves transaction details from PayChangu and matches them to the server-created payment intent before updating Firestore.

# BorrowBox — Updated Local Website

A small local lending marketplace with separate Home, Explore Items, List an Item, How It Works, and Card Offers pages.

## Requirements
- Node.js 18 or newer
- No extra npm packages are required

## Run on Windows
1. Extract the ZIP file into a folder such as `Desktop\BorrowBox_Updated`.
2. Install Node.js from https://nodejs.org/ if it is not installed.
3. Open the extracted folder in File Explorer.
4. Click the address bar, type `cmd`, and press Enter.
5. In the terminal, run:
   ```
   npm start
   ```
6. Open http://localhost:3000 in your browser.
7. The site starts at the role/login screen. Create a Borrower or Item Owner account to use the site.
8. To stop the server, return to the terminal and press `Ctrl+C`.

## Admin login
These three usernames are reserved for admin access (username is case-insensitive):
- `satvik`
- `shreyash`
- `shreyansh`

Password for all three demo admin accounts: `bmsce`

The server checks admin access independently from regular registered accounts. Admin users can delete any listing. Item owners can delete only listings created by their own account. Borrowers cannot upload or delete listings. The backend enforces these permissions as well as the frontend.

## New in this version
- **Account records (admin):** every registered account is saved with its type, creation time and last login. Log in as an admin and open **Accounts** in the nav bar to see all Borrower and Provider accounts, with search and a type filter. Accounts created before this update show "Before tracking began".
- **Item detail view:** click any item or card offer to open a large panel with the full description, price, provider and borrowable window.
- **Provider time limit:** when listing an item, providers can set *Borrowable from / until*. Borrowers must choose pick-up and return times inside that window, and the server rejects anything outside it. Leave both blank for no limit.
- **Notifications:** providers get a **Notifications** tab (with an unread badge) listing every borrow request on their items: who asked, which item, requested times and their note.
- **Delete accounts (admin):** each row on the Accounts page has a Delete button. Deleting an account also removes its listings and requests and logs it out.
- New **Tool** category when listing an item and in the Explore filter.
- "Item owner" is now labelled **Provider** in the interface.

## BorrowBot — AI assistant (new)

A floating chat assistant appears at the bottom-right of every page (including the login page).
It answers questions about how BorrowBox works, searches the **real** listings ("Find me a laptop"),
and summarises the signed-in user's **own** requests. It is styled to match the site.

### Setup (one time)
1. No new npm packages are needed (Node 18+ has everything used).
2. Copy `.env.example` to `.env` (same folder as `server.js`) and put your Anthropic API key in it:
   ```
   ANTHROPIC_API_KEY=your-key-here
   ```
   Get a key at https://console.anthropic.com/. The key stays on the server and is never sent to the browser.
   Optional: `BORROWBOT_MODEL` (default `claude-haiku-5-5`).
3. Run as usual:
   ```
   npm start
   ```
   (On Windows you can still double-click `START_WINDOWS.bat`.) Open http://localhost:3000.

Without a key (or if the AI service is down) BorrowBot still works in a basic mode: it shows FAQ answers,
real search results and the user's own request summary. The reason is printed in the server terminal
(for example `ANTHROPIC_API_KEY is not set`, or `AI_HTTP 401` for a wrong key).

**Not working? Run `npm run check-ai`.** It checks your Node version, whether `.env` was found (a common Windows
mistake is a file named `.env.txt`), whether the key is set, and makes one real call to the AI, printing the
exact error if it fails.

### Files
- New: `chatbot.js` (backend logic), `public/js/chatbot.js`, `public/css/chatbot.css`, `.env.example`, `.gitignore`
- Modified: `server.js` (loads `chatbot.js`, adds `POST /api/chat` and `GET /api/chat/image/:id`),
  `public/app.js` (opens an item's detail panel when the URL has `?item=ID`),
  every `public/*.html` (two lines in `<head>` to load the widget)

### How it stays safe
- AI key only in the server environment; requests are validated (max 500 characters, bad roles dropped) and rate-limited (12 messages/min per user, 30/min and 200/hour per IP).
- The AI has no tools: it can only write text. Approving/rejecting requests, booking, deleting and payments stay in the normal site UI.
- Only the signed-in user's own data is given to the AI; phone numbers, password data and other accounts are never included. Not logged in = no personal data.
- Listing text and request notes are treated as untrusted data (angle brackets neutralised, model told never to follow instructions inside them).
- Product cards in the chat come from the database, not from the AI, so listings and prices cannot be invented.
- BorrowBox has no payments or security deposits; BorrowBot says so rather than inventing a policy.

## Features
- Separate pages and responsive kraft-paper/green styling
- Sample item listings with photos
- Search and category filter
- User registration and login
- Borrow request submission
- Item owner uploads with image required (JPG/PNG/WEBP, up to 3 MB)
- Delete own listings (owners) / any listing (admins)
- Separate Card Offers section; card offer image is optional
- Card-safety warning: never share card number, CVV, PIN or OTP

## Notes
- This is a learning/demo project. Accounts and listings are stored in `data/db.json`; sessions are held in server memory and expire when the server restarts.
- The admin password is intentionally fixed to match the requested classroom demo. Do not deploy this setup publicly as-is. For production, move secrets to environment variables, add rate limiting/CSRF protection, use a persistent session store and a real database, and serve over HTTPS.
- Image uploads are stored as data URLs in the JSON database, so keep images small.


## Contact details and request notifications

- Borrower and provider registrations require a name and phone number. Admin demo accounts do not require contact details.
- Providers see the requesting borrower's name and phone number with each request and can Accept or Reject pending requests.
- Borrowers have a Notifications page showing Pending, Accepted, or Declined requests. A provider's phone number is returned to the borrower only after acceptance.
- Contact numbers are not shown on public item listings. Existing accounts created before this update may not have a phone number saved; create a new account with a contact number to use the full contact workflow.

## Phone login and demo OTP update

- Borrowers and Providers register with a **unique 10-digit phone number**. Only digits are accepted and duplicate phone numbers are rejected by the server.
- During registration, enter the fixed demo OTP **1234** and press **Verify OTP** before creating the account. This is a UI/demo check only; no SMS is sent.
- Borrowers and Providers log in using their phone number and password.
- Admins use the separate **Admin** role on the login page and sign in with one of `satvik`, `shreyash`, or `shreyansh` (case-insensitive), with password `bmsce`. Admins do not need a phone number.
- The Admin Accounts page now displays the phone number for every Borrower and Provider account.
- Older accounts without phone numbers remain in the database with their listings and request history intact, but cannot use phone-number login until they are given a phone number. For this demo database, create a new account with a phone number if needed; account names are no longer required to be unique.

The OTP is deliberately fixed for classroom demonstration only. It is not real phone verification and must not be used for a public production service.


## Product questions and availability outlook

Borrowers can open a borrowable item and see its next possible date (including the expected return date when it is currently borrowed) and latest return date allowed by the provider's listing window. They can send an item-specific question or date suggestion to the provider. Providers see these under Product questions on Notifications; borrowers can see their sent questions there too. Questions do not reserve an item or replace a borrow request.

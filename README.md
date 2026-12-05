# Camping trip list

A shared shopping list for a camping trip. Friends join with their name and email, add items (with or without a product link), and items sort into **Food & drink**, **Alcohol** and **Cigars**. Each item is either in the **common fund** (the organiser buys it and the total splits evenly between everyone) or bought by one person themselves. The organiser can email everyone what they owe from their own Gmail.

- `index.html`, `app.js` — the site (served by GitHub Pages)
- `apps-script/Code.gs` — the backend, which runs in a Google Sheet you own

## One-time setup (organiser)

1. Create a new Google Sheet (sheets.new) and name it e.g. "Camping trip list".
2. In the sheet: **Extensions → Apps Script**. Delete what's there and paste all of `apps-script/Code.gs`. Save.
3. In the function menu at the top choose **setup** and press **Run**. Approve the permissions (it needs the sheet and permission to send email as you). Open **Execution log** — it prints your **organiser passcode**. Keep it.
4. **Deploy → New deployment →** gear icon **→ Web app**. Execute as: **Me**. Who has access: **Anyone**. Press Deploy and copy the **Web app URL** (ends in `/exec`).
5. Put that URL in `app.js` on the `const API_URL = '';` line, commit and push.
6. Open the site, join with your name and email, then use **Organiser sign-in** at the bottom of the page with your passcode.

If you change `Code.gs` later: Deploy → Manage deployments → edit → Version: New version → Deploy (the URL stays the same).

Notes: anyone with the link can join and edit the list. Joining with an email that already joined signs you in as that person, which is handy on a second device but means it is only as private as your group chat.

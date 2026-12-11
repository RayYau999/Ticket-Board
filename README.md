# Ticket Board

Double-click `Start Ticket Board.bat` in File Explorer. This opens the board in your browser at <http://127.0.0.1:4173>. Keep the console window open while you use the board. The app requires Node.js 24 and has no packages to install. You can also run `node server.js` from this folder.

- **New ticket:** Add a title, notes, priority, and an optional link to Jira or another site.
- **Move a ticket:** Drag it between **To Do**, **In Progress**, **UAT**, **UAT Done**, and **Done**, or open the card and change its **Status**.
- **Import Markdown:** Use the file picker to select one or more Markdown notes from your vault. Each becomes a new card in **To Do**. The filename becomes the title, and the text goes into the Notes field. Obsidian embeds and wiki links are kept as text. Imports are independent copies; importing the same file again creates another card.
- **Find a ticket:** Search by ticket number, title, notes, source filename, or link.

The app runs locally and stores tickets in `data/tickets.json` after the first save. To back up the board, copy that file. Saving edits does not change your Markdown files, and linking to Jira does not sync data with Jira.

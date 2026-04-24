# Digital Productivity Analyzer

## Run locally

1. Install dependencies:

```powershell
pip install -r requirements.txt
```

2. Start the backend and website together:

```powershell
python app.py
```

3. Open:

`http://127.0.0.1:5000`

## What was fixed

- Flask now serves the website at `/` instead of showing a 404 page.
- Static files (`main.js`, `main.css`, `index.html`) are served directly by Flask.
- The frontend now saves users and usage data to the backend API.
- The app can reload user/history data from SQLite on refresh.
- API validation was added for bad or missing input.
- A duplicate app label in the dropdown was corrected.

## Files

- `app.py`: Flask backend and static site server
- `main.js`: Frontend logic and API integration
- `index.html`: UI markup
- `main.css`: styles
- `database.db`: SQLite database

# CRC NSW Crime Dashboard

Static single-page dashboard for the Community Restorative Centre (CRC), built with HTML, CSS, and vanilla JavaScript for GitHub Pages deployment.

## Run locally

Open `index.html` in a browser, or serve the folder with any static file server.

## Deploy to GitHub Pages

1. Push `index.html`, `styles.css`, `script.js`, and `README.md` to a GitHub repository.
2. In GitHub, open `Settings` -> `Pages`.
3. Under `Build and deployment`, choose `Deploy from a branch`.
4. Select the branch containing these files and set the folder to `/ (root)`.
5. Save. GitHub Pages will publish the site as a static app.

## Data source

The dashboard fetches the published Google Sheet CSV directly in `script.js` via the `CSV_URL` constant.

To swap the dataset:

1. Publish the replacement Google Sheet as CSV.
2. Replace the `CSV_URL` value in `script.js`.
3. Keep the first three columns as `Region`, `Offence category`, and `Subcategory`, followed by one column per month.

## Libraries

- PapaParse via CDN for CSV parsing
- Plotly.js via CDN for charts and click interactions

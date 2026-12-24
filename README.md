# उम्मीदवार दस्तावेज़ (Ummidvaar Dastaavez)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![License: CC BY-NC-SA 4.0](https://img.shields.io/badge/License-CC%20BY--NC--SA%204.0-green.svg)](https://creativecommons.org/licenses/by-nc-sa/4.0/)

Turns a CSV of candidate records into printable dossiers, in the browser.
Phone numbers and email addresses are masked as the file is read, and no server is involved.

---

## Purpose

District teams often struggle with inconsistent candidate forms and poorly formatted PDFs.  
This tool turns structured CSV data into consistently formatted, print-ready dossiers, one candidate per page.

You upload a structured CSV and get print-ready pages with one candidate each, consistent typography, and phone and email masking applied before anything is rendered.

The PDF comes from your browser's print dialogue, not from LaTeX. A server-side
LaTeX path exists in the repository but is not wired up; see below.

---

## Live Demo

Visit: [https://varnasr.github.io/CandidateDossier/](https://varnasr.github.io/CandidateDossier/)

---

## How to Use

1. Download the CSV template from the page. It has the heading row and one invented example to delete.
2. Fill in one row per candidate, and save the file as CSV UTF-8.
3. Upload the file. The page names any row it left out and any value to check.
4. Read the preview, then choose "Generate PDF".
5. Save as PDF from the browser's print dialogue.

Everything runs in the browser, so there is nothing to install.

---

## Repository Structure

```
.
├── index.html                  # the entire application (HTML/CSS/JS)
├── candidate_template.csv      # heading row and one invented example
├── sample_candidate_data.csv   # five invented example rows
├── scripts/
│   ├── check.mjs               # static checks, run by CI
│   └── fetch-tectonic.sh       # Netlify build command; opt-in, see below
├── netlify/functions/
│   └── compile.cjs             # server-side LaTeX compile, currently uncalled
├── sample_output.pdf          # what the sample file prints
├── main_template.tex           # LaTeX templates for the uncalled path
├── candidate_blocks.tex
├── overleaf_sample_project.zip
├── netlify.toml                # routes /api/compile to the function
└── .github/workflows/          # ci.yml (checks) and static.yml (Pages deploy)
```

---

## CSV Schema

The CSV must have these exact headers (18 fields):

```
preference,name,category,caste,age,gender,occupation,education,year_joined,phone,email,criminal_record,rationale,strengths,weaknesses,proposers,positions_held,elections_contested
```

### Field Descriptions:

| Field | Description | Example |
|-------|-------------|---------|
| preference | Priority order (1,2,3...) | 1 |
| name | Full candidate name | "Asha Udaharan" |
| category | Reservation category | General |
| caste | Caste/Community | "Example community" |
| age | Age in years | 45 |
| gender | Gender | Female |
| occupation | Current occupation | "School teacher" |
| education | Educational qualifications | "MA, BEd" |
| year_joined | Year joined party | 2008 |
| phone | Mobile number (will be masked) | 0000000001 |
| email | Email address (will be masked) | asha@example.com |
| criminal_record | Any criminal cases | "No cases declared" |
| rationale | Reason for candidacy | "Wants better primary schools in the ward" |
| strengths | Key strengths | "Known to parents in four wards" |
| weaknesses | Areas for improvement | "Has not contested before" |
| proposers | Supporting leaders | "Example block committee" |
| positions_held | Party/organizational positions | "Ward secretary (2015 to 2020)" |
| elections_contested | Electoral history | "None" |

A value that contains a comma needs quotation marks around it. A row with a
value too many or too few is left out of the preview and the PDF, and the page
names it.

---

## Privacy

* The phone column shows the last four digits only (`******0001`). A number with fewer than eight digits is hidden completely.
* The email column shows the first letter and the domain (`a***@example.com`).
* Indian mobile numbers and email addresses typed into any other column are masked in the same way.
* The file is read in the browser and is not sent anywhere or kept. Closing the page clears it.
* Caste, criminal record and the other columns are printed as written, so treat the PDF as confidential. Whoever prepares the list is responsible for the law that applies to it.

---

## Deployment Options

### Option 1: GitHub Pages (Recommended)
1. Fork the repository.
2. Go to Settings, then Pages, and set Source to "GitHub Actions". `.github/workflows/static.yml` publishes the site on every push to `main`.
3. The site is at `https://<your-account>.github.io/CandidateDossier/`.

### Option 2: Any Static Host
Copy `index.html` and `assets/` to any web server.

### Option 3: Local Use
Open `index.html` in a browser. It needs no internet connection.

---

## Browser Compatibility

Use a current version of Chrome, Edge, Firefox or Safari. The PDF was tested in
Chromium.

---

## Technical Notes

* The reader handles quoted fields, commas and line breaks inside quotation marks, and Windows line endings.
* Records are masked once, in `readRecords()`, before either the preview or the print window sees them.
* Candidates appear in order of preference in both places. A row without a number goes last.
* A blank criminal record prints as "Not stated".
* A dossier longer than one page continues on the next.

---

## Testing

```bash
node scripts/check.mjs
```

It needs no dependencies, network or browser, and CI runs it on every push and
pull request. It checks the page basics, that the shipped CSV files match the
column list, and that no field reaches the page unescaped. It also runs the CSV
reader from `index.html` on files with faults in them: extra and missing values,
an unclosed quotation mark, phone numbers and email addresses in every column,
and a blank criminal record.

## The server-side compile path is not wired up

`netlify/functions/compile.cjs` compiles a dossier with Tectonic and
`netlify.toml` routes `/api/compile` to it, but nothing in the application calls
it: `index.html` parses the CSV in the browser and produces the PDF through the
print dialogue. The `.tex` templates and the Overleaf zip belong to that same
unused path.

`npm run build` was downloading a 37 MB LaTeX engine from a third-party GitHub
release on every deploy to serve that endpoint, and would have failed the deploy
if the release were unavailable. That download is now opt-in: set
`BUILD_COMPILE_FUNCTION=1` in the Netlify environment to restore it. Nothing was
deleted, so wiring the front end to `/api/compile` later needs only that
variable.

If the function is wired up, note that it returns **HTTP 200 on failure**: when
the LaTeX does not compile it falls back to a near-empty document reading
"Compilation Fallback" and puts the real error in a base64
`X-Compile-Diagnostics` header. A front end that ignores that header gives the
user a successful-looking download of a blank dossier.

## Legal & Licensing

* **Code:** MIT License
* **Documentation:** CC BY-NC-SA 4.0
* **No warranties:** Provided "AS IS" without guarantees of suitability

---

## Troubleshooting

| Issue | Solution |
|-------|----------|
| File upload doesn't work | Check file is .csv format, not .xlsx or .pdf |
| Missing columns error | Add the columns the message names |
| A row was left out | Put quotation marks around any value that contains a comma |
| The PDF window does not open | Allow pop-ups for the page and try again |
| Letters cannot be read | Save the file again as CSV UTF-8 |

---

## Version history

* v1.0.0 (2025): CSV upload, preview, PDF through the print dialogue and masking.

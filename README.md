# Telos

**A CGPA and grade planner for ULAB students.** See where your CGPA is heading before
results come out (best, likely and worst case), what you need on every final to reach the
grade you want, what it takes to hit a goal CGPA, and what a retake would do.

Also: your exam routine in one tap. Type a course code, tap your section, and get dates,
rooms, faculty, a countdown, and how much time you have between exams.

Plain HTML, CSS and JavaScript. No backend, no login, no API keys.
Everything a student types stays in their own browser (localStorage).

Developed by [Aastha](https://github.com/aastha-droid).

## Updating the exam routine (before each exam season)

The site reads `data/exams.xlsx`, the exam-schedule Excel file the university emails out.

1. Open the repository on github.com and go to the `data` folder.
2. Click **Add file → Upload files** and drop in the new sheet, **renamed to `exams.xlsx`**
   (it replaces the old one).
3. Click **Commit changes**. GitHub Pages updates the site in a minute or two.

Midterm sheets work too, as long as they use the same grid layout
(a "Day / Time" header row, one column per time slot, cells like
`CSE 2203 / 0613-014-2203 - 3 - PD 208 - RWAIK`, and the "Faculty Members" list at the end).
Never publish a sheet with student names, IDs or seat plans.

## Folder structure

```
index.html       the page
css/style.css    the Greek "Olympus" theme
js/math.js       all grade / GPA / CGPA math (pure functions)
js/exams.js      reads the exam sheet, builds the routine and gaps
js/urms.js       reads text copied (or screenshotted) from URMS Result / Schedule pages
js/data.js       empty start, demo data, saving
js/app.js        the user interface
js/tests.js      87 tests (open test.html)
data/exams.xlsx  the current exam sheet
```

Helper libraries load from a CDN only when needed:
SheetJS (to read the .xlsx) and Tesseract.js (to read screenshots, on the device).

## Run it on your computer (PowerShell)

```powershell
cd D:\Telos-Web
py -m http.server 5600
```

Then open http://localhost:5600. (Opening `index.html` directly also works,
but the published exam sheet only loads through a server.)

## Publish on GitHub Pages

The repository is public, and Pages serves the `main` branch.
Settings → Pages → Source: *Deploy from a branch*, Branch: `main` / root.
The site lives at https://aastha-droid.github.io/telos/.

## Privacy

- Telos never asks for a URMS password. Students copy or screenshot their own pages,
  and the text is read in their browser. Nothing is uploaded.
- The demo data is a sample student with sample marks.

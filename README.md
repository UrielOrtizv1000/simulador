# Simulador

A browser-based simulator for university exams used as a personal study tool. The repository is intentionally subject-agnostic: its question bank can be replaced whenever a different course or exam needs to be practiced.

The project is a static web application built with HTML, CSS, and JavaScript. It runs without frameworks, package installation, or a build step.

## Current exam

The current edition covers **Programación de Dispositivos Móviles** (Flutter): the syllabus announced for the final exam and the course practices (Formulario de Registro, TechLoan, nexasoft_incidencias and the SQLite task manager).

It contains **74 questions across nine topics**:

1. Dart and Flutter widgets
2. Asynchronous programming: Future, async/await and Stream
3. Widget lifecycle and state management
4. Architecture and separation of responsibilities
5. Local persistence: SharedPreferences and SQLite
6. REST APIs, HTTP and JSON serialization
7. Flutter, Node.js, Express, MySQL and CORS
8. Errors, concurrency, transactions and data integrity
9. Sensors, testing and version control

The bank has 48 multiple-choice, 16 true-or-false and 10 matching questions, mirroring the real exam formats. The timer is **120 minutes**, as in the real exam (20 questions), so the bank allows several practice rounds. The validator checks that each of the 13 syllabus items has at least four questions.

> The active subject changes over time. This README describes the simulator as a reusable project and documents the exam currently loaded in `js/preguntas.js`.

## Question types

- Multiple choice
- True or false
- Matching with dropdown lists
- Diagram completion
- Open questions with a model answer and self-assessment

## Features

- 120-minute timer
- Immediate feedback after each answer
- Question map with free navigation
- Results dashboard: donut of correct/partial/incorrect/blank, score by topic against a 70 % target, time per question, and attempt history (stored in the browser's localStorage)
- Final score and breakdown by topic
- Retry mode containing only missed questions
- Randomized question and option order
- Responsive light and dark interface

## Running locally

No installation is required. Open `index.html` directly in a browser.

A local static server can also be used:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080`.

The simulator uses system fonts and charts drawn as inline SVG, so it works fully offline.

## Project structure

```text
simulador/
├── index.html          # Start, exam, and results screens
├── css/
│   └── estilos.css     # Existing visual design and responsive layout
├── js/
│   ├── preguntas.js    # Active topics and question bank
│   └── app.js          # Rendering, grading, timer, and retry logic
├── .github/
│   └── workflows/
│       └── deploy.yml  # GitHub Pages deployment
└── README.md
```

The question content is isolated in `js/preguntas.js`. Replacing an exam does not require changing the interface or grading engine as long as the existing question schemas are used.

## Updating the current exam

Each question must have:

- a unique `id`;
- a valid `topic` from `TOPICS`;
- a supported `type`;
- a prompt and its answer or model answer;
- feedback explaining the answer;
- a `source` object identifying the source file and section.

Supported types are `mc`, `vf`, `vf_group`, `fill`, `fill_group`, `match`, `connect`, `diagram`, and `open`.

When changing subjects:

1. Replace `TOPICS` and `QUESTION_BANK` in `js/preguntas.js`.
2. Keep every question grounded in the selected study material.
3. Update the **Current exam** section of this README.
4. Update the textual exam description and static totals in `index.html`.
5. Do not alter `css/estilos.css` unless a separate visual change is explicitly requested.

## Privacy and storage

The application has no backend, accounts, analytics, or remote data storage. Exam progress exists only in browser memory and is lost when the page is reloaded.

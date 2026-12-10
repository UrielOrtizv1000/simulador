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

- Two exams from the same bank: a 20-question mock exam (two questions per topic plus two random ones, like the real final) and the full 74-question bank
- 120-minute timer, with the exam ending automatically at zero
- Multiple choice, true/false and column-matching questions; options are shuffled on every attempt
- Immediate feedback after each answer, questions can be flagged for review
- Question map with free navigation
- Results with score ring, accuracy by topic, topic radar, time per question and attempt history (stored in the browser's localStorage)

## Running locally

A static server is required because the page loads scripts from several files:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080`. Everything is served from the repository (React is vendored in `vendor/`), so it works on GitHub Pages without any other service. Only the Hanken Grotesk font is loaded from Google Fonts and falls back to the system font if unavailable.

## Project structure

```text
simulador/
├── index.html          # Design (templates + logic) and wiring to the question bank
├── support.js          # Runtime for the design's <x-dc> templates (unmodified)
├── vendor/             # React 18.3.1 UMD builds, so no CDN is needed
├── js/
│   └── preguntas.js    # Active topics and question bank
├── tests/
│   └── validate-question-bank.js
├── .github/
│   └── workflows/
│       └── deploy.yml  # GitHub Pages deployment
└── README.md
```

The visual design comes from the "Plataforma de exámenes con gráficos" project and lives in `index.html`. `support.js` is its generated runtime and must not be edited by hand. The question content is isolated in `js/preguntas.js`.

## Updating the current exam

Each question must have:

- a unique `id`;
- a valid `topic` from `TOPICS`;
- a supported type: `mc`, `vf` or `match` (the only ones the interface renders);
- a prompt and its answer;
- feedback explaining the answer;
- a `source` object identifying the source file and section.

When the bank changes, bump the `?v=` query string on `js/preguntas.js` in `index.html` and the matching key in `tests/validate-question-bank.js`, then run `node tests/validate-question-bank.js`. The validator also checks that each of the 13 syllabus items keeps at least four questions.

## Privacy and storage

The application has no backend, accounts, analytics, or remote data storage. Exam progress exists only in browser memory and is lost when the page is reloaded.

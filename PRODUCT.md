# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Static HTML, CSS and vanilla JavaScript, deployed by GitHub Pages. No build step. Any dependency is acceptable only if it is vendored in the repo and keeps the site fully on GitHub Pages (no second service).

## Users
University students practising before an exam, on a laptop or phone, usually in one focused sitting.

## Product Purpose
Practise a course's question bank under exam conditions (timer, shuffled order), get immediate feedback per question, and see which topics need more work. Success: the student knows what to study next and improves across attempts.

## Positioning
A subject-agnostic simulator: swapping the question bank turns it into the practice tool for any course, with no server or account.

## Operating Context
The bank lives in `js/preguntas.js`; each exam is one timed run. Progress can be kept in the browser (localStorage) since there is no backend.

## Capabilities and Constraints
Question types: mc, vf, vf_group, fill, fill_group, match, connect, diagram, open. Per-question feedback, question map, results with breakdown by topic, retry of missed questions. Requested charts: result by topic, attempt history, time per question, correct/incorrect/blank donut. Must stay dependency-light, offline-capable apart from web fonts, and deployable on GitHub Pages.

## Brand Commitments
Footer link to the repo and the "Desarrollado por V1000" credit; university name on the start screen. Spanish-language UI.

## Evidence on Hand
Current banks and screens in the repo; no external brand assets.

## Product Principles
1. Feedback speed over decoration: the student should never wait or hunt.
2. The bank is replaceable; the interface must not depend on a subject.
3. Honest data: charts show what was measured, nothing inferred.
4. Works with only static hosting.

## Accessibility & Inclusion
Keyboard operable, readable contrast in light and dark, reduced-motion respected; charts must not rely on color alone.

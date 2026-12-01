# edubag-userscripts

Tampermonkey userscripts for the web tools a course runs on. *edubag* is short for education bag; it also stands for Brightspace, Albert and Gradescope. The companion Python package is [python-edubag](https://github.com/nyumathclinic/python-edubag).

## Install

1. Install [Tampermonkey](https://www.tampermonkey.net/).
2. For each script you want, create a new script in Tampermonkey and paste in the `.user.js` file.

## Scripts

### [Gradescope](gradescope/README.md)

- [**Rubric Import/Export**](gradescope/README.md#rubric-importexport) (`gradescope/rubric-import.user.js`): import a question's rubric, or every rubric in an assignment, from a JSON file, and export it back out.
- [**Bubble Sheet Answer Key**](gradescope/README.md#bubble-sheet-answer-key) (`gradescope/bubble-sheet-key.user.js`): fill in a bubble sheet assignment's answer key from a CSV file, and export it back out.

### [Brightspace](brightspace/README.md)

- [**Enter Grades Helpers**](brightspace/README.md#enter-grades-helpers) (`brightspace/enter-grades.user.js`): on a grade item's Enter Grades page, set blank grades to zero with a comment, and give kudos to students at full marks.
- [**Pre-Survey Grader**](brightspace/README.md#pre-survey-grader) (`brightspace/quiz-presurvey.user.js`): on a quiz's Grade page, give every attempt full points and a standard comment on one open-ended question, then publish to all users.

### [Starfish](starfish/README.md)

- [**Progress Survey Filler**](starfish/README.md#progress-survey-filler) (`starfish/progress-survey.user.js`): fill in a progress survey (each student's progress checkbox and comment) from a CSV file keyed by username.

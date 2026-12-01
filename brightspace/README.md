# Brightspace userscripts

- [**Enter Grades Helpers**](#enter-grades-helpers) (`enter-grades.user.js`): on a grade item's Enter Grades page, set blank grades to zero with a comment, and give kudos to students at full marks.
- [**Pre-Survey Grader**](#pre-survey-grader) (`quiz-presurvey.user.js`): on a quiz's Grade page, give every attempt full points and a standard comment on one open-ended question, then publish to all users.

To install, see the [top-level README](../README.md#install).

## Enter Grades Helpers

### Use

Open a numeric grade item's Enter Grades page (the URL contains `grade_item_edit.d2l`). The grid's action bar (Set Grades, Clear Grades, ...) gains two buttons; on a narrow window they may be under **More Actions**.

- **Set Blanks to Zero**: selects every student whose grade is blank, except exempt students, and lists them. Edit the comment (default "Not submitted"; leave it empty for none), then click Save. Each one gets a grade of 0 and the comment, added before any feedback already there.
- **Give Kudos**: selects every student whose grade is at or above the maximum and lists them. Save adds a congratulatory remark, picked at random for each student, before any feedback already there. The grade is unchanged. Students who already have one of the remarks are skipped, so running it again is harmless. The remarks are the `KUDOS` list at the top of the script.

Before saving, each student's grade is read back from Brightspace. A student is skipped, with the reason shown, if the page was out of date: a "blank" student who already has a saved grade, or a full-marks student whose saved grade is lower.

### Caveats

- **Saving is immediate.** The script saves through Brightspace's grades API (the same one its own tools use, with your login), one student at a time, then reloads the page. Unsaved edits on the page are lost; save them first.
- Only the students shown on the page are included. If the grid is paged, set Results Per Page high enough to show everyone.
- Private feedback is kept as it is.
- If a request fails, the script stops and lists who was done. There is no undo.
- If your role isn't allowed to use the API, the first save fails with a 403 and nothing is changed.

## Pre-Survey Grader

For a quiz with one manually graded, open-ended question (by default **Questions / Takeaways**) that every respondent gets full credit for.

### Use

Open the quiz's Grade page (the URL contains `/quizzing/admin/mark/`). A **Grade pre-survey…** button appears in the bottom-right corner. Click it, check the question name, points (default 2) and feedback, and click Start. The script then clicks through Brightspace's own pages, the way you would, and reports each step in a panel:

1. Opens the **Questions** tab and chooses **Update all attempts**.
2. Opens the question whose name contains the one you gave.
3. Chooses **Give to all attempts**, sets the points and the feedback, clicks **Save**, and confirms with **Yes**.
4. Clicks **Go Back to Questions**, opens the **Users** tab, checks **Select all rows**, and clicks **Publish**.

Click Cancel at any time to stop; nothing further is clicked. If a step can't find what it needs, the run stops there and says so; the steps before it are done.

If the feedback can't be filled in automatically, the run pauses on the question page with the points set and the feedback copied to the clipboard. Paste it into the feedback box and click Continue.

### Caveats

- **Saving and publishing are real.** Save gives every attempt the points and feedback; Publish releases grades to students.
- Only the users shown on the Users tab are selected. If it is paged, set it to show everyone first.
- The question is matched by its name appearing in a link on the Questions tab, so pick a name no other question contains.
- The run keeps its place in this browser tab only. Don't navigate elsewhere in the tab while it runs.
- If Brightspace opens the question in a pop-up window or frame, the script can't reach it and stops.

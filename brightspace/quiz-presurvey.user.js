// ==UserScript==
// @name         Brightspace Pre-Survey Grader
// @namespace    https://github.com/nyumathclinic/edubag-userscripts
// @version      0.1.0
// @description  On a quiz's Grade page: give every attempt full points and a standard comment on one open-ended question, then publish to all users.
// @author       Matthew Leingang
// @match        https://*/d2l/lms/quizzing/admin/*
// @run-at       document-idle
// @noframes
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // The run clicks through Brightspace's own quiz grading pages, the way a
  // person would:
  //
  //   Questions tab → Update all attempts → the question → Give to all
  //   attempts: points and feedback → Save → Yes →
  //   Go Back to Questions → Users tab → Select all rows → Publish
  //
  // Each click may load a new page, so the run keeps its place in
  // sessionStorage (this tab only) and carries on when the next page loads.
  // Elements are found by name and label: Brightspace's z_* ids change.

  const DEFAULTS = {
    question: 'Questions / Takeaways',
    points: 2,
    feedback: 'Thank you for your questions. Please feel free to follow up in office hours or on EdSTEM if you are still confused after class.',
  };

  const STATE_KEY = 'edubag.quizPresurvey';
  const TIMEOUT_MS = 10000;
  // A step that has run this many times without moving on has gone wrong.
  const MAX_TRIES = 5;

  // How long to wait after a click before deciding it did not load a page.
  const RERUN_MS = 3000;

  const params = new URLSearchParams(location.search);
  let leaving = false;
  addEventListener('beforeunload', () => { leaving = true; });

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  const load = () => JSON.parse(sessionStorage.getItem(STATE_KEY) ?? 'null');
  const save = (state) => sessionStorage.setItem(STATE_KEY, JSON.stringify(state));
  const clear = () => sessionStorage.removeItem(STATE_KEY);

  // Move to the next step; the clicks that follow may load a new page.
  function advance(state, step) {
    state.step = step;
    state.tries = 0;
    save(state);
  }

  // ---------------------------------------------------------------------------
  // DOM helpers
  // ---------------------------------------------------------------------------

  // Every element, including those inside open shadow roots, where
  // Brightspace's web components keep their tabs and buttons.
  function* deepElements(root = document) {
    for (const el of root.querySelectorAll('*')) {
      yield el;
      if (el.shadowRoot) yield* deepElements(el.shadowRoot);
    }
  }

  const norm = (s) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const visible = (el) => el.getClientRects().length > 0;

  function deepFind(selector, text, { exact = true } = {}) {
    const want = norm(text);
    for (const el of deepElements()) {
      if (!el.matches(selector)) continue;
      const have = norm(el.textContent || el.getAttribute('text'));
      if ((exact ? have === want : have.includes(want)) && visible(el)) return el;
    }
    return null;
  }

  // A tab, link or button whose text is exactly `text`.
  const findTab = (text) => deepFind('.d2l-tab-text, [role=tab], d2l-tab, a', text);
  const findButton = (text) => deepFind('d2l-button, d2l-button-subtle, button, input[type=submit], input[type=button]', text)
    ?? [...document.querySelectorAll('input[type=submit], input[type=button]')].find((b) => norm(b.value) === norm(text));

  // The radio whose label is `text`.
  function findRadio(name, text) {
    return [...document.querySelectorAll(`input[type=radio][name="${name}"]`)]
      .find((r) => norm(document.querySelector(`label[for="${r.id}"]`)?.textContent) === norm(text));
  }

  function waitFor(fn, what, timeout = TIMEOUT_MS) {
    return new Promise((resolve, reject) => {
      const start = Date.now();
      const tick = () => {
        let found;
        try {
          found = fn();
        } catch (e) {
          reject(e);
          return;
        }
        if (found) resolve(found);
        else if (Date.now() - start > timeout) reject(new Error(`could not find ${what}`));
        else setTimeout(tick, 200);
      };
      tick();
    });
  }

  // ---------------------------------------------------------------------------
  // Filling in the question's grade
  // ---------------------------------------------------------------------------

  function setNumber(input, value) {
    input.value = value;
    const hidden = input.dataset.hiddenId && document.getElementById(input.dataset.hiddenId);
    if (hidden) hidden.value = String(value);
    for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, { bubbles: true, composed: true }));
  }

  // The feedback box is Brightspace's HTML editor, which runs on TinyMCE.
  // Returns true if the feedback was set and reads back.
  async function setFeedback(text) {
    const html = `<p>${text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)}</p>`;
    let editors;
    try {
      editors = await waitFor(() => {
        const list = window.tinymce?.get?.() ?? window.tinymce?.editors;
        const ready = [...(list ?? [])].filter((e) => e.initialized !== false && e.getBody?.());
        return ready.length ? ready : null;
      }, 'the feedback editor');
    } catch {
      return false;
    }
    if (editors.length !== 1) return false;
    const [editor] = editors;
    editor.setContent(html);
    editor.save?.();
    editor.fire?.('change');
    editor.fire?.('input');
    return norm(editor.getContent({ format: 'text' })).includes(norm(text));
  }

  // Save, then Yes when Brightspace asks to confirm giving the points to
  // every attempt.
  async function saveAndConfirm(state, panel) {
    const saveButton = findButton('Save');
    if (!saveButton) throw new Error('could not find the Save button');
    panel.say(`Saving ${state.points} points and the feedback for all attempts…`);
    saveButton.click();
    const yes = await waitFor(() => findButton('Yes'), 'the Yes button to confirm giving points to all attempts');
    advance(state, 'users');
    yes.click();
  }

  function stop(panel, e) {
    clear();
    panel.finish(`Stopped: ${e.message}.\nNothing more will be clicked; everything before this step is done.`);
  }

  // ---------------------------------------------------------------------------
  // Steps
  // ---------------------------------------------------------------------------

  // Each step works out where it is from the page, so it can run again
  // after a reload. It returns a message for the panel.
  const STEPS = {
    // Questions tab → Update all attempts → click the question.
    async questions(state, panel) {
      if (!document.querySelector('input[type=radio][name="RAD_GradingType"]')) {
        panel.say('Opening the Questions tab…');
        (await waitFor(() => findTab('Questions'), 'the Questions tab')).click();
        return;
      }
      const all = findRadio('RAD_GradingType', 'Update all attempts');
      if (!all) throw new Error('could not find "Update all attempts"');
      if (!all.checked) {
        // This may reload the page; either way the step runs again.
        panel.say('Choosing "Update all attempts"…');
        all.click();
        return;
      }
      const link = await waitFor(
        () => [...document.querySelectorAll('a')].find((a) => visible(a) && norm(a.textContent).includes(norm(state.question))),
        `a question called "${state.question}"`,
      );
      panel.say(`Opening "${link.textContent.trim()}"…`);
      advance(state, 'grade');
      link.click();
    },

    // Give to all attempts: points and feedback, then Save.
    async grade(state, panel) {
      const give = await waitFor(() => findRadio('gType', 'Give to all attempts'), '"Give to all attempts"');
      if (!give.checked) give.click();
      const points = give.closest('div.dfs_c_f')?.querySelector('d2l-input-number')
        ?? give.parentElement?.parentElement?.querySelector('d2l-input-number');
      if (!points) throw new Error('could not find the points box next to "Give to all attempts"');
      setNumber(points, state.points);

      panel.say('Setting the feedback…');
      if (!(await setFeedback(state.feedback))) {
        // Leave the page as it is: the user pastes the feedback and goes on.
        await navigator.clipboard?.writeText(state.feedback).catch(() => {});
        state.paused = true;
        save(state);
        panel.say(`Points are set to ${state.points}, but the feedback could not be filled in.\n`
          + 'Paste it into the feedback box (it should be on your clipboard), then click Continue.');
        panel.pause(async () => {
          state.paused = false;
          save(state);
          try {
            await saveAndConfirm(state, panel);
          } catch (e) {
            stop(panel, e);
          }
        });
        return 'paused';
      }

      await saveAndConfirm(state, panel);
    },

    // Go Back to Questions → Users tab → Select all rows → Publish.
    async users(state, panel) {
      // After saving, Brightspace stays on the question page.
      if (document.querySelector('input[type=radio][name="gType"]')) {
        const back = findButton('Go Back to Questions') ?? findTab('Go Back to Questions');
        if (!back) throw new Error('still on the question page and could not find "Go Back to Questions"');
        panel.say('Saved. Going back to the questions…');
        back.click();
        return;
      }
      const selectAll = document.querySelector('input[type=checkbox][aria-label="Select all rows"]');
      const publish = findButton('Publish');
      if (!selectAll || !publish) {
        panel.say('Opening the Users tab…');
        (await waitFor(() => findTab('Users'), 'the Users tab')).click();
        return;
      }
      if (!selectAll.checked) selectAll.click();
      const rows = [...document.querySelectorAll('input[type=checkbox]')]
        .filter((c) => c !== selectAll && c.closest('tr') && c.checked);
      panel.say(`Publishing ${rows.length} user(s)…`);
      advance(state, 'done');
      publish.click();
    },
  };

  async function run(panel) {
    const state = load();
    if (!state) return;
    if (state.paused) {
      panel.say('Paused. Reload the page to keep going, or Cancel.');
      return;
    }
    if (state.step === 'done') {
      clear();
      panel.finish('Done. Published for all users on the Users tab. Check that the grades show as published.');
      return;
    }
    const step = STEPS[state.step];
    if (!step) {
      clear();
      return;
    }
    state.tries = (state.tries ?? 0) + 1;
    save(state);
    if (state.tries > MAX_TRIES) {
      clear();
      panel.finish(`Stopped: the "${state.step}" step ran ${MAX_TRIES} times without getting anywhere.`);
      return;
    }
    try {
      const result = await step(state, panel);
      // The step's last click may not load a new page; if it doesn't, run
      // again here. Once the page starts to unload, leave it to the next one.
      if (result !== 'paused') setTimeout(() => !leaving && load() && run(panel), RERUN_MS);
    } catch (e) {
      stop(panel, e);
    }
  }

  // ---------------------------------------------------------------------------
  // UI
  // ---------------------------------------------------------------------------

  // In a shadow root so Brightspace's stylesheet does not reach it.
  function shadowHost(html) {
    const host = document.createElement('div');
    host.attachShadow({ mode: 'open' }).innerHTML = html;
    document.body.append(host);
    return host;
  }

  const BOX = 'position:fixed;right:16px;bottom:16px;z-index:100000;font:14px/1.4 sans-serif';

  // The status panel shown while a run is under way.
  function makePanel() {
    const host = shadowHost(`
      <div style="${BOX};width:360px;background:#fff;border:1px solid #999;border-radius:6px;padding:12px;box-shadow:0 2px 8px rgba(0,0,0,.2)">
        <strong>Pre-survey grader</strong>
        <pre data-role="status" style="white-space:pre-wrap;max-height:240px;overflow:auto;margin:8px 0;font:12px/1.4 sans-serif"></pre>
        <div style="text-align:right">
          <button type="button" data-role="continue" hidden>Continue</button>
          <button type="button" data-role="cancel">Cancel</button>
        </div>
      </div>`);
    const root = host.shadowRoot;
    const status = root.querySelector('[data-role=status]');
    const cancel = root.querySelector('[data-role=cancel]');
    const cont = root.querySelector('[data-role=continue]');
    cancel.addEventListener('click', () => {
      clear();
      host.remove();
    });
    return {
      say(line) {
        status.textContent += `${line}\n`;
        status.scrollTop = status.scrollHeight;
      },
      pause(onContinue) {
        cont.hidden = false;
        cont.addEventListener('click', () => {
          cont.hidden = true;
          onContinue();
        }, { once: true });
      },
      finish(line) {
        this.say(line);
        cont.hidden = true;
        cancel.textContent = 'Close';
      },
    };
  }

  function openStartDialog() {
    const host = shadowHost(`
      <dialog style="max-width:520px;width:90vw;padding:16px;border:1px solid #999;border-radius:6px;font:14px/1.4 sans-serif">
        <h3 style="margin:0 0 12px">Grade the pre-survey</h3>
        <p style="margin:0 0 12px">Gives every attempt the points and feedback below on one question,
          saves, then publishes to every user on the Users tab. Each step is shown as it happens.</p>
        <label style="display:block;margin-bottom:8px">Question
          <input type="text" data-role="question" style="width:100%;box-sizing:border-box">
        </label>
        <label style="display:block;margin-bottom:8px">Points
          <input type="number" data-role="points" min="0" step="any" style="width:6em">
        </label>
        <label style="display:block;margin-bottom:8px">Feedback
          <textarea data-role="feedback" rows="4" style="width:100%;box-sizing:border-box"></textarea>
        </label>
        <div style="text-align:right">
          <button type="button" data-role="cancel">Cancel</button>
          <button type="button" data-role="start">Start</button>
        </div>
      </dialog>`);
    const dialog = host.shadowRoot.querySelector('dialog');
    const field = (role) => dialog.querySelector(`[data-role=${role}]`);
    field('question').value = DEFAULTS.question;
    field('points').value = DEFAULTS.points;
    field('feedback').value = DEFAULTS.feedback;

    field('cancel').addEventListener('click', () => dialog.close());
    field('start').addEventListener('click', () => {
      const question = field('question').value.trim();
      const points = Number(field('points').value);
      const feedback = field('feedback').value.trim();
      if (!question || field('points').value === '' || !(points >= 0) || !feedback) {
        alert('Fill in the question, a number of points, and the feedback.');
        return;
      }
      save({ step: 'questions', tries: 0, question, points, feedback, ou: params.get('ou'), qi: params.get('qi') });
      dialog.close();
      startButton?.remove();
      run(makePanel());
    });
    dialog.addEventListener('close', () => host.remove());
    dialog.showModal();
  }

  let startButton = null;

  const state = load();
  if (state && (!state.ou || !params.get('ou') || state.ou === params.get('ou'))) {
    run(makePanel());
  } else if (location.pathname.includes('/quizzing/admin/mark/') && params.get('qi')) {
    if (state) clear();
    startButton = shadowHost(`<button type="button" style="${BOX};padding:8px 12px">Grade pre-survey…</button>`);
    startButton.shadowRoot.querySelector('button').addEventListener('click', openStartDialog);
  }
})();

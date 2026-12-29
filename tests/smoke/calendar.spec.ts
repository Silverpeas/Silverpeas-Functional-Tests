import type { ConsoleMessage, Page } from '@playwright/test';
import { expect, test } from '../../support/fixtures';
import { CalendarPage } from '../../support/pages/calendar-page';

/**
 * Smoke check of the calendar widget, which is built on top of FullCalendar and moment.
 *
 * Opening the personal calendar must initialise FullCalendar and render a view without any uncaught
 * JavaScript error nor any jQuery Migrate warning, including after a resize of the window (on which
 * FullCalendar re-renders through its window-resize handler). It guards the upgrades of FullCalendar
 * and of moment against a silent breakage of the calendar in the browser.
 *
 * Only the faults imputable to the JavaScript stack of the calendar are checked: the unrelated
 * console noise of the shared test environment (the IM chat WebSocket, an incidental 404...) is
 * ignored on purpose, so that the test guards the calendar and not the whole platform.
 */
test.describe('Calendar rendering', { tag: '@smoke' }, () => {
  // the personal calendar of any user exercises FullCalendar; the administrator exists in every
  // environment, so the check doesn't depend on the tested dataset
  test.use({ signedInAs: 'admin' });

  test('the personal calendar renders with FullCalendar and moment, without any JS error',
    async ({ page }) => {
      const watch = watchJs(page);

      const userId = await currentUserId(page);
      const calendar = await CalendarPage.openPersonal(page, userId);

      // FullCalendar has initialised and rendered its view
      const view = calendar.content.locator('.fc-view');
      await expect(view).toBeVisible();

      // resizing the window triggers FullCalendar's window-resize handler (bound with .on('resize'))
      await page.setViewportSize({ width: 1024, height: 720 });
      await expect(view).toBeVisible();

      expect(watch.migrateWarnings(), 'jQuery Migrate warnings').toEqual([]);
      expect(watch.calendarFaults(), 'JavaScript faults from the calendar stack').toEqual([]);
    });
});

/** Fault in the JavaScript stack of the calendar: a reference to one of its libraries, or a
 * typical uncaught-error wording (a broken FullCalendar/moment raises one of these). */
const CALENDAR_STACK = /fullcalendar|moment|jquery|jqmigrate|\.?fc-/i;
const JS_FAULT =
  /is not a function|is not defined|cannot read propert|(undefined|null) is not|unexpected token|(syntax|type|reference)error/i;

/** Watches the page for errors (uncaught exceptions and console errors) and jQuery Migrate
 * warnings, keeping only the ones imputable to the calendar JavaScript stack. */
function watchJs(page: Page) {
  const errors: string[] = [];
  const warnings: string[] = [];
  page.on('pageerror', (error: Error) => errors.push(error.message));
  page.on('console', (message: ConsoleMessage) => {
    const text = message.text();
    if (message.type() === 'error') {
      errors.push(text);
    } else if (message.type() === 'warning') {
      warnings.push(text);
    }
  });
  return {
    migrateWarnings: () =>
      [...warnings, ...errors].filter(text => text.includes('JQMIGRATE')),
    calendarFaults: () =>
      errors.filter(text => CALENDAR_STACK.test(text) || JS_FAULT.test(text)),
  };
}

/** The identifier of the user signed in the given page, as given by the profile web service. */
async function currentUserId(page: Page): Promise<string> {
  const response = await page.request.get('/silverpeas/services/profile/users/me');
  expect(response.ok()).toBeTruthy();
  return (await response.json()).id;
}

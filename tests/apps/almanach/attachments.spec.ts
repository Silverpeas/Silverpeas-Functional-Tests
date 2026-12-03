import type { Page } from '@playwright/test';
import { expect, test } from '../../../support/fixtures';
import { AttachmentPane } from '../../../support/pages/attachment-pane';
import { CalendarPage } from '../../../support/pages/calendar-page';

/** The Almanach instance "Agenda Partagé" of the Espace Collaboratif. */
const ALMANACH = 'almanach3';

function textFile(name: string, content: string) {
  return { name, mimeType: 'text/plain', content };
}

test.describe('Files attached to an event', () => {

  test('a publisher manages the files attached to an event of a shared calendar that a reader can download',
    async ({ publisherPage, page, uniqueName }) => {
      const calendar = await CalendarPage.openShared(publisherPage, ALMANACH);
      const eventPage = await calendar.createEventAndOpenIt(uniqueName('Evènement'));
      const pane = new AttachmentPane(publisherPage, calendar.content);
      const agenda = await pane.add(textFile('ordre-du-jour.txt', 'Ordre du jour'), 'Ordre du jour');
      const toDelete = await pane.add(textFile('brouillon.txt', 'Brouillon'));

      await agenda.reserve();
      await agenda.release(true);
      await agenda.update({ title: 'Ordre du jour définitif' });
      await expect(agenda.title()).toHaveText('Ordre du jour définitif');
      await toDelete.delete();
      await expect.poll(() => pane.fileNames()).toEqual(['ordre-du-jour.txt']);

      // a reader consults the event
      await page.goto(eventPage);
      const readerPane = new AttachmentPane(page);
      await expect(readerPane.files).toHaveCount(1);
      await expect(readerPane.addLink).toHaveCount(0);
      expect(await readerPane.file('ordre-du-jour.txt').operations()).not.toContain('Réserver');
      expect(await readerPane.file('ordre-du-jour.txt').content()).toBe('Ordre du jour');
    });

  test('a user manages the files attached to an event of their personal calendar',
    async ({ page, uniqueName }) => {
      const userId = await currentUserId(page);
      const calendar = await CalendarPage.openPersonal(page, userId);
      await calendar.createEventAndOpenIt(uniqueName('Rendez-vous'));
      const pane = new AttachmentPane(page, calendar.content);
      const file = await pane.add(textFile('notes.txt', 'Notes'));
      await pane.add(textFile('annexe.txt', 'Annexe'));
      expect(await file.operations()).toEqual(expect.arrayContaining(['Réserver', 'Modifier', 'Supprimer']));

      await file.reserve();
      await file.release(false);
      await expect.poll(async () => (await pane.fileNames()).sort()).toEqual(['annexe.txt', 'notes.txt']);
      const [first, second] = await pane.fileNames();
      await pane.moveAbove(pane.file(second), pane.file(first));
      await expect.poll(() => pane.fileNames()).toEqual([second, first]);
      await file.delete();
    });
});

/** The identifier of the user signed in the given page, as given by the profile web service. */
async function currentUserId(page: Page): Promise<string> {
  const response = await page.request.get('/silverpeas/services/profile/users/me');
  expect(response.ok()).toBeTruthy();
  return (await response.json()).id;
}

import { expect, test } from '../../../support/fixtures';
import { AttachmentPane } from '../../../support/pages/attachment-pane';
import { KmeliaPage, PublicationPage } from '../../../support/pages/kmelia-page';

/** The Kmelia instance "Documentation" of the Espace Collaboratif, with the draft mode enabled. */
const KMELIA = 'kmelia1';

function textFile(name: string, content: string) {
  return { name, mimeType: 'text/plain', content };
}

test.describe('Files attached to a publication in Kmelia', () => {

  test('a publisher attaches files to a publication that a reader can download but not manage',
    async ({ publisherPage, page, uniqueName }) => {
      const kmelia = new KmeliaPage(publisherPage, KMELIA);
      await kmelia.goto();
      const publication = await kmelia.createPublication({ name: uniqueName('Pièces jointes') });
      const pane = new AttachmentPane(publisherPage);
      await pane.add(textFile('compte-rendu.txt', 'Compte rendu'), 'Compte rendu de réunion');
      await pane.add(textFile('annexe.txt', 'Annexe'));
      expect((await pane.fileNames()).sort()).toEqual(['annexe.txt', 'compte-rendu.txt']);
      expect(await pane.file('annexe.txt').operations()).toEqual(
        expect.arrayContaining(['Réserver', 'Modifier', 'Supprimer']));
      await publication.publishDraft();

      const readerView = await PublicationPage.openByPermalink(page, publication.id());
      const readerPane = new AttachmentPane(page, page.frameLocator('#MyMain'));
      await expect(readerView.title).toBeVisible();
      await expect(readerPane.files).toHaveCount(2);
      await expect(readerPane.file('compte-rendu.txt').title()).toHaveText('Compte rendu de réunion');
      await expect(readerPane.addLink).toHaveCount(0);
      expect(await readerPane.file('annexe.txt').operations()).not.toContain('Réserver');
      expect(await readerPane.file('annexe.txt').content()).toBe('Annexe');
    });

  test('a publisher modifies the title, the description and the content of an attached file',
    async ({ publisherPage, uniqueName }) => {
      const kmelia = new KmeliaPage(publisherPage, KMELIA);
      await kmelia.goto();
      await kmelia.createPublication({ name: uniqueName('Modification PJ') });
      const pane = new AttachmentPane(publisherPage);
      const file = await pane.add(textFile('budget.txt', 'Budget v1'));

      await file.update({ title: 'Budget prévisionnel', description: 'Version révisée', content: 'Budget v2' });

      await expect(file.title()).toHaveText('Budget prévisionnel');
      expect(await file.content()).toBe('Budget v2');
    });

  test('a reserved file is locked for the others until its release keeping the modifications',
    async ({ publisherPage, writerPage, accounts, uniqueName }) => {
      const kmelia = new KmeliaPage(publisherPage, KMELIA);
      await kmelia.goto();
      const publication = await kmelia.createPublication({ name: uniqueName('Réservation PJ') });
      const pane = new AttachmentPane(publisherPage);
      const file = await pane.add(textFile('planning.txt', 'Planning'));
      await publication.publishDraft();

      await file.reserve();
      await expect(file.reservation).toContainText(`Réservé par ${accounts.publisher.fullName}`);
      expect(await file.operations()).toEqual(expect.arrayContaining(['Libérer']));
      expect(await file.operations()).not.toContain('Réserver');

      // another contributor sees the file reserved and can't reserve it
      await PublicationPage.openByPermalink(writerPage, publication.id());
      const writerPane = new AttachmentPane(writerPage, writerPage.frameLocator('#MyMain'));
      await expect(writerPane.file('planning.txt').reservation)
        .toContainText(`Réservé par ${accounts.publisher.fullName}`);
      expect(await writerPane.file('planning.txt').operations()).not.toContain('Réserver');

      await file.release(true);
      await publisherPage.reload();
      await expect(file.reservation).toBeHidden();
      expect(await file.operations()).toContain('Réserver');
      expect(await file.content()).toBe('Planning');
    });

  test('a reserved file is released when its modifications are abandoned',
    async ({ publisherPage, uniqueName }) => {
      const kmelia = new KmeliaPage(publisherPage, KMELIA);
      await kmelia.goto();
      await kmelia.createPublication({ name: uniqueName('Abandon PJ') });
      const pane = new AttachmentPane(publisherPage);
      const file = await pane.add(textFile('contrat.txt', 'Contrat'));

      await file.reserve();
      await file.release(false);

      await publisherPage.reload();
      await expect(file.reservation).toBeHidden();
      expect(await file.operations()).toContain('Réserver');
      expect(await file.content()).toBe('Contrat');
    });

  test('a file updated with a new content while reserved is released with the new content',
    async ({ publisherPage, uniqueName }) => {
      const kmelia = new KmeliaPage(publisherPage, KMELIA);
      await kmelia.goto();
      await kmelia.createPublication({ name: uniqueName('Mise à jour PJ réservée') });
      const pane = new AttachmentPane(publisherPage);
      const file = await pane.add(textFile('budget.txt', 'Budget v1'));

      await file.reserve();
      await file.update({ content: 'Budget v2' });

      await publisherPage.reload();
      await expect(file.reservation).toBeHidden();
      expect(await file.content()).toBe('Budget v2');
    });

  test('a publisher reorders the attached files', async ({ publisherPage, uniqueName }) => {
    const kmelia = new KmeliaPage(publisherPage, KMELIA);
    await kmelia.goto();
    await kmelia.createPublication({ name: uniqueName('Ordre PJ') });
    const pane = new AttachmentPane(publisherPage);
    await pane.add(textFile('un.txt', '1'));
    await pane.add(textFile('deux.txt', '2'));
    await pane.add(textFile('trois.txt', '3'));
    const [first, second, last] = await pane.fileNames();

    await pane.moveAbove(pane.file(last), pane.file(first));

    await publisherPage.reload();
    await expect.poll(() => pane.fileNames()).toEqual([last, first, second]);
  });

  test('a publisher deletes an attached file', async ({ publisherPage, uniqueName }) => {
    const kmelia = new KmeliaPage(publisherPage, KMELIA);
    await kmelia.goto();
    await kmelia.createPublication({ name: uniqueName('Suppression PJ') });
    const pane = new AttachmentPane(publisherPage);
    await pane.add(textFile('a-garder.txt', 'garder'));
    const file = await pane.add(textFile('a-supprimer.txt', 'supprimer'));

    await file.delete();

    await publisherPage.reload();
    expect(await pane.fileNames()).toEqual(['a-garder.txt']);
  });
});

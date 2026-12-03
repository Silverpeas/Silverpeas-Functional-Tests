import { expect, test } from '../../../support/fixtures';
import { KmeliaPage } from '../../../support/pages/kmelia-page';
import { KmeliaFoldersApi } from '../../../support/kmelia-api';

/** The Kmelia instance "Documentation" of the Espace Collaboratif, with the draft mode enabled. */
const KMELIA = 'kmelia1';
/** The Kmelia instance "Documentation" of the Espace Silverpeas. */
const OTHER_KMELIA = 'kmelia6';
const ROOT_FOLDER = '0';

/**
 * Creates in the given folder a publication, published so that the readers see it.
 * @return the identifier of the publication.
 */
async function aPublicationIn(kmelia: KmeliaPage, folderId: string, name: string): Promise<string> {
  await kmelia.openFolder(folderId);
  const publication = await kmelia.createPublication({ name });
  if (await publication.draftWarning.isVisible()) {
    await publication.publishDraft();
  }
  return publication.id();
}

/**
 * The move and the copy of the publications and of the folders of a Kmelia application, by a drag
 * and drop of a publication on a folder of the tree view or through the clipboard (operations
 * "Couper", "Copier" and "Coller").
 */
test.describe('Moving and copying publications and folders in Kmelia', () => {

  test('a publisher moves a publication into another folder by a drag and drop',
    async ({ publisherPage, page, restClient, uniqueName }) => {
      const folders = new KmeliaFoldersApi(await restClient('admin'), KMELIA);
      const source = await folders.create(ROOT_FOLDER, uniqueName('Source'));
      const target = await folders.create(ROOT_FOLDER, uniqueName('Cible'));
      const kmelia = new KmeliaPage(publisherPage, KMELIA);
      const name = uniqueName('Publication déplacée');
      const publicationId = await aPublicationIn(kmelia, source.id, name);

      await kmelia.openFolder(source.id);
      expect(await kmelia.movePublication(publicationId, source.id, target.id)).toBe('ok');

      await kmelia.openFolder(source.id);
      await expect(kmelia.publication(name)).toHaveCount(0);
      await kmelia.openFolder(target.id);
      await expect(kmelia.publication(name)).toBeVisible();
      // and a reader finds it in its new folder
      const readerKmelia = new KmeliaPage(page, KMELIA);
      await readerKmelia.openFolder(target.id);
      await expect(readerKmelia.publication(name)).toBeVisible();
    });

  test('a writer moves their own publication into another folder by a drag and drop',
    async ({ writerPage, restClient, uniqueName }) => {
      const folders = new KmeliaFoldersApi(await restClient('admin'), KMELIA);
      const source = await folders.create(ROOT_FOLDER, uniqueName('Source'));
      const target = await folders.create(ROOT_FOLDER, uniqueName('Cible'));
      const kmelia = new KmeliaPage(writerPage, KMELIA);
      const name = uniqueName('Publication du rédacteur');
      const publicationId = await aPublicationIn(kmelia, source.id, name);

      await kmelia.openFolder(source.id);
      expect(await kmelia.movePublication(publicationId, source.id, target.id)).toBe('ok');

      await kmelia.openFolder(target.id);
      await expect(kmelia.publication(name)).toBeVisible();
      await kmelia.openFolder(source.id);
      await expect(kmelia.publication(name)).toHaveCount(0);
    });

  test('a publisher cuts a publication and pastes it into another folder',
    async ({ publisherPage, restClient, uniqueName }) => {
      const folders = new KmeliaFoldersApi(await restClient('admin'), KMELIA);
      const source = await folders.create(ROOT_FOLDER, uniqueName('Source'));
      const target = await folders.create(ROOT_FOLDER, uniqueName('Cible'));
      const kmelia = new KmeliaPage(publisherPage, KMELIA);
      const name = uniqueName('Publication coupée');
      const publicationId = await aPublicationIn(kmelia, source.id, name);

      await kmelia.openFolder(source.id);
      await kmelia.selectPublication(publicationId);
      expect(await kmelia.cutSelectedPublications()).toBe('ok');
      expect(await kmelia.pasteInto(target.id)).toBe('ok');

      await kmelia.openFolder(target.id);
      await expect(kmelia.publication(name)).toBeVisible();
      await kmelia.openFolder(source.id);
      await expect(kmelia.publication(name)).toHaveCount(0);
    });

  test('a publisher copies a publication and pastes it into another folder, the original staying',
    async ({ publisherPage, restClient, uniqueName }) => {
      const folders = new KmeliaFoldersApi(await restClient('admin'), KMELIA);
      const source = await folders.create(ROOT_FOLDER, uniqueName('Source'));
      const target = await folders.create(ROOT_FOLDER, uniqueName('Cible'));
      const kmelia = new KmeliaPage(publisherPage, KMELIA);
      const name = uniqueName('Publication copiée');
      const publicationId = await aPublicationIn(kmelia, source.id, name);

      await kmelia.openFolder(source.id);
      await kmelia.selectPublication(publicationId);
      expect(await kmelia.copySelectedPublications()).toBe('ok');
      expect(await kmelia.pasteInto(target.id)).toBe('ok');

      await kmelia.openFolder(target.id);
      await expect(kmelia.publication(name)).toBeVisible();
      await kmelia.openFolder(source.id);
      await expect(kmelia.publication(name)).toBeVisible();
    });

  test('an administrator copies a folder with its publications into another folder',
    async ({ adminPage, restClient, uniqueName }) => {
      const folders = new KmeliaFoldersApi(await restClient('admin'), KMELIA);
      const folder = await folders.create(ROOT_FOLDER, uniqueName('Dossier copié'));
      const target = await folders.create(ROOT_FOLDER, uniqueName('Cible'));
      const kmelia = new KmeliaPage(adminPage, KMELIA);
      const name = uniqueName('Publication du dossier copié');
      await aPublicationIn(kmelia, folder.id, name);

      await kmelia.copyFolder(folder.id);
      expect(await kmelia.pasteInto(target.id)).toBe('ok');

      const copy = await folders.child(target.id, folder.name);
      expect(copy).toBeDefined();
      await kmelia.openFolder(copy!.id);
      await expect(kmelia.publication(name)).toBeVisible();
      // the original folder is still there with its publication
      expect(await folders.child(ROOT_FOLDER, folder.name)).toBeDefined();
      await kmelia.openFolder(folder.id);
      await expect(kmelia.publication(name)).toBeVisible();
    });

  test('an administrator cuts a folder with its publications and pastes it into another folder',
    async ({ adminPage, restClient, uniqueName }) => {
      const folders = new KmeliaFoldersApi(await restClient('admin'), KMELIA);
      const folder = await folders.create(ROOT_FOLDER, uniqueName('Dossier déplacé'));
      const target = await folders.create(ROOT_FOLDER, uniqueName('Cible'));
      const kmelia = new KmeliaPage(adminPage, KMELIA);
      const name = uniqueName('Publication du dossier déplacé');
      await aPublicationIn(kmelia, folder.id, name);

      await kmelia.cutFolder(folder.id);
      expect(await kmelia.pasteInto(target.id)).toBe('ok');

      expect(await folders.child(target.id, folder.name)).toEqual(folder);
      expect(await folders.child(ROOT_FOLDER, folder.name)).toBeUndefined();
      await kmelia.openFolder(folder.id);
      await expect(kmelia.publication(name)).toBeVisible();
    });

  test('an administrator moves a publication into another Kmelia application through the clipboard',
    async ({ adminPage, restClient, uniqueName }) => {
      const admin = await restClient('admin');
      const source = await new KmeliaFoldersApi(admin, KMELIA).create(ROOT_FOLDER, uniqueName('Source'));
      const target = await new KmeliaFoldersApi(admin, OTHER_KMELIA)
        .create(ROOT_FOLDER, uniqueName('Cible'));
      const kmelia = new KmeliaPage(adminPage, KMELIA);
      const name = uniqueName('Publication changeant d\'application');
      const publicationId = await aPublicationIn(kmelia, source.id, name);

      await kmelia.openFolder(source.id);
      await kmelia.selectPublication(publicationId);
      expect(await kmelia.cutSelectedPublications()).toBe('ok');
      const otherKmelia = new KmeliaPage(adminPage, OTHER_KMELIA);
      await otherKmelia.goto();
      expect(await otherKmelia.pasteInto(target.id)).toBe('ok');

      await otherKmelia.openFolder(target.id);
      await expect(otherKmelia.publication(name)).toBeVisible();
      await kmelia.openFolder(source.id);
      await expect(kmelia.publication(name)).toHaveCount(0);
    });
});

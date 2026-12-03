import type { Page } from '@playwright/test';
import { expect, test } from '../../../support/fixtures';
import { KmeliaPage, PublicationPage } from '../../../support/pages/kmelia-page';
import { KmeliaPublicationsApi, userIdOf } from '../../../support/kmelia-api';

/** The Kmelia instance "Documentation" of the Espace Collaboratif: draft mode and co-writing enabled. */
const KMELIA_WITH_COWRITING = 'kmelia1';
/** The Kmelia instance "Documentation" of the space Classification PdC: draft mode, no co-writing. */
const KMELIA_WITHOUT_COWRITING = 'kmelia15';
const ROOT_FOLDER = '0';

/**
 * The publication web service of Kmelia, used by the external applications to create publications
 * and to update their header. The same rules as in the user interface of Kmelia apply: a reader
 * cannot write any publication, a writer modifies only their own publications unless the co-writing
 * is enabled, and the authorship of a publication cannot be set by the client.
 */
test.describe('Publications in Kmelia through the REST API', () => {

  test('a writer creates a publication, as a draft of their own whatever the given creator',
    async ({ restClient, uniqueName }) => {
      const writer = await restClient('writer');
      const publisherId = await userIdOf(await restClient('publisher'));
      const api = new KmeliaPublicationsApi(writer, KMELIA_WITH_COWRITING);

      const response = await api.create(ROOT_FOLDER, {
        name: uniqueName('Publication API'), description: 'Créée par l\'API REST',
        creator: { id: publisherId },
      });

      expect(response.status()).toBe(201);
      const created = await response.json();
      expect(created.creator.id).toBe(await userIdOf(writer));
    });

  test('a reader cannot create a publication', async ({ restClient, uniqueName }) => {
    const reader = await restClient('user');
    const api = new KmeliaPublicationsApi(reader, KMELIA_WITH_COWRITING);

    const response = await api.create(ROOT_FOLDER, {
      name: uniqueName('Publication API'), creator: { id: await userIdOf(reader) },
    });

    expect(response.status()).toBe(403);
  });

  test('the author updates the header of their publication, that the readers then see',
    async ({ publisherPage, page, restClient, uniqueName }) => {
      const publication = await aPublishedPublication(publisherPage, KMELIA_WITH_COWRITING,
        uniqueName('Publication'));
      const publisher = await restClient('publisher');
      const api = new KmeliaPublicationsApi(publisher, KMELIA_WITH_COWRITING);
      const publisherId = await userIdOf(publisher);
      const newName = uniqueName('Publication modifiée');

      const response = await api.update(publication.id(), {
        name: newName, description: 'Modifiée par l\'API REST', creator: { id: publisherId },
      });

      expect(response.status()).toBe(200);
      const updated = await response.json();
      expect(updated.name).toBe(newName);
      expect(updated.creator.id).toBe(publisherId);
      const readerView = await PublicationPage.openByPermalink(page, publication.id());
      await expect(readerView.title).toHaveText(newName);
      await expect(readerView.description).toHaveText('Modifiée par l\'API REST');
    });

  test('with the co-writing, a writer updates the publication of another author who stays its creator',
    async ({ publisherPage, restClient, uniqueName }) => {
      const publication = await aPublishedPublication(publisherPage, KMELIA_WITH_COWRITING,
        uniqueName('Publication'));
      const writer = await restClient('writer');
      const writerId = await userIdOf(writer);
      const publisherId = await userIdOf(await restClient('publisher'));
      const api = new KmeliaPublicationsApi(writer, KMELIA_WITH_COWRITING);
      const newName = uniqueName('Publication co-rédigée');

      // the writer claims to be the creator of the publication: it is ignored
      const response = await api.update(publication.id(), {
        name: newName, creator: { id: writerId }, lastUpdater: { id: publisherId },
      });

      expect(response.status()).toBe(200);
      const updated = await response.json();
      expect(updated.name).toBe(newName);
      expect(updated.creator.id).toBe(publisherId);
      expect(updated.lastUpdater.id).toBe(writerId);
    });

  test('without the co-writing, a writer cannot update the publication of another author',
    async ({ publisherPage, page, restClient, uniqueName }) => {
      const name = uniqueName('Publication');
      const publication = await aPublishedPublication(publisherPage, KMELIA_WITHOUT_COWRITING, name);
      const writer = await restClient('writer');
      const api = new KmeliaPublicationsApi(writer, KMELIA_WITHOUT_COWRITING);

      const response = await api.update(publication.id(), {
        name: uniqueName('Publication modifiée'), creator: { id: await userIdOf(writer) },
      });

      expect(response.status()).toBe(403);
      const readerView = await PublicationPage.openByPermalink(page, publication.id());
      await expect(readerView.title).toHaveText(name);
    });

  test('without the co-writing, a writer updates their own publication',
    async ({ restClient, uniqueName }) => {
      const writer = await restClient('writer');
      const writerId = await userIdOf(writer);
      const api = new KmeliaPublicationsApi(writer, KMELIA_WITHOUT_COWRITING);
      const created = await api.create(ROOT_FOLDER, {
        name: uniqueName('Publication'), creator: { id: writerId },
      });
      expect(created.status()).toBe(201);
      const newName = uniqueName('Publication modifiée');

      const response = await api.update((await created.json()).id, {
        name: newName, creator: { id: writerId },
      });

      expect(response.status()).toBe(200);
      expect((await response.json()).name).toBe(newName);
    });

  test('a reader cannot update a publication', async ({ publisherPage, page, restClient, uniqueName }) => {
    const name = uniqueName('Publication');
    const publication = await aPublishedPublication(publisherPage, KMELIA_WITH_COWRITING, name);
    const reader = await restClient('user');
    const api = new KmeliaPublicationsApi(reader, KMELIA_WITH_COWRITING);

    const response = await api.update(publication.id(), {
      name: uniqueName('Publication modifiée'), creator: { id: await userIdOf(reader) },
    });

    expect(response.status()).toBe(403);
    const readerView = await PublicationPage.openByPermalink(page, publication.id());
    await expect(readerView.title).toHaveText(name);
  });
});

/** Creates from the user interface a publication and publishes it: it is visible by the readers. */
async function aPublishedPublication(page: Page, instanceId: string,
                                     name: string): Promise<PublicationPage> {
  const kmelia = new KmeliaPage(page, instanceId);
  await kmelia.goto();
  const publication = await kmelia.createPublication({ name, description: 'Publication de test' });
  await publication.publishDraft();
  return publication;
}

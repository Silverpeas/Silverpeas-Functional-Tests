import { expect, type APIRequestContext, type APIResponse } from '@playwright/test';

/** The header of a Kmelia publication as handled by the publication web service of Kmelia. */
export interface PublicationHeader {
  id?: string;
  componentId?: string;
  name: string;
  description?: string;
  creator?: { id: string };
  lastUpdater?: { id: string };
}

/**
 * Client of the publication web service of Kmelia (/silverpeas/services/publications), used by the
 * external applications to create a publication into a folder and to update the header of a
 * publication of a Kmelia instance.
 */
export class KmeliaPublicationsApi {

  constructor(private readonly client: APIRequestContext, readonly instanceId: string) {}

  /** Creates a publication into the folder with the given identifier ('0' for the root folder). */
  create(folderId: string, publication: PublicationHeader): Promise<APIResponse> {
    return this.client.post(`/silverpeas/services/publications/${this.instanceId}/${folderId}`,
      { data: { componentId: this.instanceId, ...publication } });
  }

  /** Updates the header of the publication with the given identifier. */
  update(publicationId: string, publication: PublicationHeader): Promise<APIResponse> {
    return this.client.post(`/silverpeas/services/publications/${this.instanceId}`,
      { data: { id: publicationId, componentId: this.instanceId, ...publication } });
  }
}

/** A folder of a Kmelia instance as handled by the folder web service of Kmelia. */
export interface Folder {
  id: string;
  name: string;
}

/**
 * Client of the folder web service of Kmelia (/silverpeas/services/folders), to create folders and
 * to browse the folders of a Kmelia instance.
 */
export class KmeliaFoldersApi {

  constructor(private readonly client: APIRequestContext, readonly instanceId: string) {}

  /**
   * Creates a folder as child of the folder with the given identifier ('0' for the root folder).
   * Only an administrator of the parent folder can create a folder.
   * The creation fails sometimes with a 503 when folders are created at the same time in the same
   * instance by tests running in parallel: it is then tried again.
   */
  async create(parentId: string, name: string): Promise<Folder> {
    let response: APIResponse;
    let attempts = 0;
    do {
      response = await this.client.post(
        `/silverpeas/services/folders/${this.instanceId}/${parentId}`,
        { data: { text: name, attr: { description: '' } } });
    } while (response.status() === 503 && ++attempts < 3);
    expect(response.status()).toBe(201);
    const folder = await response.json();
    return { id: folder.attr.id, name: folder.text };
  }

  /** The folders children of the folder with the given identifier, as seen by the client's user. */
  async children(parentId: string): Promise<Folder[]> {
    const response = await this.client.get(
      `/silverpeas/services/folders/${this.instanceId}/${parentId}/children`);
    expect(response.ok()).toBeTruthy();
    return (await response.json()).map((f: { attr: { id: string }; text: string }) =>
      ({ id: f.attr.id, name: f.text }));
  }

  /** The child folder with the given name of the folder with the given identifier, if any. */
  async child(parentId: string, name: string): Promise<Folder | undefined> {
    return (await this.children(parentId)).find(f => f.name === name);
  }
}

/** The identifier of the user authenticated by the given client, as given by the profile web service. */
export async function userIdOf(client: APIRequestContext): Promise<string> {
  const response = await client.get('/silverpeas/services/profile/users/me');
  expect(response.ok()).toBeTruthy();
  return (await response.json()).id;
}

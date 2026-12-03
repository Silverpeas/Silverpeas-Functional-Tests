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

/** The identifier of the user authenticated by the given client, as given by the profile web service. */
export async function userIdOf(client: APIRequestContext): Promise<string> {
  const response = await client.get('/silverpeas/services/profile/users/me');
  expect(response.ok()).toBeTruthy();
  return (await response.json()).id;
}

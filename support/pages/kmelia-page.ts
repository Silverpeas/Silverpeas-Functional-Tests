import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';

export interface FileToAttach {
  name: string;
  mimeType: string;
  content: string;
}

export interface NewPublication {
  name: string;
  description?: string;
  keywords?: string;
  attachments?: FileToAttach[];
}

/** The pages on which the help about the folders management is already handled. */
const pagesWithFoldersHelpHandled = new WeakSet<Page>();

/**
 * A Kmelia application (Documentation/GED), accessed directly by its router (Rkmelia) outside the
 * portal frame.
 */
export class KmeliaPage {
  readonly createPublicationLink: Locator;

  constructor(readonly page: Page, readonly instanceId: string) {
    this.createPublicationLink = page.getByRole('link', { name: 'Créer une publication' });
  }

  async goto(): Promise<void> {
    await this.closeFoldersHelpWhenDisplayed();
    await this.page.goto(`/silverpeas/Rkmelia/${this.instanceId}/Main`);
  }

  /**
   * The help about the folders management is displayed in a dialog to the managers of folders when
   * they open the application: it is closed whenever it gets in the way, asking to be reminded of
   * it so that the preferences of the user are left unchanged.
   */
  private async closeFoldersHelpWhenDisplayed(): Promise<void> {
    if (pagesWithFoldersHelpHandled.has(this.page)) {
      return;
    }
    pagesWithFoldersHelpHandled.add(this.page);
    const help = this.page.locator('.ui-dialog').filter({ hasText: 'AIDE - Gestion des dossiers' });
    await this.page.addLocatorHandler(help, async () => {
      await help.getByRole('button', { name: 'Me le rappeler' }).click();
    });
  }

  /** The link of the publication with the given name in the list of the current folder. */
  publication(name: string): Locator {
    return this.page.getByRole('link', { name, exact: true });
  }

  /**
   * Creates in the current folder a publication. It is created as a draft if the draft mode is
   * enabled in the application.
   */
  async createPublication(publication: NewPublication): Promise<PublicationPage> {
    await this.createPublicationLink.click();
    await this.page.locator('#pubName').fill(publication.name);
    if (publication.description) {
      await this.page.locator('#pubDesc').fill(publication.description);
    }
    if (publication.keywords) {
      await this.page.locator('#pubKeys').fill(publication.keywords);
    }
    if (publication.attachments?.length) {
      await this.page.locator('input[type=file].dragAndDrop').setInputFiles(
        publication.attachments.map(f => ({ name: f.name, mimeType: f.mimeType, buffer: Buffer.from(f.content) })));
      // each file dropped is displayed with fields to set its title and description
      for (const file of publication.attachments) {
        await expect(this.page.getByText(file.name, { exact: true })).toBeVisible();
      }
    }
    await this.page.getByRole('link', { name: 'Valider' }).click();
    await expect(this.page).toHaveURL(/ViewPublication\?PubId=\d+/);
    const publicationId = new URL(this.page.url()).searchParams.get('PubId')!;
    const publicationPage = new PublicationPage(this.page, this.page, publicationId);
    await expect(publicationPage.title).toHaveText(publication.name);
    return publicationPage;
  }

  /**
   * Opens the folder with the given identifier ('0' for the root folder), as when the application
   * goes back to a folder: it becomes the current folder of the user and its publications are
   * listed.
   */
  async openFolder(folderId: string): Promise<void> {
    await this.closeFoldersHelpWhenDisplayed();
    const publicationsListed = this.page.waitForResponse(r =>
      r.url().includes('/RAjaxPublicationsListServlet') && r.url().includes(`Id=${folderId}&`));
    await this.page.goto(`/silverpeas/Rkmelia/${this.instanceId}/GoToTopic?Id=${folderId}`);
    await publicationsListed;
  }

  /** Selects, by its check box, the publication with the given identifier in the current folder. */
  async selectPublication(publicationId: string): Promise<void> {
    const checkBox = this.page.locator(`input[name=C1][value="${publicationId}-${this.instanceId}"]`);
    // the check box of a publication is displayed when the mouse is over the publication
    await this.page.locator('#pubList li').filter({ has: checkBox }).hover();
    await checkBox.check();
  }

  /**
   * Copies into the clipboard the selected publications of the current folder, as with the
   * operation "Copier" of the publications list.
   * @return the answer of Silverpeas: "ok" or the reason of the refusal.
   */
  copySelectedPublications(): Promise<string> {
    return this.ajaxAction('CopyPublications', () =>
      this.page.evaluate(() => (window as any).copyPublications()));
  }

  /**
   * Cuts into the clipboard the selected publications of the current folder, as with the operation
   * "Couper" of the publications list.
   * @return the answer of Silverpeas: "ok" or the reason of the refusal.
   */
  cutSelectedPublications(): Promise<string> {
    return this.ajaxAction('CutPublications', () =>
      this.page.evaluate(() => (window as any).cutPublications()));
  }

  /**
   * Copies into the clipboard the folder with the given identifier, as with the operation
   * "Copier" of the contextual menu of a folder in the tree view.
   */
  async copyFolder(folderId: string): Promise<void> {
    const response = await this.page.request.get(
      `/silverpeas/Rkmelia/${this.instanceId}/copy?Object=Node&Id=${folderId}`);
    expect(response.ok()).toBeTruthy();
  }

  /**
   * Cuts into the clipboard the folder with the given identifier, as with the operation "Couper"
   * of the contextual menu of a folder in the tree view.
   */
  async cutFolder(folderId: string): Promise<void> {
    const response = await this.page.request.get(
      `/silverpeas/Rkmelia/${this.instanceId}/cut?Object=Node&Id=${folderId}`);
    expect(response.ok()).toBeTruthy();
  }

  /**
   * Pastes the content of the clipboard into the folder with the given identifier, as with the
   * operation "Coller" (without any option to set: no draft state nor validator asked).
   * @return the answer of Silverpeas: "ok" or the reason of the refusal.
   */
  async pasteInto(folderId: string): Promise<string> {
    await this.openFolder(folderId);
    const answer = await this.ajaxAction('Paste', () =>
      this.page.evaluate(id => (window as any).sendPasteAction(id), folderId));
    if (answer === 'ok') {
      // once pasted, the folder is displayed again by submitting a form to GoToTopic
      await this.page.waitForURL(/\/GoToTopic$/);
    }
    return answer;
  }

  /**
   * Moves the publication with the given identifier from a folder to another one, as when it is
   * dragged from the list of the publications of the source folder and dropped on the target folder
   * in the tree view.
   * @return the answer of Silverpeas: "ok" or the reason of the refusal.
   */
  movePublication(publicationId: string, sourceFolderId: string,
                  targetFolderId: string): Promise<string> {
    return this.ajaxAction('MovePublication', () =>
      this.page.evaluate(params => (window as any).sendMovePublication(params),
        { pubId: publicationId, sourceId: sourceFolderId, targetId: targetFolderId }));
  }

  /**
   * Performs the given operation of the user interface and gets the answer of the Kmelia AJAX
   * servlet to the given action. The answer is caught when it is received, as the page can be
   * reloaded as soon as the operation is done.
   */
  private async ajaxAction(action: string, operation: () => Promise<unknown>): Promise<string> {
    let answer: string | undefined;
    const servlet = '**/KmeliaAJAXServlet';
    await this.page.route(servlet, async route => {
      if (route.request().method() !== 'POST' || !(route.request().postData() ?? '').includes(action)) {
        await route.continue();
        return;
      }
      const response = await route.fetch();
      answer = (await response.text()).trim();
      await route.fulfill({ response });
    });
    try {
      await operation();
      await expect.poll(() => answer).toBeDefined();
    } finally {
      await this.page.unroute(servlet);
    }
    return answer!;
  }
}

/**
 * The page of a Kmelia publication (ViewPublication). It is either displayed directly in the page
 * (access by the Kmelia router) or in the content part of the portal (access by the permalink of
 * the publication, see PublicationPage.openByPermalink).
 */
export class PublicationPage {
  readonly title: Locator;
  readonly description: Locator;
  readonly attachments: Locator;
  readonly draftWarning: Locator;

  /**
   * @param page the browser page
   * @param scope where the publication is displayed: the page itself or the frame of the portal
   * @param publicationId the identifier of the publication, if known
   */
  constructor(readonly page: Page, readonly scope: Page | FrameLocator = page,
              private readonly publicationId?: string) {
    this.title = scope.locator('h2.publiName');
    this.description = scope.locator('p.publiDesc');
    this.attachments = scope.locator('ul.attachmentList a[id^=url_]');
    this.draftWarning = scope.getByText('Cette publication est actuellement un brouillon');
  }

  /** Opens the publication from its permalink: it is displayed in the portal. */
  static async openByPermalink(page: Page, publicationId: string): Promise<PublicationPage> {
    await page.goto(`/silverpeas/Publication/${publicationId}`);
    return new PublicationPage(page, page.frameLocator('#MyMain'), publicationId);
  }

  /** Identifier of the publication. */
  id(): string {
    if (!this.publicationId) throw new Error('The identifier of the publication is unknown');
    return this.publicationId;
  }

  /** Gets the publication out of the draft mode: it is then visible by the readers. */
  async publishDraft(): Promise<void> {
    await this.scope.getByText('Publiez-la maintenant').click();
    await expect(this.draftWarning).toBeHidden();
  }

  attachment(fileName: string): Locator {
    return this.attachments.filter({ hasText: fileName });
  }

  /** Opens the dialog to notify users about this publication. */
  async openNotificationDialog(): Promise<NotificationDialog> {
    await this.page.evaluate('alertUsers()');
    const dialog = new NotificationDialog(this.page);
    await expect(dialog.root).toBeVisible();
    return dialog;
  }
}

/**
 * The dialog to notify manually some users about a contribution.
 */
export class NotificationDialog {
  readonly root: Locator;
  readonly subject: Locator;

  constructor(readonly page: Page) {
    this.root = page.locator('.ui-dialog').filter({ has: page.locator('#notification-data-subject') });
    this.subject = this.root.locator('#notification-data-subject');
  }

  /**
   * Adds a recipient by searching it in the users selection. The search is done on the first or
   * on the last name (not on the full name).
   */
  async addRecipient(searchedName: string): Promise<void> {
    await this.root.locator('input[id$=-selectized]').pressSequentially(searchedName, { delay: 30 });
    await this.page.locator('.selectize-dropdown .option')
      .filter({ visible: true, hasText: searchedName }).first().click();
  }

  async send(): Promise<void> {
    await this.root.getByRole('button', { name: 'Envoyer' }).click();
    await expect(this.root).toBeHidden();
  }
}

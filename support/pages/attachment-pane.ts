import { expect, type FrameLocator, type Locator, type Page } from '@playwright/test';
import type { FileToAttach } from './kmelia-page';

/**
 * The pane of the files attached to a contribution (attachment/jsp/displayAttachedFiles.jsp), as
 * included in the page of a publication, of an event... Each attached file has a contextual menu
 * (YUI) opened from the arrow next to it, with the operations allowed to the user.
 */
export class AttachmentPane {
  readonly addLink: Locator;
  /** the attached files, in their display order */
  readonly files: Locator;

  /**
   * @param page the browser page
   * @param scope where the pane is displayed: the page itself or the frame of the portal
   */
  constructor(readonly page: Page, readonly scope: Page | FrameLocator = page) {
    this.addLink = scope.getByText('Ajouter un fichier...', { exact: true });
    this.files = scope.locator('ul.attachmentList li[id^=attachment_]');
  }

  /** The attached file with the given file name. */
  file(fileName: string): AttachedFile {
    return new AttachedFile(this, this.files.filter({ hasText: fileName }));
  }

  /** The names of the attached files, in their display order. */
  async fileNames(): Promise<string[]> {
    return this.files.locator('a[id^=url_]').evaluateAll(links =>
      links.map(a => decodeURIComponent((a as HTMLAnchorElement).pathname.split('/').pop()!)));
  }

  /**
   * Answers that the changes aren't major ones if Silverpeas asks it: it asks it when a
   * published contribution is modified.
   */
  async answerChangesAreMinorIfAsked(): Promise<void> {
    const question = this.scope.locator('.ui-dialog').filter({ visible: true, hasText: 'Vos modifications sont-elles importantes ?' });
    try {
      await question.waitFor({ timeout: 3_000 });
    } catch {
      return;
    }
    await question.getByRole('button', { name: 'Non', exact: true }).click();
  }

  /** The dialog of the pane with the given title. */
  dialog(title: string): Locator {
    return this.scope.locator('.ui-dialog')
      .filter({ visible: true, has: this.scope.locator('.ui-dialog-title', { hasText: title }) });
  }

  /** Attaches the given file with the given title from the dialog of addition. */
  async add(file: FileToAttach, title?: string): Promise<AttachedFile> {
    await this.addLink.click();
    const dialog = this.dialog('Ajout d\'un fichier');
    await expect(dialog).toBeVisible();
    await dialog.locator('input[type=file]').first().setInputFiles(
      { name: file.name, mimeType: file.mimeType, buffer: Buffer.from(file.content) });
    if (title) {
      await dialog.locator('#fileTitle').fill(title);
    }
    await dialog.getByRole('button', { name: 'Valider' }).click();
    const attachedFile = this.file(file.name);
    await expect(attachedFile.item).toBeVisible();
    return attachedFile;
  }

  /**
   * Moves the given file just above the other given file by drag and drop; the new order is saved
   * as soon as the file is dropped.
   */
  async moveAbove(moved: AttachedFile, target: AttachedFile): Promise<void> {
    // unlike a click on a locator, the raw mouse events don't wait for the target to be reachable:
    // the overlay of a modal dialog or of the progress message, which can be in the main frame, over
    // the frame of the pane, would catch them until it is closed
    for (const root of [this.page, this.scope]) {
      await expect(root.locator('.ui-widget-overlay').filter({ visible: true })).toHaveCount(0);
    }
    // a contextual menu still displayed would catch the mouse events
    await this.page.mouse.move(0, 0);
    await expect(this.scope.locator('div.yuimenu').filter({ visible: true })).toHaveCount(0);
    // the file is grabbed by the line giving its size: grabbed by its link or by its icon, the
    // browser would drag the link or the image itself
    const from = (await moved.item.locator('.lineSize').boundingBox())!;
    const to = (await target.item.boundingBox())!;
    const saving = this.page.waitForResponse(r => r.url().endsWith('/silverpeas/Attachment')
      && r.request().method() === 'POST');
    const x = from.x + from.width - 5;
    await this.page.mouse.move(x, from.y + from.height / 2);
    await this.page.mouse.down();
    // jQuery UI sortable starts the dragging only after a first move
    await this.page.mouse.move(x, from.y + from.height / 2 - 5, { steps: 3 });
    await this.page.mouse.move(x, to.y + 2, { steps: 15 });
    await this.page.mouse.up();
    const response = await saving;
    expect(response.status()).toBe(200);
  }
}

/**
 * A file attached to a contribution in the attachment pane.
 */
export class AttachedFile {
  readonly link: Locator;
  readonly reservation: Locator;

  constructor(readonly pane: AttachmentPane, readonly item: Locator) {
    this.link = item.locator('a[id^=url_]');
    this.reservation = item.locator('.workerInfo');
  }

  /** The title displayed for the file. */
  title(): Locator {
    return this.item.locator('a[id^=url_]');
  }

  /** The identifier of the file, as used in the identifiers of its elements in the pane. */
  private async oldId(): Promise<string> {
    return (await this.item.getAttribute('id'))!.replace('attachment_', '');
  }

  /** The contextual menu of the file: the operations the user can perform on it. */
  async menu(): Promise<Locator> {
    return this.pane.scope.locator(`#basicmenu${await this.oldId()}`);
  }

  /** The enabled operations in the contextual menu of the file. */
  async operations(): Promise<string[]> {
    const menu = await this.menu();
    return menu.locator('a.yuimenuitemlabel:not(.yuimenuitemlabel-disabled)').evaluateAll(
      items => items.map(i => i.textContent!.trim()));
  }

  /** Performs the operation with the given label from the contextual menu of the file. */
  async perform(operation: string): Promise<void> {
    const arrow = this.pane.scope.locator(`#edit_${await this.oldId()}`);
    const item = (await this.menu()).locator('a.yuimenuitemlabel', { hasText: new RegExp(`^${operation}$`) });
    // the menu fades out when it is closed: opened again just after a previous operation, it can be
    // hidden by the end of this closing before the click on the item. It is then opened again.
    await expect(async () => {
      await arrow.click({ timeout: 2_000 });
      await item.click({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
  }

  /** Reserves the file for its modification: it is then locked for the other users. */
  async reserve(): Promise<void> {
    const locking = this.pane.page.waitForResponse(r => r.url().endsWith('/silverpeas/Attachment')
      && r.request().method() === 'POST');
    await this.perform('Réserver');
    expect((await locking).status()).toBe(200);
    await expect(this.reservation).toBeVisible();
  }

  /**
   * Releases the file reserved by the user, either by keeping the modifications done since its
   * reservation or by abandoning them (the file is then restored as it was at its reservation).
   */
  async release(keepModifications: boolean): Promise<void> {
    await this.perform('Libérer');
    const dialog = this.pane.dialog('Libération du fichier');
    await expect(dialog).toContainText('Voulez vous enregistrer vos modifications ?');
    await dialog.getByRole('button', { name: keepModifications ? 'OK' : 'Abandonner mes modifications' })
      .click();
    if (keepModifications) {
      await this.pane.answerChangesAreMinorIfAsked();
    }
    await expect(dialog).toBeHidden();
    await expect(this.reservation).toBeHidden();
  }

  /** Modifies the title, the description and/or the content of the file. */
  async update(changes: { title?: string; description?: string; content?: string }): Promise<void> {
    await this.perform('Modifier');
    const dialog = this.pane.dialog('Modification du fichier');
    await expect(dialog).toBeVisible();
    if (changes.content !== undefined) {
      const fileName = (await dialog.locator('.fileName').textContent())!.trim();
      await dialog.locator('input[type=file][name=file_upload]').setInputFiles(
        { name: fileName, mimeType: 'text/plain', buffer: Buffer.from(changes.content) });
    }
    if (changes.title !== undefined) {
      await dialog.locator('input[name=fileTitle]').fill(changes.title);
    }
    if (changes.description !== undefined) {
      await dialog.locator('textarea[name=fileDescription]').fill(changes.description);
    }
    await dialog.getByRole('button', { name: 'OK', exact: true }).click();
    await this.pane.answerChangesAreMinorIfAsked();
    await expect(dialog).toBeHidden();
  }

  /** Deletes the file. */
  async delete(): Promise<void> {
    await this.perform('Supprimer');
    const dialog = this.pane.dialog('Suppression du fichier');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Supprimer' }).click();
    await expect(this.item).toHaveCount(0);
  }

  /** Downloads the file and returns its content. */
  async content(): Promise<string> {
    const href = (await this.link.getAttribute('href'))!;
    const response = await this.pane.page.request.get(href);
    expect(response.ok()).toBeTruthy();
    return response.text();
  }
}

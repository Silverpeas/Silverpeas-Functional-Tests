import { expect, type Locator, type Page } from '@playwright/test';

/** A value of an axis of the PdC, by their labels, e.g. { axis: 'Axe 1', value: 'Axe 1,1' }. */
export interface PdcValue {
  axis: string;
  value: string;
}

/** The label of a value in a position on the PdC, as displayed and as returned by the web API. */
export function labelOf(value: PdcValue): string {
  return `${value.axis} / ${value.value}`;
}

/**
 * The classification on the PdC of a contribution, as edited in the section "Classement" of its
 * edition form (the plugin silverpeas-pdc-classification). Its positions are either saved
 * directly by the plugin through the web API, or saved with the contribution when its form is
 * validated: in that case, no confirmation is asked before deleting a position.
 */
export class PdcClassification {
  readonly root: Locator;
  readonly positions: Locator;

  /**
   * @param page the page of the edition form of the contribution
   * @param savedWithTheContribution true if the positions are saved with the contribution, false
   * if they are saved directly by the plugin
   */
  constructor(readonly page: Page, private readonly savedWithTheContribution: boolean) {
    this.root = page.locator('#classification');
    this.positions = this.root.locator('ul.list_pdc_position > li');
  }

  /** The position made up of the given value. */
  position(value: PdcValue): Locator {
    return this.positions.filter({ hasText: labelOf(value) });
  }

  /**
   * Adds a position made up of the given value. Without any position, some forms display
   * directly the fields to select a position instead of the link to add one.
   */
  async addPosition(value: PdcValue): Promise<void> {
    await expect(this.root).toContainText('Classement');
    const additionLink = this.root.locator('a.add_position');
    if (await additionLink.isVisible()) {
      await additionLink.click();
      const dialog = this.dialog('#classification_pdc-addition-box');
      await this.select(dialog, value);
      await dialog.getByRole('button', { name: /valider/i }).click();
      await expect(dialog).toBeHidden();
    } else {
      await this.select(this.root, value);
      await this.root.getByRole('link', { name: /enregistrer la position/i }).click();
    }
    await expect(this.position(value)).toBeVisible();
  }

  /** Replaces in the position made up of the value from this value by the value to. */
  async updatePosition(from: PdcValue, to: PdcValue): Promise<void> {
    await this.position(from).locator('a.edit').click();
    const dialog = this.dialog('#classification_pdc-update-box');
    await this.select(dialog, to);
    await dialog.getByRole('button', { name: /valider/i }).click();
    await expect(dialog).toBeHidden();
    await expect(this.position(to)).toBeVisible();
  }

  /** Deletes the position made up of the given value. */
  async deletePosition(value: PdcValue): Promise<void> {
    await this.position(value).locator('a.delete').click();
    if (!this.savedWithTheContribution) {
      const confirmation = this.page.locator('.ui-dialog')
        .filter({ hasText: 'Êtes-vous sûr de vouloir supprimer la position' });
      await confirmation.getByRole('button', { name: /oui/i }).click();
    }
    await expect(this.position(value)).toHaveCount(0);
  }

  private dialog(contentSelector: string): Locator {
    return this.page.locator('.ui-dialog').filter({ has: this.page.locator(contentSelector) });
  }

  private async select(scope: Locator, value: PdcValue): Promise<void> {
    const axis = scope.locator(`select[name="${value.axis}"]`);
    const option = axis.locator('option').filter({ hasText: new RegExp(`^\\s*${escape(value.value)}\\s*$`) });
    await axis.selectOption(await option.getAttribute('value'));
  }
}

/**
 * The positions on the PdC of a contribution, as stored in Silverpeas: each position is given by
 * the labels of its values. They are got through the web API with the session of the given page.
 */
export async function classificationOf(page: Page, componentId: string,
                                       contentId: string): Promise<string[][]> {
  const response = await page.request.get(
    `/silverpeas/services/pdc/classification/${componentId}/${contentId}`,
    { headers: { Accept: 'application/json' } });
  expect(response.status()).toBe(200);
  const classification = await response.json();
  return classification.positions.map(
    (position: { values: { meaning: string }[] }) => position.values.map(v => v.meaning.trim()));
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
